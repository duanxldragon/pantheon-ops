package credential

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"strings"
)

const (
	// KeyEnv is the environment variable holding the 32-byte hex credential key.
	KeyEnv = "PANTHEON_DEPLOY_CREDENTIAL_KEY"

	// AuthModePassword is the password authentication mode.
	AuthModePassword = "password"
	// AuthModePrivateKey is the private key authentication mode.
	AuthModePrivateKey = "private_key"
	// StatusActive marks a credential available for resolution.
	StatusActive = "active"
	// StatusDisabled marks a credential retained but unavailable for resolution.
	StatusDisabled = "disabled"
)

// EncryptSecret encrypts plaintext with AES-256-GCM using KeyEnv.
func EncryptSecret(value string) (string, error) {
	key, err := credentialKey()
	if err != nil {
		return "", err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}
	return "v1:" + base64.StdEncoding.EncodeToString(gcm.Seal(nonce, nonce, []byte(value), nil)), nil
}

// DecryptSecret decrypts a value produced by EncryptSecret.
func DecryptSecret(value string) (string, error) {
	version, encoded, ok := strings.Cut(value, ":")
	if !ok || version != "v1" {
		return "", errors.New("business.deploy.credential.malformed")
	}
	key, err := credentialKey()
	if err != nil {
		return "", err
	}
	raw, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return "", errors.New("business.deploy.credential.malformed")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	if len(raw) < gcm.NonceSize() {
		return "", errors.New("business.deploy.credential.malformed")
	}
	plain, err := gcm.Open(nil, raw[:gcm.NonceSize()], raw[gcm.NonceSize():], nil)
	if err != nil {
		return "", errors.New("business.deploy.credential.tampered")
	}
	return string(plain), nil
}

// Key returns the validated 32-byte credential encryption key from KeyEnv.
func Key() ([]byte, error) {
	raw := strings.TrimSpace(os.Getenv(KeyEnv))
	if raw == "" {
		return nil, errors.New("business.deploy.credential.key_missing")
	}
	key, err := hex.DecodeString(raw)
	if err != nil || len(key) != 32 {
		return nil, errors.New("business.deploy.credential.key_invalid")
	}
	return key, nil
}

func credentialKey() ([]byte, error) { return Key() }
