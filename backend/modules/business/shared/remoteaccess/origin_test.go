package remoteaccess

import (
	"net/http/httptest"
	"testing"
)

func TestOriginAllowed(t *testing.T) {
	t.Setenv(allowedOriginsEnv, "")
	same := httptest.NewRequest("GET", "http://127.0.0.1:5173/api/ws", nil)
	same.Host = "127.0.0.1:5173"
	same.Header.Set("Origin", "http://127.0.0.1:5173")
	if !OriginAllowed(same) {
		t.Fatal("same-host origin should be allowed")
	}
	foreign := httptest.NewRequest("GET", "http://127.0.0.1:5173/api/ws", nil)
	foreign.Host = "127.0.0.1:5173"
	foreign.Header.Set("Origin", "http://evil.example")
	if OriginAllowed(foreign) {
		t.Fatal("foreign origin should be rejected")
	}
	absent := httptest.NewRequest("GET", "http://127.0.0.1:5173/api/ws", nil)
	if !OriginAllowed(absent) {
		t.Fatal("absent origin (non-browser) should be allowed")
	}
	if OriginAllowed(nil) {
		t.Fatal("nil request must be rejected")
	}

	t.Setenv(allowedOriginsEnv, "https://console.example/ , https://ops.example")
	allowed := httptest.NewRequest("GET", "http://127.0.0.1:5173/api/ws", nil)
	allowed.Header.Set("Origin", "https://console.example")
	if !OriginAllowed(allowed) {
		t.Fatal("allowlisted origin should be allowed")
	}
	denied := httptest.NewRequest("GET", "http://127.0.0.1:5173/api/ws", nil)
	denied.Header.Set("Origin", "https://ops.example.evil")
	if OriginAllowed(denied) {
		t.Fatal("non-allowlisted origin should be rejected")
	}
}
