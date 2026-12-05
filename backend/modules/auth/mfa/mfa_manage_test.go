package mfa

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func assertMFAStatus(t *testing.T, svc *Service, userID uint64, wantEnabled bool, wantRemaining int64) {
	t.Helper()
	status, err := svc.GetStatus(context.Background(), userID)
	if err != nil {
		t.Fatalf("get status: %v", err)
	}
	if status.Enabled != wantEnabled || status.RecoveryCodesRemaining != wantRemaining {
		t.Fatalf("unexpected status: got enabled=%v remaining=%d, want enabled=%v remaining=%d",
			status.Enabled, status.RecoveryCodesRemaining, wantEnabled, wantRemaining)
	}
}

func TestMFASelfServiceLifecycleAndRecoveryCodes(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&SystemAuthFactor{}, &SystemAuthMFAChallenge{}, &SystemAuthMFARecoveryCode{}); err != nil {
		t.Fatalf("auto migrate mfa tables: %v", err)
	}

	svc := NewService(db, nil, nil, nil)
	ctx := context.Background()
	const userID uint64 = 42

	assertMFAStatus(t, svc, userID, false, 0)

	setup, err := svc.BeginSelfSetup(ctx, userID, "alice")
	if err != nil || setup.Secret == "" || !strings.HasPrefix(setup.OtpauthURL, "otpauth://totp/") {
		t.Fatalf("begin setup failed: setup=%+v err=%v", setup, err)
	}
	if _, err := svc.ConfirmSelfEnable(ctx, userID, "000000"); err == nil {
		t.Fatal("expected invalid TOTP code to fail ConfirmSelfEnable")
	}

	validCode := generateTOTPCode(setup.Secret, time.Now().Unix()/totpPeriod)
	enableResp, err := svc.ConfirmSelfEnable(ctx, userID, validCode)
	if err != nil || !enableResp.Enabled || len(enableResp.RecoveryCodes) != recoveryCodeCount {
		t.Fatalf("confirm enable failed: resp=%+v err=%v", enableResp, err)
	}
	assertMFAStatus(t, svc, userID, true, recoveryCodeCount)

	firstCode := enableResp.RecoveryCodes[0]
	consumed, err := svc.consumeRecoveryCode(ctx, userID, strings.ToLower(strings.ReplaceAll(firstCode, "-", "")), time.Now())
	if err != nil || !consumed {
		t.Fatalf("expected recovery code to be consumed, consumed=%v err=%v", consumed, err)
	}
	if replayed, rErr := svc.consumeRecoveryCode(ctx, userID, firstCode, time.Now()); rErr != nil || replayed {
		t.Fatalf("expected recovery code replay to fail, replayed=%v err=%v", replayed, rErr)
	}

	regenerated, err := svc.RegenerateRecoveryCodes(ctx, userID)
	if err != nil || len(regenerated) != recoveryCodeCount {
		t.Fatalf("regenerate recovery codes failed: len=%d err=%v", len(regenerated), err)
	}
	if err := svc.DisableSelf(ctx, userID, regenerated[0]); err != nil {
		t.Fatalf("disable self with recovery code: %v", err)
	}
	assertMFAStatus(t, svc, userID, false, 0)
}

func TestMFAChallengeAttemptLockout(t *testing.T) {
	challengeID := "challenge-lockout-test"
	clearChallengeFailures(challengeID)
	defer clearChallengeFailures(challengeID)

	for i := 1; i < maxChallengeAttempts; i++ {
		if recordChallengeFailure(challengeID) {
			t.Fatalf("should not lock on attempt %d/%d", i, maxChallengeAttempts)
		}
	}
	if !recordChallengeFailure(challengeID) {
		t.Fatalf("expected lockout on attempt %d", maxChallengeAttempts)
	}
}
