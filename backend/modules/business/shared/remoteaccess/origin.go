package remoteaccess

import (
	"net/http"
	"net/url"
	"os"
	"slices"
	"strings"
)

const allowedOriginsEnv = "PANTHEON_ALLOWED_ORIGINS"

// OriginAllowed validates a WebSocket handshake Origin the same way other
// Ops streaming endpoints do: an allowlist from PANTHEON_ALLOWED_ORIGINS when
// configured, otherwise same-host origin; absent Origin is allowed because
// non-browser clients cannot be driven by a foreign page.
func OriginAllowed(r *http.Request) bool {
	if r == nil {
		return false
	}
	origin := strings.TrimSpace(r.Header.Get("Origin"))
	if origin == "" {
		return true
	}
	normalized := strings.TrimSuffix(strings.ToLower(origin), "/")
	if allowed := parseAllowedOrigins(os.Getenv(allowedOriginsEnv)); len(allowed) > 0 {
		return slices.Contains(allowed, normalized)
	}
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Host == "" {
		return false
	}
	return strings.EqualFold(parsed.Host, r.Host)
}

func parseAllowedOrigins(raw string) []string {
	var allowed []string
	for entry := range strings.SplitSeq(raw, ",") {
		entry = strings.TrimSuffix(strings.ToLower(strings.TrimSpace(entry)), "/")
		if entry != "" {
			allowed = append(allowed, entry)
		}
	}
	return allowed
}
