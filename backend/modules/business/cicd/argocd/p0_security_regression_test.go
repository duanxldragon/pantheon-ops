package argocd

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestArgoCDEncryptionDecodesHexKeyAndSupportsLegacyDecrypt(t *testing.T) {
	hexKey := "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	t.Setenv(encryptionKeyEnv, hexKey)

	primary, legacy, err := loadEncryptionKeys()
	if err != nil {
		t.Fatalf("loadEncryptionKeys failed: %v", err)
	}
	wantDecoded, _ := hex.DecodeString(hexKey)
	if string(primary) != string(wantDecoded) {
		t.Fatalf("primary key did not hex-decode full 32 bytes: got %x want %x", primary, wantDecoded)
	}
	if string(legacy) != hexKey[:32] {
		t.Fatalf("legacy key mismatch: got %q want %q", string(legacy), hexKey[:32])
	}

	// New ciphertext uses full 256-bit hex-decoded key.
	cipherText, err := EncryptSecret("argocd-bearer-token")
	if err != nil {
		t.Fatalf("EncryptSecret failed: %v", err)
	}
	plain, err := DecryptSecret(cipherText)
	if err != nil || plain != "argocd-bearer-token" {
		t.Fatalf("DecryptSecret new ciphertext = %q, %v", plain, err)
	}

	// Historical ciphertext encrypted with legacy []byte(hexKey[:32]) must still decrypt.
	block, err := aes.NewCipher([]byte(hexKey[:32]))
	if err != nil {
		t.Fatal(err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		t.Fatal(err)
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		t.Fatal(err)
	}
	legacyCipher := argoCDEncryptionVersion + ":" + base64.StdEncoding.EncodeToString(gcm.Seal(nonce, nonce, []byte("legacy-token"), nil))
	legacyPlain, err := DecryptSecret(legacyCipher)
	if err != nil || legacyPlain != "legacy-token" {
		t.Fatalf("DecryptSecret failed on legacy ciphertext: got %q err=%v", legacyPlain, err)
	}
}

func TestArgoCDClientEscapesAppNameAndAllowsPort8443(t *testing.T) {
	var seenRawPath string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenRawPath = r.URL.EscapedPath()
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"status":{}}`))
	}))
	defer srv.Close()

	client := &ArgoCDClient{
		endpoint:   srv.URL,
		authToken:  "tok",
		httpClient: srv.Client(),
	}
	if err := client.SyncApplication(context.Background(), "../other/app", "HEAD"); err != nil {
		t.Fatalf("SyncApplication failed: %v", err)
	}
	if !strings.Contains(seenRawPath, "..%2Fother%2Fapp/sync") {
		t.Fatalf("appName was not path-escaped, got path %q", seenRawPath)
	}

	t.Setenv("PANTHEON_ARGOCD_ALLOWED_PORTS", "30443,9443")
	ports := argoCDAllowedPorts()
	has8443, has30443 := false, false
	for _, p := range ports {
		if p == 8443 {
			has8443 = true
		}
		if p == 30443 {
			has30443 = true
		}
	}
	if !has8443 || !has30443 {
		t.Fatalf("expected 8443 and env-configured 30443 in allowed ports: %v", ports)
	}
}
