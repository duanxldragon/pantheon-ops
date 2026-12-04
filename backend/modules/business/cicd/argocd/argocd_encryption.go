package argocd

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
	argoCDEncryptionVersion = "v1"
	encryptionKeyEnv        = "PANTHEON_ARGOCD_ENCRYPTION_KEY"
)

var (
	errEncryptionKeyMissing = errors.New("argocd.encryption_key_missing")
	errEncryptionKeyInvalid = errors.New("argocd.encryption_key_invalid")
	errCiphertextMalformed  = errors.New("argocd.ciphertext_malformed")
	errCiphertextTampered   = errors.New("argocd.ciphertext_tampered")
)

// EncryptSecret encrypts sensitive data using AES-256-GCM.
func EncryptSecret(plaintext string) (string, error) {
	if plaintext == "" {
		return "", nil
	}

	key, _, err := loadEncryptionKeys()
	if err != nil {
		return "", err
	}

	block, err := aes.NewCipher(key)
	if err != nil {
		return "", errEncryptionKeyInvalid
	}

	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", errEncryptionKeyInvalid
	}

	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}

	sealed := gcm.Seal(nonce, nonce, []byte(plaintext), nil)
	return argoCDEncryptionVersion + ":" + base64.StdEncoding.EncodeToString(sealed), nil
}

// DecryptSecret decrypts sensitive data, falling back to the legacy ASCII-slice
// key for historical 64-char hex ciphertexts created prior to hex decoding.
func DecryptSecret(ciphertext string) (string, error) {
	if ciphertext == "" {
		return "", nil
	}

	version, payload, ok := strings.Cut(ciphertext, ":")
	if !ok || version != argoCDEncryptionVersion {
		return "", errCiphertextMalformed
	}

	raw, err := base64.StdEncoding.DecodeString(payload)
	if err != nil {
		return "", errCiphertextMalformed
	}

	key, legacyKey, err := loadEncryptionKeys()
	if err != nil {
		return "", err
	}

	if plain, decErr := openGCM(key, raw); decErr == nil {
		return plain, nil
	} else if !errors.Is(decErr, errCiphertextTampered) || len(legacyKey) == 0 {
		return "", decErr
	}

	return openGCM(legacyKey, raw)
}

func openGCM(key, raw []byte) (string, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", errEncryptionKeyInvalid
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", errEncryptionKeyInvalid
	}
	if len(raw) < gcm.NonceSize() {
		return "", errCiphertextMalformed
	}
	nonce, cipherData := raw[:gcm.NonceSize()], raw[gcm.NonceSize():]
	plain, err := gcm.Open(nil, nonce, cipherData, nil)
	if err != nil {
		return "", errCiphertextTampered
	}
	return string(plain), nil
}

func loadEncryptionKey() ([]byte, error) {
	primary, _, err := loadEncryptionKeys()
	return primary, err
}

func loadEncryptionKeys() (primary []byte, legacy []byte, err error) {
	// Try ArgoCD specific key first
	raw := strings.TrimSpace(os.Getenv(encryptionKeyEnv))
	if raw == "" {
		// Fall back to general encryption key
		raw = strings.TrimSpace(os.Getenv("PANTHEON_ENCRYPTION_KEY"))
	}
	if raw == "" {
		return nil, nil, errEncryptionKeyMissing
	}

	// If 64 hex characters, decode to the full 32-byte (256-bit) key and retain
	// the legacy first-32-ASCII-bytes key for decrypting historical ciphertexts.
	if len(raw) == 64 {
		if decoded, decErr := hex.DecodeString(raw); decErr == nil && len(decoded) == 32 {
			return decoded, []byte(raw[:32]), nil
		}
		return []byte(raw[:32]), nil, nil
	}

	// If exactly 32 bytes, use as-is
	if len(raw) == 32 {
		return []byte(raw), nil, nil
	}

	// Try base64 decode
	if key, decErr := base64.StdEncoding.DecodeString(raw); decErr == nil && len(key) == 32 {
		return key, nil, nil
	}

	return nil, nil, errEncryptionKeyInvalid
}
