package credential

import (
	"strings"
	"testing"
)

func TestCredentialEncryptDecryptRoundTripAndKeyValidation(t *testing.T) {
	t.Setenv(KeyEnv, "")
	if _, err := EncryptSecret("secret"); err == nil || !strings.Contains(err.Error(), "key_missing") {
		t.Fatalf("expected missing key error, got %v", err)
	}
	t.Setenv(KeyEnv, "not-hex")
	if _, err := EncryptSecret("secret"); err == nil || !strings.Contains(err.Error(), "key_invalid") {
		t.Fatalf("expected invalid key error, got %v", err)
	}
	t.Setenv(KeyEnv, strings.Repeat("ab", 32))
	encrypted, err := EncryptSecret("p@ssw0rd")
	if err != nil {
		t.Fatalf("encrypt: %v", err)
	}
	if strings.Contains(encrypted, "p@ssw0rd") {
		t.Fatal("encrypted value leaked plaintext")
	}
	plain, err := DecryptSecret(encrypted)
	if err != nil || plain != "p@ssw0rd" {
		t.Fatalf("decrypt: %q err=%v", plain, err)
	}
	if _, err := DecryptSecret("v2:abc"); err == nil || !strings.Contains(err.Error(), "malformed") {
		t.Fatalf("expected malformed error, got %v", err)
	}
	tampered := encrypted[:len(encrypted)-2] + "AA"
	if tampered == encrypted {
		tampered = encrypted[:len(encrypted)-2] + "BB"
	}
	if _, err := DecryptSecret(tampered); err == nil {
		t.Fatal("tampered ciphertext must not decrypt")
	}
}
