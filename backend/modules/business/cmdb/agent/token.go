package agent

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
)

const agentTokenBytes = 32

// newAgentToken generates a high-entropy one-time Agent token.
func newAgentToken() (string, error) {
	raw := make([]byte, agentTokenBytes)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	return agentTokenPrefix + base64.RawURLEncoding.EncodeToString(raw), nil
}

// hashAgentToken returns the lowercase hex SHA-256 digest stored in the DB.
func hashAgentToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

// agentTokenHint returns a short non-secret prefix/suffix hint for list views.
func agentTokenHint(token string) string {
	if len(token) < 24 {
		// Never echo raw input; callers always pass fixed-length generated tokens.
		return ""
	}
	return token[:15] + "..." + token[len(token)-4:]
}
