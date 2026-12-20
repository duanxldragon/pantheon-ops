package remoteaccess

import (
	"errors"
	"strings"
	"testing"
)

func TestNormalizeVirtualPath(t *testing.T) {
	valid := map[string]string{
		"/":                  "/",
		"/a":                 "/a",
		"/a/b.txt":           "/a/b.txt",
		"/dir with space":    "/dir with space",
		"/中文/文件.txt":         "/中文/文件.txt",
		"/special!@#()[]{}'": "/special!@#()[]{}'",
		"/100% done":         "/100% done",
	}
	for input, want := range valid {
		got, err := NormalizeVirtualPath(input, 0)
		if err != nil {
			t.Fatalf("NormalizeVirtualPath(%q) failed: %v", input, err)
		}
		if got != want {
			t.Fatalf("NormalizeVirtualPath(%q) = %q, want %q", input, got, want)
		}
	}
	invalid := []string{
		"", "relative", "/", "/a/", "/a//b", "/./a", "/../a", "/a/../b",
		"/a%2e%2e/b", "/%2e%2e/etc", "/..%2fetc", "/%252e%252e%252f", "/a\\b",
		"/a\x00b", "/a\nb", "/a\x7fb", strings.Repeat("/a", 2000),
	}
	for _, input := range invalid {
		if input == "/" {
			continue
		}
		if _, err := NormalizeVirtualPath(input, 0); !errors.Is(err, ErrFileInvalidPath) {
			t.Fatalf("NormalizeVirtualPath(%q) = %v, want invalid path", input, err)
		}
	}
	if _, err := NormalizeVirtualPath(strings.Repeat("a", 40), 16); !errors.Is(err, ErrFileInvalidPath) {
		t.Fatalf("expected overlong path rejection, got %v", err)
	}
}

func TestWithinRootAndVirtualParent(t *testing.T) {
	cases := []struct {
		root, target string
		want         bool
	}{
		{"/home/a", "/home/a", true},
		{"/home/a", "/home/a/file", true},
		{"/home/a", "/home/ab/file", false},
		{"/home/a", "/etc/passwd", false},
		{"/", "/etc/passwd", true},
		{"/home/a", "/home/a/../etc", false},
	}
	for _, tc := range cases {
		if got := WithinRoot(tc.root, tc.target); got != tc.want {
			t.Fatalf("WithinRoot(%q, %q) = %v, want %v", tc.root, tc.target, got, tc.want)
		}
	}
	parent, name, ok := VirtualParent("/a/b/c.txt")
	if !ok || parent != "/a/b" || name != "c.txt" {
		t.Fatalf("VirtualParent = %q %q %v", parent, name, ok)
	}
	if _, _, ok := VirtualParent("/"); ok {
		t.Fatal("root must not have a parent")
	}
}
