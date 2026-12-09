package observability

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/secrets"
	"github.com/duanxldragon/pantheon-base/backend/pkg/security/ssrf"
	"gorm.io/datatypes"
)

func localTestNotificationService() *NotificationService {
	v := ssrf.DefaultValidator()
	v.BlockPrivateIPs = false
	v.DNSRebindProtection = false
	v.AllowedPorts = nil
	return &NotificationService{ssrfValidator: v}
}

func verifySlackNativePayload(t *testing.T, svc *NotificationService) {
	t.Helper()
	var body map[string]interface{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &body)
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	err := svc.sendSlack(map[string]interface{}{
		"webhookUrl": srv.URL,
		"channel":    "#alerts",
		"username":   "pantheon-bot",
	}, "HighCPU", "critical", map[string]interface{}{"value": 95})
	if err != nil {
		t.Fatalf("sendSlack failed: %v", err)
	}
	if _, wrapped := body["message"]; wrapped {
		t.Fatalf("Slack payload was double-wrapped by sendWebhook: %+v", body)
	}
	if _, ok := body["attachments"]; !ok {
		t.Fatalf("Slack payload missing top-level attachments: %+v", body)
	}
}

func verifyDingTalkNativePayloadAndSign(t *testing.T, svc *NotificationService) {
	t.Helper()
	var body map[string]interface{}
	var rawQuery string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rawQuery = r.URL.RawQuery
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &body)
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	secret := "SECtestsecret1234567890"
	err := svc.sendDingTalk(map[string]interface{}{
		"webhookUrl": srv.URL + "/robot/send?access_token=abc",
		"secret":     secret,
	}, "DiskFull", "warning", map[string]interface{}{"value": 91})
	if err != nil {
		t.Fatalf("sendDingTalk failed: %v", err)
	}
	if _, wrapped := body["message"]; wrapped {
		t.Fatalf("DingTalk payload was double-wrapped: %+v", body)
	}
	if body["msgtype"] != "markdown" {
		t.Fatalf("DingTalk payload missing top-level msgtype=markdown: %+v", body)
	}
	values, err := url.ParseQuery(rawQuery)
	if err != nil {
		t.Fatalf("parse DingTalk query: %v", err)
	}
	ts, err := strconv.ParseInt(values.Get("timestamp"), 10, 64)
	if err != nil || ts == 0 {
		t.Fatalf("invalid DingTalk timestamp: %q", rawQuery)
	}
	expectedSign := svc.generateDingTalkSign(ts, secret)
	if values.Get("sign") != expectedSign {
		t.Fatalf("DingTalk decoded sign = %q, want %q (rawQuery=%q)", values.Get("sign"), expectedSign, rawQuery)
	}
	// Ensure '+' or '=' in base64 signature was URL-escaped in raw query.
	if strings.Contains(expectedSign, "+") && !strings.Contains(rawQuery, "%2B") {
		t.Fatalf("DingTalk sign '+' not URL-escaped in %q", rawQuery)
	}
}

func verifyFeishuNativePayloadAndSign(t *testing.T, svc *NotificationService) {
	t.Helper()
	var body map[string]interface{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &body)
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	secret := "feishu-secret-key"
	err := svc.sendFeishu(map[string]interface{}{
		"webhookUrl": srv.URL,
		"secret":     secret,
	}, "PodCrash", "critical", map[string]interface{}{"pod": "api-0"})
	if err != nil {
		t.Fatalf("sendFeishu failed: %v", err)
	}
	if _, wrapped := body["message"]; wrapped {
		t.Fatalf("Feishu payload was double-wrapped: %+v", body)
	}
	if body["msg_type"] != "text" {
		t.Fatalf("Feishu payload missing top-level msg_type=text: %+v", body)
	}
	tsStr, ok := body["timestamp"].(string)
	if !ok || tsStr == "" {
		t.Fatalf("Feishu timestamp must be a JSON string, got %T (%v)", body["timestamp"], body["timestamp"])
	}
	// Verify Feishu official HMAC-SHA256: key = timestamp + "\n" + secret, message = "".
	h := hmac.New(sha256.New, []byte(tsStr+"\n"+secret))
	wantSign := base64.StdEncoding.EncodeToString(h.Sum(nil))
	if body["sign"] != wantSign {
		t.Fatalf("Feishu sign = %v, want %q", body["sign"], wantSign)
	}
}

func TestNotificationChannelsSendNativePayloadsAndValidSignatures(t *testing.T) {
	svc := localTestNotificationService()

	t.Run("slack-native-json", func(t *testing.T) {
		verifySlackNativePayload(t, svc)
	})
	t.Run("dingtalk-native-json-and-escaped-sign", func(t *testing.T) {
		verifyDingTalkNativePayloadAndSign(t, svc)
	})
	t.Run("feishu-native-json-string-timestamp-and-hmac", func(t *testing.T) {
		verifyFeishuNativePayloadAndSign(t, svc)
	})
}

func TestWebhookURLHeadersEncryptionAndEmailCRLFRejection(t *testing.T) {
	t.Setenv(secrets.BusinessSecretKeyEnv, "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")

	cfg := map[string]interface{}{
		"url":    "https://hooks.example.com/secret-token",
		"method": "POST",
		"headers": map[string]interface{}{
			"Authorization": "Bearer super-secret",
		},
	}
	encrypted, err := encryptNotificationConfig(cfg)
	if err != nil {
		t.Fatalf("encryptNotificationConfig: %v", err)
	}
	if !strings.HasPrefix(encrypted["url"].(string), "v1:") {
		t.Fatalf("webhook url not encrypted: %+v", encrypted)
	}
	if !strings.HasPrefix(encrypted["headers"].(string), "v1:") {
		t.Fatalf("webhook headers not encrypted: %+v", encrypted)
	}

	redacted := redactNotificationConfig(encrypted)
	if _, hasURL := redacted["url"]; hasURL {
		t.Fatalf("webhook url leaked in redacted response: %+v", redacted)
	}
	if _, hasHeaders := redacted["headers"]; hasHeaders {
		t.Fatalf("webhook headers leaked in redacted response: %+v", redacted)
	}
	if redacted["hasSecret"] != true {
		t.Fatalf("expected hasSecret=true in redacted response: %+v", redacted)
	}

	decrypted, err := decryptNotificationConfig(encrypted)
	if err != nil {
		t.Fatalf("decryptNotificationConfig: %v", err)
	}
	if decrypted["url"] != "https://hooks.example.com/secret-token" {
		t.Fatalf("decrypted url mismatch: %v", decrypted["url"])
	}
	headers, ok := decrypted["headers"].(map[string]interface{})
	if !ok || headers["Authorization"] != "Bearer super-secret" {
		t.Fatalf("decrypted headers mismatch: %+v", decrypted["headers"])
	}

	svc := localTestNotificationService()
	if err := svc.sendEmail(map[string]interface{}{
		"smtpHost":   "smtp.example.com",
		"smtpPort":   float64(587),
		"fromAddr":   "alert@example.com\r\nBcc: attacker@evil.com",
		"recipients": []interface{}{"ops@example.com"},
	}, "Rule", "critical", map[string]interface{}{}); err == nil {
		t.Fatal("expected CRLF in fromAddr to be rejected")
	}
	if err := svc.sendEmail(map[string]interface{}{
		"smtpHost":   "smtp.example.com",
		"smtpPort":   float64(587),
		"fromAddr":   "alert@example.com",
		"recipients": []interface{}{"ops@example.com\nBcc: attacker@evil.com"},
	}, "Rule", "critical", map[string]interface{}{}); err == nil {
		t.Fatal("expected CRLF in recipient to be rejected")
	}
}

func TestDatasourceAllowedPortsIncludeVictoriaMetricsAndTempo(t *testing.T) {
	svc := NewDatasourceService(nil)
	for _, port := range []int{8428, 3200} {
		found := false
		for _, allowed := range svc.ssrfValidator.AllowedPorts {
			if allowed == port {
				found = true
				break
			}
		}
		if !found {
			t.Fatalf("port %d missing from DatasourceService AllowedPorts: %v", port, svc.ssrfValidator.AllowedPorts)
		}
	}
}

func TestAlertEvaluatorAllSeriesAndThresholdEvaluation(t *testing.T) {
	promResult := map[string]interface{}{
		"status": "success",
		"data": map[string]interface{}{
			"result": []interface{}{
				map[string]interface{}{"metric": map[string]interface{}{"pod": "pod-healthy"}, "value": []interface{}{1700000000, "0"}},
				map[string]interface{}{"metric": map[string]interface{}{"pod": "pod-hot"}, "value": []interface{}{1700000000, "92.5"}},
			},
		},
	}
	series, err := extractPromQLSeriesValues(promResult)
	if err != nil || len(series) != 2 {
		t.Fatalf("extractPromQLSeriesValues = %v, %v", series, err)
	}

	// Default PromQL evaluation: second series > 0 must fire even though first series is 0.
	fired, val := evaluateAlertSeries(&AlertRule{}, series)
	if !fired || val != 92.5 {
		t.Fatalf("multi-series alert missed second breaching pod: fired=%v val=%v", fired, val)
	}

	// Explicit operator/threshold evaluation via annotations.
	ruleWithThreshold := &AlertRule{
		Annotations: datatypes.JSON(`{"operator":">=","threshold":"90"}`),
	}
	fired, val = evaluateAlertSeries(ruleWithThreshold, []float64{50, 92.5})
	if !fired || val != 92.5 {
		t.Fatalf("expected >= 90 to fire at 92.5, got fired=%v val=%v", fired, val)
	}
	fired, _ = evaluateAlertSeries(ruleWithThreshold, []float64{50, 89.9})
	if fired {
		t.Fatal("expected >= 90 not to fire for [50, 89.9]")
	}

	ruleLessThan := &AlertRule{
		Labels: datatypes.JSON(`{"operator":"<","threshold":"1"}`),
	}
	fired, val = evaluateAlertSeries(ruleLessThan, []float64{1, 0})
	if !fired || val != 0 {
		t.Fatalf("expected < 1 to fire at 0, got fired=%v val=%v", fired, val)
	}
}
