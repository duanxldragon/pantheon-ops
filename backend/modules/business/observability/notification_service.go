package observability

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/secrets"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/security/ssrf"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/datatypes"
	"gorm.io/gorm"
)

const maxNotificationResponseBytes = 64 << 10 // 64 KiB

var notificationSecretFields = []string{"password", "secret", "webhookUrl", "url", "headers"}

// NotificationService manages notification channels and sends alerts.
type NotificationService struct {
	db            *gorm.DB
	ssrfValidator *ssrf.Validator
	tenantID      uint64
	tenantBound   bool
}

// NewNotificationService creates a new NotificationService.
func NewNotificationService(db *gorm.DB) *NotificationService {
	validator := ssrf.DefaultValidator()
	validator.AllowedPorts = []int{80, 443, 8080, 9090}
	return &NotificationService{
		db:            db,
		ssrfValidator: validator,
	}
}

// WithTenantContext binds a copy for one request or background rule.
func (s *NotificationService) WithTenantContext(tc *tenant.Context) (*NotificationService, error) {
	if s == nil || s.db == nil || tc == nil || (tc.Mode != tenant.ModeCompat && tc.Mode != tenant.ModeMulti) || (tc.Mode == tenant.ModeCompat && tc.TenantID != 0) {
		return nil, ErrWorkspaceDenied
	}
	copied := *s
	copied.tenantID = tc.TenantID
	copied.tenantBound = true
	return &copied, nil
}

func (s *NotificationService) tenantDB() *gorm.DB { return s.db.Where("tenant_id = ?", s.tenantID) }

func encryptNotificationConfig(config map[string]interface{}) (map[string]interface{}, error) {
	protected, err := secrets.EncryptConfigFields(config, notificationSecretFields...)
	if err != nil {
		return nil, err
	}
	if rawHeaders, exists := protected["headers"]; exists {
		switch typed := rawHeaders.(type) {
		case map[string]interface{}:
			if len(typed) > 0 {
				encoded, err := json.Marshal(typed)
				if err != nil {
					return nil, err
				}
				encrypted, err := secrets.Encrypt(string(encoded))
				if err != nil {
					return nil, err
				}
				protected["headers"] = encrypted
			}
		case map[string]string:
			if len(typed) > 0 {
				encoded, err := json.Marshal(typed)
				if err != nil {
					return nil, err
				}
				encrypted, err := secrets.Encrypt(string(encoded))
				if err != nil {
					return nil, err
				}
				protected["headers"] = encrypted
			}
		}
	}
	return protected, nil
}

func decryptNotificationConfig(config map[string]interface{}) (map[string]interface{}, error) {
	plain, err := secrets.DecryptConfigFields(config, notificationSecretFields...)
	if err != nil {
		return nil, err
	}
	if rawHeaders, ok := plain["headers"].(string); ok && strings.TrimSpace(rawHeaders) != "" {
		var parsed map[string]interface{}
		if err := json.Unmarshal([]byte(rawHeaders), &parsed); err != nil {
			return nil, err
		}
		plain["headers"] = parsed
	}
	return plain, nil
}

func redactNotificationConfig(config map[string]interface{}) map[string]interface{} {
	hasMapHeaders := false
	if m, ok := config["headers"].(map[string]interface{}); ok && len(m) > 0 {
		hasMapHeaders = true
	}
	redacted := secrets.RedactConfigFields(config, notificationSecretFields...)
	if hasMapHeaders {
		redacted["hasSecret"] = true
	}
	return redacted
}

func hasEmptyOrMissingHeaders(incoming map[string]interface{}) bool {
	incomingHeaders, exists := incoming["headers"]
	if !exists {
		return true
	}
	m, ok := incomingHeaders.(map[string]interface{})
	return ok && len(m) == 0
}

func preserveNotificationConfig(incoming, stored map[string]interface{}) map[string]interface{} {
	merged := secrets.PreserveStoredFields(incoming, stored, notificationSecretFields...)
	if hasEmptyOrMissingHeaders(incoming) {
		if storedHeaders, ok := stored["headers"]; ok {
			merged["headers"] = storedHeaders
		}
	}
	return merged
}

// Migrate creates or updates database schema.
func (s *NotificationService) Migrate() error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	if err := s.db.AutoMigrate(&NotificationChannel{}, &NotificationLog{}); err != nil {
		return err
	}
	return s.encryptStoredChannelConfigs()
}

// CreateChannel adds a new notification channel.
func (s *NotificationService) CreateChannel(dto NotificationChannelDTO, createdBy string, scopes ...*common.DataScopeReq) (*NotificationChannelResponse, error) {
	protectedConfig, err := encryptNotificationConfig(dto.Config)
	if err != nil {
		return nil, err
	}
	configJSON, err := json.Marshal(protectedConfig)
	if err != nil {
		return nil, err
	}

	record := &NotificationChannel{
		TenantID:  s.tenantID,
		DeptID:    ownedDeptID(firstDataScope(scopes)),
		Name:      dto.Name,
		Type:      dto.Type,
		Enabled:   dto.Enabled,
		Config:    datatypes.JSON(configJSON),
		Status:    "active",
		CreatedBy: createdBy,
	}

	if err := s.db.Create(record).Error; err != nil {
		return nil, err
	}

	return s.toChannelResponse(record), nil
}

// ListChannels returns all notification channels.
func (s *NotificationService) ListChannels(scopes ...*common.DataScopeReq) (*NotificationChannelListResponse, error) {
	var records []NotificationChannel
	if err := s.tenantDB().Scopes(database.WithDataScope(firstDataScope(scopes))).Order("created_at DESC").Find(&records).Error; err != nil {
		return nil, err
	}

	items := make([]NotificationChannelResponse, len(records))
	for i, r := range records {
		items[i] = *s.toChannelResponse(&r)
	}

	return &NotificationChannelListResponse{
		Items: items,
		Total: int64(len(items)),
	}, nil
}

// GetChannelByID retrieves a channel by ID.
func (s *NotificationService) GetChannelByID(id uint64, scopes ...*common.DataScopeReq) (*NotificationChannelResponse, error) {
	var record NotificationChannel
	if err := s.tenantDB().Scopes(database.WithDataScope(firstDataScope(scopes))).First(&record, id).Error; err != nil {
		return nil, err
	}
	return s.toChannelResponse(&record), nil
}

// UpdateChannel modifies an existing channel.
func (s *NotificationService) UpdateChannel(id uint64, dto NotificationChannelDTO, scopes ...*common.DataScopeReq) error {
	var record NotificationChannel
	if err := s.tenantDB().Scopes(database.WithDataScope(firstDataScope(scopes))).First(&record, id).Error; err != nil {
		return err
	}
	var storedConfig map[string]interface{}
	if err := json.Unmarshal(record.Config, &storedConfig); err != nil {
		return err
	}
	config := preserveNotificationConfig(dto.Config, storedConfig)
	protectedConfig, err := encryptNotificationConfig(config)
	if err != nil {
		return err
	}
	configJSON, err := json.Marshal(protectedConfig)
	if err != nil {
		return err
	}

	updates := map[string]interface{}{
		"name":    dto.Name,
		"type":    dto.Type,
		"enabled": dto.Enabled,
		"config":  configJSON,
	}

	return s.tenantDB().Model(&NotificationChannel{}).Where("id = ?", id).Updates(updates).Error // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
}

// DeleteChannel removes a channel.
func (s *NotificationService) DeleteChannel(id uint64, scopes ...*common.DataScopeReq) error {
	result := s.tenantDB().Scopes(database.WithDataScope(firstDataScope(scopes))).Where(idWhereClause, id).Delete(&NotificationChannel{})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}
	return nil
}

// SendTest delivers a synthetic notification through one channel so operators
// can verify connectivity without waiting for a real alert. It never returns
// or echoes channel credentials.
func (s *NotificationService) SendTest(channelID uint64, scopes ...*common.DataScopeReq) error {
	if _, err := s.GetChannelByID(channelID, scopes...); err != nil {
		return err
	}
	return s.SendNotification(channelID, 0, 0, "Pantheon test notification", "info", map[string]interface{}{
		"text":    "This is a test notification sent from the Pantheon observability console.",
		"source":  "manual_test",
		"channel": channelID,
	})
}

// SendNotification sends an alert notification through a channel.
func (s *NotificationService) SendNotification(channelID, eventID, ruleID uint64, ruleName, severity string, message map[string]interface{}) error {
	var channel NotificationChannel
	if err := s.tenantDB().First(&channel, channelID).Error; err != nil {
		return err
	}

	if !channel.Enabled {
		return fmt.Errorf("channel disabled")
	}

	var config map[string]interface{}
	if err := json.Unmarshal(channel.Config, &config); err != nil {
		return err
	}
	config, err := decryptNotificationConfig(config)
	if err != nil {
		return err
	}

	switch channel.Type {
	case "email":
		err = s.sendEmail(config, ruleName, severity, message)
	case "webhook":
		err = s.sendWebhook(config, ruleName, severity, message)
	case "slack":
		err = s.sendSlack(config, ruleName, severity, message)
	case "dingtalk":
		err = s.sendDingTalk(config, ruleName, severity, message)
	case "feishu":
		err = s.sendFeishu(config, ruleName, severity, message)
	default:
		err = fmt.Errorf("unsupported channel type: %s", channel.Type)
	}

	// Log notification
	status := "success"
	errorMsg := ""
	if err != nil {
		status = "failed"
		errorMsg = err.Error()
	}

	log := &NotificationLog{
		TenantID:  s.tenantID,
		DeptID:    channel.DeptID,
		ChannelID: channelID,
		EventID:   eventID,
		RuleID:    ruleID,
		RuleName:  ruleName,
		Severity:  severity,
		Status:    status,
		Error:     errorMsg,
		SentAt:    time.Now(),
	}

	_ = s.db.Create(log).Error

	return err
}

func sanitizeSMTPHeader(value string) string {
	return strings.NewReplacer("\r", "", "\n", "").Replace(value)
}

func (s *NotificationService) sendEmail(config map[string]interface{}, ruleName, severity string, message map[string]interface{}) error {
	recipients, _ := config["recipients"].([]interface{})
	smtpHost, _ := config["smtpHost"].(string)
	smtpPort, _ := config["smtpPort"].(float64)
	username, _ := config["username"].(string)
	password, _ := config["password"].(string)
	fromAddr, _ := config["fromAddr"].(string)

	if len(recipients) == 0 || smtpHost == "" {
		return fmt.Errorf("missing email configuration")
	}
	if strings.ContainsAny(fromAddr, "\r\n") {
		return fmt.Errorf("invalid email sender address")
	}

	subject := sanitizeSMTPHeader(fmt.Sprintf("[%s] Alert: %s", severity, ruleName))
	body := fmt.Sprintf("Alert Rule: %s\nSeverity: %s\n\n%v", ruleName, severity, message)

	to := make([]string, 0, len(recipients))
	for _, r := range recipients {
		if email, ok := r.(string); ok {
			email = strings.TrimSpace(email)
			if email == "" {
				continue
			}
			if strings.ContainsAny(email, "\r\n") {
				return fmt.Errorf("invalid email recipient")
			}
			to = append(to, email)
		}
	}
	if len(to) == 0 {
		return fmt.Errorf("missing email recipients")
	}

	msg := []byte(fmt.Sprintf("To: %s\r\nSubject: %s\r\n\r\n%s", strings.Join(to, ", "), subject, body))

	if smtpPort != float64(int(smtpPort)) {
		return fmt.Errorf("invalid SMTP port")
	}
	return s.sendSMTP(smtpHost, int(smtpPort), username, password, fromAddr, to, msg)
}

func (s *NotificationService) postJSON(targetURL, method string, timeoutSeconds float64, headers map[string]interface{}, payload interface{}, invalidURLErrPrefix string) error {
	if err := s.ssrfValidator.ValidateURL(targetURL); err != nil {
		return fmt.Errorf("%s: %w", invalidURLErrPrefix, err)
	}
	if method == "" {
		method = http.MethodPost
	}
	if timeoutSeconds <= 0 {
		timeoutSeconds = 10
	}

	jsonData, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequest(method, targetURL, bytes.NewBuffer(jsonData))
	if err != nil {
		return err
	}

	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		if strings.ContainsAny(k, "\r\n") {
			continue
		}
		req.Header.Set(k, sanitizeSMTPHeader(fmt.Sprintf("%v", v)))
	}

	client := s.ssrfValidator.CreateHTTPClient(time.Duration(timeoutSeconds) * time.Second)
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode >= 400 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, maxNotificationResponseBytes))
		return fmt.Errorf("webhook failed with status %d: %s", resp.StatusCode, string(body))
	}

	return nil
}

func (s *NotificationService) sendWebhook(config map[string]interface{}, ruleName, severity string, message map[string]interface{}) error {
	targetURL, _ := config["url"].(string)
	method, _ := config["method"].(string)
	timeout, _ := config["timeout"].(float64)

	if targetURL == "" {
		return fmt.Errorf("missing webhook url")
	}

	payload := map[string]interface{}{
		"ruleName":  ruleName,
		"severity":  severity,
		"message":   message,
		"timestamp": time.Now().Unix(),
	}

	headers, _ := config["headers"].(map[string]interface{})
	return s.postJSON(targetURL, method, timeout, headers, payload, "observability.webhook_invalid_url")
}

func (s *NotificationService) sendSlack(config map[string]interface{}, ruleName, severity string, message map[string]interface{}) error {
	webhookURL, _ := config["webhookUrl"].(string)
	channel, _ := config["channel"].(string)
	username, _ := config["username"].(string)
	timeout, _ := config["timeout"].(float64)

	if webhookURL == "" {
		return fmt.Errorf("missing slack webhook url")
	}

	color := "warning"
	switch severity {
	case "critical":
		color = "danger"
	case "info":
		color = "good"
	}

	payload := map[string]interface{}{
		"username": username,
		"channel":  channel,
		"attachments": []map[string]interface{}{
			{
				"color":     color,
				"title":     fmt.Sprintf("[%s] %s", severity, ruleName),
				"text":      fmt.Sprintf("%v", message),
				"timestamp": time.Now().Unix(),
			},
		},
	}

	return s.postJSON(webhookURL, http.MethodPost, timeout, nil, payload, "observability.slack_invalid_url")
}

func (s *NotificationService) sendDingTalk(config map[string]interface{}, ruleName, severity string, message map[string]interface{}) error {
	webhookURL, _ := config["webhookUrl"].(string)
	secret, _ := config["secret"].(string)
	timeout, _ := config["timeout"].(float64)

	if webhookURL == "" {
		return fmt.Errorf("missing dingtalk webhook url")
	}

	targetURL := webhookURL
	if secret != "" {
		timestamp := time.Now().UnixMilli()
		sign := s.generateDingTalkSign(timestamp, secret)
		sep := "&"
		if !strings.Contains(targetURL, "?") {
			sep = "?"
		}
		targetURL = fmt.Sprintf("%s%stimestamp=%d&sign=%s", targetURL, sep, timestamp, url.QueryEscape(sign))
	}

	text := fmt.Sprintf("## [%s] %s\n\n%v", severity, ruleName, message)

	payload := map[string]interface{}{
		"msgtype": "markdown",
		"markdown": map[string]string{
			"title": ruleName,
			"text":  text,
		},
	}

	return s.postJSON(targetURL, http.MethodPost, timeout, nil, payload, "observability.dingtalk_invalid_url")
}

func (s *NotificationService) sendFeishu(config map[string]interface{}, ruleName, severity string, message map[string]interface{}) error {
	webhookURL, _ := config["webhookUrl"].(string)
	secret, _ := config["secret"].(string)
	timeout, _ := config["timeout"].(float64)

	if webhookURL == "" {
		return fmt.Errorf("missing feishu webhook url")
	}

	timestamp := time.Now().Unix()
	sign := ""
	if secret != "" {
		sign = s.generateFeishuSign(timestamp, secret)
	}

	text := fmt.Sprintf("[%s] %s\n\n%v", severity, ruleName, message)

	payload := map[string]interface{}{
		"timestamp": strconv.FormatInt(timestamp, 10),
		"sign":      sign,
		"msg_type":  "text",
		"content": map[string]string{
			"text": text,
		},
	}

	return s.postJSON(webhookURL, http.MethodPost, timeout, nil, payload, "observability.feishu_invalid_url")
}

func (s *NotificationService) generateDingTalkSign(timestamp int64, secret string) string {
	stringToSign := fmt.Sprintf("%d\n%s", timestamp, secret)
	h := hmac.New(sha256.New, []byte(secret))
	h.Write([]byte(stringToSign))
	return base64.StdEncoding.EncodeToString(h.Sum(nil))
}

func (s *NotificationService) generateFeishuSign(timestamp int64, secret string) string {
	stringToSign := fmt.Sprintf("%d\n%s", timestamp, secret)
	h := hmac.New(sha256.New, []byte(stringToSign))
	_, _ = h.Write([]byte{})
	return base64.StdEncoding.EncodeToString(h.Sum(nil))
}

func (s *NotificationService) toChannelResponse(r *NotificationChannel) *NotificationChannelResponse {
	var config map[string]interface{}
	_ = json.Unmarshal(r.Config, &config)
	config = redactNotificationConfig(config)

	return &NotificationChannelResponse{
		ID:        r.ID,
		DeptID:    r.DeptID,
		Name:      r.Name,
		Type:      r.Type,
		Enabled:   r.Enabled,
		Config:    config,
		Status:    r.Status,
		CreatedAt: r.CreatedAt,
		CreatedBy: r.CreatedBy,
	}
}

func (s *NotificationService) encryptStoredChannelConfigs() error {
	var records []NotificationChannel
	if err := s.db.Find(&records).Error; err != nil {
		return err
	}
	for i := range records {
		var config map[string]interface{}
		if err := json.Unmarshal(records[i].Config, &config); err != nil {
			return err
		}
		protected, err := encryptNotificationConfig(config)
		if err != nil {
			return err
		}
		encoded, err := json.Marshal(protected)
		if err != nil {
			return err
		}
		if err := s.db.Model(&NotificationChannel{}).Where(idWhereClause, records[i].ID).Update("config", encoded).Error; err != nil {
			return err
		}
	}
	return nil
}
