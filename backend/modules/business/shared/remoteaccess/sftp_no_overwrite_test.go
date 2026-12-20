package remoteaccess

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"
)

// racingRenameFS wraps the in-memory SFTP filesystem and can simulate another
// client/instance creating the destination after the provider's pre-check but
// before the rename RPC reaches the server.
type racingRenameFS struct {
	*memFS

	mu            sync.Mutex
	injectPath    string
	injectContent string
	injectRename  bool
	injectPosix   bool
	genericErr    error
	renameCalls   int
	posixCalls    int
}

func (f *racingRenameFS) injectTarget(path, content string) {
	f.memFS.mu.Lock()
	defer f.memFS.mu.Unlock()
	f.nodes[path] = &memNode{
		kind:    'f',
		data:    []byte(content),
		mode:    0o644,
		modTime: time.Now(),
	}
}

func (f *racingRenameFS) Rename(oldPath, newPath string) error {
	f.mu.Lock()
	f.renameCalls++
	inject := f.injectRename && f.injectPath == newPath
	if inject {
		f.injectRename = false
	}
	genericErr := f.genericErr
	f.mu.Unlock()
	if inject {
		f.injectTarget(newPath, f.injectContent)
		if genericErr != nil {
			return genericErr
		}
	}
	return f.memFS.Rename(oldPath, newPath)
}

func (f *racingRenameFS) PosixRename(oldPath, newPath string) error {
	f.mu.Lock()
	f.posixCalls++
	inject := f.injectPosix && f.injectPath == newPath
	if inject {
		f.injectPosix = false
	}
	f.mu.Unlock()
	if inject {
		f.injectTarget(newPath, f.injectContent)
	}
	return f.memFS.PosixRename(oldPath, newPath)
}

func newRacingFileProvider(t *testing.T, fs remoteFS, limits Limits, resolver CredentialResolver, sink EventSink) *FileProvider {
	t.Helper()
	p := NewFileProvider(resolver, sink, limits)
	p.openFS = func(_ context.Context, _ Target, _ Credential, _ Limits) (openedFileSystem, error) {
		return openedFileSystem{
			fs:    fs,
			root:  "/home/tester",
			close: func() {},
		}, nil
	}
	return p
}

func TestUploadNoOverwriteRejectsConcurrentDestinationCreation(t *testing.T) {
	fs := newMemFS()
	racing := &racingRenameFS{
		memFS:         fs,
		injectPath:    "/home/tester/race.txt",
		injectContent: "other-client",
		injectRename:  true,
	}
	provider := newRacingFileProvider(t, racing, DefaultLimits(), &fakeResolver{cred: validCredential()}, &recordingSink{})
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 7}

	if _, err := provider.Upload(context.Background(), target, "42", "/race.txt", strings.NewReader("ours"), 4, false); !errors.Is(err, ErrFileAlreadyExists) {
		t.Fatalf("concurrent no-overwrite upload = %v, want alreadyExists", err)
	}
	if content, ok := fs.readFile("/home/tester/race.txt"); !ok || content != "other-client" {
		t.Fatalf("destination overwritten by no-overwrite upload: content=%q ok=%v", content, ok)
	}
	if fs.hasUploadTemps() {
		t.Fatal("temporary upload file leaked after destination conflict")
	}
	if racing.renameCalls != 1 || racing.posixCalls != 0 {
		t.Fatalf("expected standard no-replace Rename only, got rename=%d posix=%d", racing.renameCalls, racing.posixCalls)
	}
}

func TestUploadNoOverwriteClassifiesSFTPFailureAsConflict(t *testing.T) {
	fs := newMemFS()
	racing := &racingRenameFS{
		memFS:         fs,
		injectPath:    "/home/tester/sftp-race.txt",
		injectContent: "other-client",
		injectRename:  true,
		genericErr:    errors.New("sftp: \"rename\": failure"),
	}
	provider := newRacingFileProvider(t, racing, DefaultLimits(), &fakeResolver{cred: validCredential()}, &recordingSink{})
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 7}

	if _, err := provider.Upload(context.Background(), target, "42", "/sftp-race.txt", strings.NewReader("ours"), 4, false); !errors.Is(err, ErrFileAlreadyExists) {
		t.Fatalf("generic SFTP rename failure with existing target = %v, want alreadyExists", err)
	}
	if content, ok := fs.readFile("/home/tester/sftp-race.txt"); !ok || content != "other-client" {
		t.Fatalf("destination overwritten after SFTP failure: content=%q ok=%v", content, ok)
	}
	if fs.hasUploadTemps() {
		t.Fatal("temporary upload file leaked after SFTP conflict")
	}
}

func TestUploadExplicitOverwriteUsesPosixRename(t *testing.T) {
	fs := newMemFS()
	racing := &racingRenameFS{
		memFS:         fs,
		injectPath:    "/home/tester/overwrite.txt",
		injectContent: "other-client",
		injectPosix:   true,
	}
	provider := newRacingFileProvider(t, racing, DefaultLimits(), &fakeResolver{cred: validCredential()}, &recordingSink{})
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 7}

	if _, err := provider.Upload(context.Background(), target, "42", "/overwrite.txt", strings.NewReader("ours"), 4, true); err != nil {
		t.Fatalf("explicit overwrite upload: %v", err)
	}
	if content, ok := fs.readFile("/home/tester/overwrite.txt"); !ok || content != "ours" {
		t.Fatalf("explicit overwrite content=%q ok=%v, want ours", content, ok)
	}
	if fs.hasUploadTemps() {
		t.Fatal("temporary upload file leaked after overwrite")
	}
	if racing.posixCalls != 1 || racing.renameCalls != 0 {
		t.Fatalf("expected overwrite to use PosixRename only, got rename=%d posix=%d", racing.renameCalls, racing.posixCalls)
	}
}

func TestRenameNoOverwriteRejectsConcurrentDestinationCreation(t *testing.T) {
	fs := newMemFS()
	racing := &racingRenameFS{
		memFS:         fs,
		injectPath:    "/home/tester/raced.txt",
		injectContent: "other-client",
		injectRename:  true,
	}
	provider := newRacingFileProvider(t, racing, DefaultLimits(), &fakeResolver{cred: validCredential()}, &recordingSink{})
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 7}

	if err := provider.Rename(context.Background(), target, "42", "/readme.txt", "/raced.txt"); !errors.Is(err, ErrFileAlreadyExists) {
		t.Fatalf("concurrent rename = %v, want alreadyExists", err)
	}
	if content, ok := fs.readFile("/home/tester/raced.txt"); !ok || content != "other-client" {
		t.Fatalf("rename destination overwritten: content=%q ok=%v", content, ok)
	}
	if content, ok := fs.readFile("/home/tester/readme.txt"); !ok || content != "hello" {
		t.Fatalf("rename source lost after conflict: content=%q ok=%v", content, ok)
	}
	if racing.renameCalls != 1 || racing.posixCalls != 0 {
		t.Fatalf("expected rename to use standard no-replace Rename only, got rename=%d posix=%d", racing.renameCalls, racing.posixCalls)
	}
}
