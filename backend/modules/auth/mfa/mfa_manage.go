package mfa

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"strings"
	"sync"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"gorm.io/gorm"
)

const (
	maxChallengeAttempts = 5
	recoveryCodeCount    = 8
	recoveryCodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	whereUserID          = "user_id = ?"
)

// SystemAuthMFARecoveryCode stores SHA-256 hashes of one-time MFA recovery codes.
type SystemAuthMFARecoveryCode struct {
	ID        uint64     `gorm:"primaryKey;autoIncrement;column:id"`
	UserID    uint64     `gorm:"index;not null;column:user_id"`
	CodeHash  string     `gorm:"size:64;not null;index;column:code_hash"`
	UsedAt    *time.Time `gorm:"column:used_at"`
	CreatedAt time.Time  `gorm:"column:created_at"`
}

// TableName returns the database table name for MFA recovery codes.
func (SystemAuthMFARecoveryCode) TableName() string {
	return "system_auth_mfa_recovery_code"
}

// StatusResp reports the caller's TOTP MFA enrollment and remaining recovery codes.
type StatusResp struct {
	Enabled                bool   `json:"enabled"`
	VerifiedAt             string `json:"verifiedAt,omitempty"`
	RecoveryCodesRemaining int64  `json:"recoveryCodesRemaining"`
}

// SelfSetupResp returns a pending TOTP secret & provisioning URI for self-service enrollment.
type SelfSetupResp struct {
	Secret     string `json:"secret"`
	OtpauthURL string `json:"otpauthUrl"`
}

// EnableResp confirms enrollment and returns one-time plaintext recovery codes once.
type EnableResp struct {
	Enabled       bool     `json:"enabled"`
	RecoveryCodes []string `json:"recoveryCodes"`
}

var (
	challengeAttemptsMu sync.Mutex
	challengeAttempts   = make(map[string]int)
)

func recordChallengeFailure(challengeID string) bool {
	challengeAttemptsMu.Lock()
	defer challengeAttemptsMu.Unlock()
	if len(challengeAttempts) > 10000 {
		clear(challengeAttempts)
	}
	challengeAttempts[challengeID]++
	return challengeAttempts[challengeID] >= maxChallengeAttempts
}

func clearChallengeFailures(challengeID string) {
	challengeAttemptsMu.Lock()
	delete(challengeAttempts, challengeID)
	challengeAttemptsMu.Unlock()
}

func normalizeRecoveryCode(raw string) string {
	cleaned := strings.ToUpper(strings.TrimSpace(raw))
	cleaned = strings.ReplaceAll(cleaned, "-", "")
	cleaned = strings.ReplaceAll(cleaned, " ", "")
	return cleaned
}

func hashRecoveryCode(code string) string {
	sum := sha256.Sum256([]byte(normalizeRecoveryCode(code)))
	return hex.EncodeToString(sum[:])
}

func generateRecoveryCodes(count int) ([]string, error) {
	codes := make([]string, 0, count)
	buf := make([]byte, 10)
	for i := 0; i < count; i++ {
		if _, err := rand.Read(buf); err != nil {
			return nil, err
		}
		var b strings.Builder
		for idx, v := range buf {
			if idx == 5 {
				b.WriteByte('-')
			}
			b.WriteByte(recoveryCodeAlphabet[int(v)%len(recoveryCodeAlphabet)])
		}
		codes = append(codes, b.String())
	}
	return codes, nil
}

func (s *Service) ensureRecoveryTable(ctx context.Context) error {
	if s.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	if !s.db.WithContext(ctx).Migrator().HasTable(&SystemAuthMFARecoveryCode{}) {
		return s.db.WithContext(ctx).AutoMigrate(&SystemAuthMFARecoveryCode{})
	}
	return nil
}

// GetStatus returns the MFA status and remaining recovery code count for a user.
func (s *Service) GetStatus(ctx context.Context, userID uint64) (*StatusResp, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	if ctx == nil {
		ctx = context.Background()
	}
	var factor SystemAuthFactor
	err := s.db.WithContext(ctx).Where(userIDAndFactorTypeEnabledWhereClause, userID, "totp", common.StatusEnabled).First(&factor).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return &StatusResp{Enabled: false, RecoveryCodesRemaining: 0}, nil
	}
	if err != nil {
		return nil, err
	}
	resp := &StatusResp{Enabled: true}
	if factor.ConfirmedAt != nil {
		resp.VerifiedAt = factor.ConfirmedAt.Format(time.RFC3339)
	}
	if s.db.WithContext(ctx).Migrator().HasTable(&SystemAuthMFARecoveryCode{}) {
		var remaining int64
		if err := s.db.WithContext(ctx).Model(&SystemAuthMFARecoveryCode{}).
			Where("user_id = ? AND used_at IS NULL", userID).Count(&remaining).Error; err == nil {
			resp.RecoveryCodesRemaining = remaining
		}
	}
	return resp, nil
}

// BeginSelfSetup generates a pending TOTP secret stored disabled until verified via ConfirmSelfEnable.
func (s *Service) BeginSelfSetup(ctx context.Context, userID uint64, username string) (*SelfSetupResp, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	if ctx == nil {
		ctx = context.Background()
	}
	secret, err := GenerateTOTPSecret()
	if err != nil {
		return nil, err
	}
	encrypted, err := EncryptMFASecret(secret)
	if err != nil {
		return nil, err
	}
	err = s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var factor SystemAuthFactor
		qErr := tx.Where(userIDAndFactorTypeWhereClause, userID, "totp").First(&factor).Error
		if errors.Is(qErr, gorm.ErrRecordNotFound) {
			return tx.Create(&SystemAuthFactor{
				UserID:          userID,
				FactorType:      "totp",
				SecretEncrypted: encrypted,
				Enabled:         common.StatusDisabled,
			}).Error
		}
		if qErr != nil {
			return qErr
		}
		if factor.Enabled == common.StatusEnabled {
			return common.NewBadRequest("auth.mfa.already_enabled")
		}
		return tx.Model(&factor).Updates(map[string]any{
			"secret_encrypted": encrypted,
			"enabled":          common.StatusDisabled,
			"confirmed_at":     nil,
		}).Error
	})
	if err != nil {
		return nil, err
	}
	return &SelfSetupResp{
		Secret:     secret,
		OtpauthURL: BuildTOTPURL(username, secret),
	}, nil
}

// ConfirmSelfEnable validates a TOTP code against the pending setup secret, enables MFA, and generates recovery codes.
func (s *Service) ConfirmSelfEnable(ctx context.Context, userID uint64, code string) (*EnableResp, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	if ctx == nil {
		ctx = context.Background()
	}
	if err := s.ensureRecoveryTable(ctx); err != nil {
		return nil, err
	}
	var factor SystemAuthFactor
	if err := s.db.WithContext(ctx).Where(userIDAndFactorTypeWhereClause, userID, "totp").First(&factor).Error; err != nil {
		return nil, common.NewBadRequest("auth.mfa.setup_required")
	}
	secret, err := DecryptMFASecret(factor.SecretEncrypted)
	if err != nil {
		return nil, err
	}
	now := time.Now()
	if !ValidateTOTPCode(secret, code, now) {
		return nil, common.NewBadRequest("auth.mfa.code_invalid")
	}
	codes, err := generateRecoveryCodes(recoveryCodeCount)
	if err != nil {
		return nil, err
	}
	if err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(&factor).Updates(map[string]any{
			"enabled":      common.StatusEnabled,
			"confirmed_at": &now,
		}).Error; err != nil {
			return err
		}
		return replaceRecoveryCodes(tx, userID, codes, now)
	}); err != nil {
		return nil, err
	}
	return &EnableResp{Enabled: true, RecoveryCodes: codes}, nil
}

// DisableSelf disables MFA for the caller after verifying a valid TOTP or recovery code.
func (s *Service) DisableSelf(ctx context.Context, userID uint64, code string) error {
	if s.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	if ctx == nil {
		ctx = context.Background()
	}
	var factor SystemAuthFactor
	if err := s.db.WithContext(ctx).Where(userIDAndFactorTypeEnabledWhereClause, userID, "totp", common.StatusEnabled).First(&factor).Error; err != nil {
		return common.NewBadRequest("auth.mfa.not_enabled")
	}
	secret, err := DecryptMFASecret(factor.SecretEncrypted)
	if err != nil {
		return err
	}
	now := time.Now()
	valid := ValidateTOTPCode(secret, code, now)
	if !valid {
		consumed, cErr := s.consumeRecoveryCode(ctx, userID, code, now)
		if cErr != nil || !consumed {
			return common.NewBadRequest("auth.mfa.code_invalid")
		}
	}
	return s.AdminResetUserMFA(ctx, userID)
}

// RegenerateRecoveryCodes replaces all existing recovery codes for an enrolled user.
func (s *Service) RegenerateRecoveryCodes(ctx context.Context, userID uint64) ([]string, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	if ctx == nil {
		ctx = context.Background()
	}
	if err := s.ensureRecoveryTable(ctx); err != nil {
		return nil, err
	}
	var factor SystemAuthFactor
	if err := s.db.WithContext(ctx).Where(userIDAndFactorTypeEnabledWhereClause, userID, "totp", common.StatusEnabled).First(&factor).Error; err != nil {
		return nil, common.NewBadRequest("auth.mfa.not_enabled")
	}
	codes, err := generateRecoveryCodes(recoveryCodeCount)
	if err != nil {
		return nil, err
	}
	now := time.Now()
	if err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		return replaceRecoveryCodes(tx, userID, codes, now)
	}); err != nil {
		return nil, err
	}
	return codes, nil
}

// AdminResetUserMFA clears a user's MFA factor, recovery codes, and unconsumed challenges.
func (s *Service) AdminResetUserMFA(ctx context.Context, userID uint64) error {
	if s.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	if ctx == nil {
		ctx = context.Background()
	}
	return s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Where(whereUserID, userID).Delete(&SystemAuthFactor{}).Error; err != nil {
			return err
		}
		if err := tx.Where(whereUserID, userID).Delete(&SystemAuthMFAChallenge{}).Error; err != nil {
			return err
		}
		if tx.Migrator().HasTable(&SystemAuthMFARecoveryCode{}) {
			if err := tx.Where(whereUserID, userID).Delete(&SystemAuthMFARecoveryCode{}).Error; err != nil {
				return err
			}
		}
		return nil
	})
}

func (s *Service) consumeRecoveryCode(ctx context.Context, userID uint64, rawCode string, now time.Time) (bool, error) {
	if s.db == nil || strings.TrimSpace(rawCode) == "" {
		return false, nil
	}
	if !s.db.WithContext(ctx).Migrator().HasTable(&SystemAuthMFARecoveryCode{}) {
		return false, nil
	}
	hash := hashRecoveryCode(rawCode)
	res := s.db.WithContext(ctx).Model(&SystemAuthMFARecoveryCode{}).
		Where("user_id = ? AND code_hash = ? AND used_at IS NULL", userID, hash).
		Update("used_at", &now)
	if res.Error != nil {
		return false, res.Error
	}
	return res.RowsAffected > 0, nil
}

func replaceRecoveryCodes(tx *gorm.DB, userID uint64, codes []string, now time.Time) error {
	if err := tx.Where(whereUserID, userID).Delete(&SystemAuthMFARecoveryCode{}).Error; err != nil {
		return err
	}
	rows := make([]SystemAuthMFARecoveryCode, 0, len(codes))
	for _, code := range codes {
		rows = append(rows, SystemAuthMFARecoveryCode{
			UserID:    userID,
			CodeHash:  hashRecoveryCode(code),
			CreatedAt: now,
		})
	}
	if len(rows) == 0 {
		return nil
	}
	return tx.Create(&rows).Error
}
