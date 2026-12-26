package remoteaccess

import (
	"path"
	"strings"
)

// NormalizeVirtualPath validates and normalizes a client-supplied virtual path.
// Virtual paths are absolute from the allowed remote root, must not contain
// traversal segments (literal or percent-encoded), backslashes or control
// characters, and are returned in canonical form. "/" denotes the root itself.
func NormalizeVirtualPath(raw string, maxBytes int) (string, error) {
	if maxBytes <= 0 {
		maxBytes = defaultMaxPathBytes
	}
	if raw == "" || len(raw) > maxBytes {
		return "", ErrFileInvalidPath
	}
	if raw[0] != '/' || strings.ContainsRune(raw, 0) || strings.Contains(raw, "\\") || hasInvalidPathByte(raw) {
		return "", ErrFileInvalidPath
	}
	if raw == "/" {
		return "/", nil
	}
	segments := strings.Split(raw[1:], "/")
	if strings.HasSuffix(raw, "/") || hasInvalidPathSegment(segments) {
		return "", ErrFileInvalidPath
	}
	return "/" + strings.Join(segments, "/"), nil
}

func hasInvalidPathByte(raw string) bool {
	for i := 0; i < len(raw); i++ {
		b := raw[i]
		if b < 0x20 || b == 0x7f {
			return true
		}
		if b == '%' && i+2 < len(raw) && isHexDigit(raw[i+1]) && isHexDigit(raw[i+2]) {
			return true
		}
	}
	return false
}

func hasInvalidPathSegment(segments []string) bool {
	for _, segment := range segments {
		if segment == "" || segment == "." || segment == ".." {
			return true
		}
	}
	return false
}

func isHexDigit(b byte) bool {
	return (b >= '0' && b <= '9') || (b >= 'a' && b <= 'f') || (b >= 'A' && b <= 'F')
}

// VirtualParent returns the canonical parent virtual path and final name of a
// normalized non-root virtual path.
func VirtualParent(canonical string) (parent, name string, ok bool) {
	if canonical == "" || canonical == "/" || canonical[0] != '/' {
		return "", "", false
	}
	idx := strings.LastIndex(canonical, "/")
	if idx < 0 {
		return "", "", false
	}
	parent = canonical[:idx]
	if parent == "" {
		parent = "/"
	}
	name = canonical[idx+1:]
	if name == "" || name == "." || name == ".." {
		return "", "", false
	}
	return parent, name, true
}

// WithinRoot reports whether canonical is equal to root or a descendant of
// root, using a path-segment boundary so "/home/a" never matches "/home/ab".
func WithinRoot(root, canonical string) bool {
	root = cleanAbsolute(root)
	canonical = cleanAbsolute(canonical)
	if root == "" || canonical == "" {
		return false
	}
	if canonical == root {
		return true
	}
	if root == "/" {
		return strings.HasPrefix(canonical, "/")
	}
	return strings.HasPrefix(canonical, root+"/")
}

func cleanAbsolute(p string) string {
	p = strings.TrimSpace(p)
	if p == "" || !strings.HasPrefix(p, "/") {
		return ""
	}
	cleaned := path.Clean(p)
	if cleaned == "." {
		return "/"
	}
	return cleaned
}

func truncateEventText(value string, maxBytes int) string {
	if maxBytes <= 0 || len(value) <= maxBytes {
		return value
	}
	cut := value[:maxBytes]
	for len(cut) > 0 && cut[len(cut)-1]&0xc0 == 0x80 {
		cut = cut[:len(cut)-1]
	}
	return cut
}
