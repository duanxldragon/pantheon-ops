package remoteaccess

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"
)

func newTestFileProvider(t *testing.T, fs *memFS, limits Limits, resolver CredentialResolver, sink EventSink) (*FileProvider, *int) {
	t.Helper()
	p := NewFileProvider(resolver, sink, limits)
	opened := 0
	p.openFS = func(_ context.Context, _ Target, _ Credential, _ Limits) (openedFileSystem, error) {
		opened++
		return openedFileSystem{
			fs:   fs,
			root: "/home/tester",
			close: func() {
			},
		}, nil
	}
	return p, &opened
}

func TestFileProviderListDownloadUploadLifecycle(t *testing.T) {
	fs := newMemFS()
	resolver := &fakeResolver{cred: validCredential()}
	sink := &recordingSink{}
	provider, _ := newTestFileProvider(t, fs, DefaultLimits(), resolver, sink)
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 7}
	ctx := context.Background()

	assertFileProviderListing(t, provider, target, ctx)
	assertFileProviderDownload(t, provider, target, ctx, sink)
	assertFileProviderUpload(t, provider, fs, target, ctx, sink)
}

func assertFileProviderListing(t *testing.T, provider *FileProvider, target Target, ctx context.Context) {
	t.Helper()
	list, err := provider.List(ctx, target, "42", "/")
	if err != nil {
		t.Fatalf("list root: %v", err)
	}
	if list.Path != "/" || len(list.Entries) != 4 {
		t.Fatalf("unexpected root listing: %+v", list)
	}
	if list.Entries[0].Name != "sub" || list.Entries[0].Type != "directory" {
		t.Fatalf("directories must sort first: %+v", list.Entries)
	}
	if _, err := provider.List(ctx, target, "42", "/readme.txt"); !errors.Is(err, ErrFileNotDirectory) {
		t.Fatalf("list file = %v", err)
	}
	if _, err := provider.List(ctx, target, "42", "/missing"); !errors.Is(err, ErrFileNotFound) {
		t.Fatalf("list missing = %v", err)
	}
}

func assertFileProviderDownload(t *testing.T, provider *FileProvider, target Target, ctx context.Context, sink *recordingSink) {
	t.Helper()
	download, err := provider.Download(ctx, target, "42", "/readme.txt")
	if err != nil {
		t.Fatalf("download: %v", err)
	}
	if download.Info.Size != 5 || download.Info.Type != "file" {
		t.Fatalf("unexpected download info: %+v", download.Info)
	}
	data, err := io.ReadAll(download.Reader)
	if err != nil {
		t.Fatalf("read download: %v", err)
	}
	if string(data) != "hello" {
		t.Fatalf("download content = %q", data)
	}
	if err := download.Close(); err != nil {
		t.Fatalf("close download: %v", err)
	}
	downloadEvent := sink.waitFor(t, func(e Event) bool { return e.Kind == "files.download" && e.Result == ResultSuccess })
	if downloadEvent.Bytes != 5 || downloadEvent.Path != "/readme.txt" {
		t.Fatalf("unexpected download event: %+v", downloadEvent)
	}
	if _, err := provider.Download(ctx, target, "42", "/sub"); !errors.Is(err, ErrFileIsDirectory) {
		t.Fatalf("download directory = %v", err)
	}
}

func assertFileProviderUpload(t *testing.T, provider *FileProvider, fs *memFS, target Target, ctx context.Context, sink *recordingSink) {
	t.Helper()
	if _, err := provider.Upload(ctx, target, "42", "/new.txt", strings.NewReader("payload"), 7, false); err != nil {
		t.Fatalf("upload new file: %v", err)
	}
	content, ok := fs.readFile("/home/tester/new.txt")
	if !ok || content != "payload" {
		t.Fatalf("uploaded content = %q ok=%v", content, ok)
	}
	if fs.hasUploadTemps() {
		t.Fatal("temporary upload file leaked after commit")
	}
	uploadEvent := sink.waitFor(t, func(e Event) bool { return e.Kind == "files.upload" && e.Result == ResultSuccess })
	if uploadEvent.Bytes != 7 || uploadEvent.Path != "/new.txt" {
		t.Fatalf("unexpected upload event: %+v", uploadEvent)
	}
	if _, err := provider.Upload(ctx, target, "42", "/new.txt", strings.NewReader("replaced"), 8, true); err != nil {
		t.Fatalf("overwrite=true upload: %v", err)
	}
	if content, _ := fs.readFile("/home/tester/new.txt"); content != "replaced" {
		t.Fatalf("overwritten content = %q", content)
	}
}

func TestFileProviderUploadOverwriteConflictAndCleanup(t *testing.T) {
	fs := newMemFS()
	sink := &recordingSink{}
	limits := DefaultLimits()
	limits.MaxUploadBytes = 8
	provider, _ := newTestFileProvider(t, fs, limits, &fakeResolver{cred: validCredential()}, sink)
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 7}
	ctx := context.Background()

	if _, err := provider.Upload(ctx, target, "42", "/readme.txt", strings.NewReader("new"), 3, false); !errors.Is(err, ErrFileAlreadyExists) {
		t.Fatalf("conflicting upload = %v, want alreadyExists", err)
	}
	if content, _ := fs.readFile("/home/tester/readme.txt"); content != "hello" {
		t.Fatalf("conflicting upload modified existing file: %q", content)
	}
	if _, err := provider.Upload(ctx, target, "42", "/readme.txt", strings.NewReader("new"), 3, true); err != nil {
		t.Fatalf("overwrite upload: %v", err)
	}
	if content, _ := fs.readFile("/home/tester/readme.txt"); content != "new" {
		t.Fatalf("overwrite upload content = %q", content)
	}
	if _, err := provider.Upload(ctx, target, "42", "/big.bin", strings.NewReader("123456789"), 9, false); !errors.Is(err, ErrFileTooLarge) {
		t.Fatalf("oversized upload = %v, want tooLarge", err)
	}
	failReader := io.MultiReader(strings.NewReader("partial"), errorReader{err: io.ErrUnexpectedEOF})
	if _, err := provider.Upload(ctx, target, "42", "/partial.bin", failReader, -1, false); !errors.Is(err, ErrCancelled) {
		t.Fatalf("interrupted upload = %v, want cancelled", err)
	}
	if _, err := provider.Upload(ctx, target, "42", "/readfail.bin", errorReader{err: errors.New("body read failed")}, -1, false); !errors.Is(err, ErrFileOperationFailed) {
		t.Fatalf("body read failure = %v, want operationFailed", err)
	}
	maxBodyErr := io.MultiReader(strings.NewReader("partial"), errorReader{err: &http.MaxBytesError{Limit: 8}})
	if _, err := provider.Upload(ctx, target, "42", "/toolarge.bin", maxBodyErr, -1, false); !errors.Is(err, ErrFileTooLarge) {
		t.Fatalf("max bytes body error = %v, want tooLarge", err)
	}
	if fs.hasUploadTemps() {
		t.Fatal("temporary upload file leaked after failure")
	}
	if _, ok := fs.readFile("/home/tester/big.bin"); ok {
		t.Fatal("oversized upload committed a file")
	}
	if _, ok := fs.readFile("/home/tester/partial.bin"); ok {
		t.Fatal("interrupted upload committed a file")
	}
	failed := sink.waitFor(t, func(e Event) bool {
		return e.Kind == "files.upload" && e.Path == "/big.bin" && e.ErrorKey == KeyFileTooLarge
	})
	if failed.Result != ResultFailed {
		t.Fatalf("unexpected limit event: %+v", failed)
	}
	if _, err := provider.Upload(ctx, target, "42", "/sub", strings.NewReader("x"), 1, false); !errors.Is(err, ErrFileIsDirectory) {
		t.Fatalf("upload onto directory = %v", err)
	}
	if _, err := provider.Upload(ctx, target, "42", "/", strings.NewReader("x"), 1, false); !errors.Is(err, ErrFileInvalidPath) {
		t.Fatalf("upload to root = %v", err)
	}
}

type errorReader struct {
	err error
}

func (e errorReader) Read([]byte) (int, error) { return 0, e.err }

func TestFileProviderPathTraversalAndSymlinkEscape(t *testing.T) {
	fs := newMemFS()
	provider, _ := newTestFileProvider(t, fs, DefaultLimits(), &fakeResolver{cred: validCredential()}, &recordingSink{})
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 7}
	ctx := context.Background()

	assertFileProviderRejectsInvalidPaths(t, provider, target, ctx)
	assertFileProviderRejectsEscapePaths(t, provider, target, ctx, fs)
	assertFileProviderInsideSymlink(t, provider, target, ctx)
}

func assertFileProviderRejectsInvalidPaths(t *testing.T, provider *FileProvider, target Target, ctx context.Context) {
	t.Helper()
	for _, bad := range []string{"../etc/passwd", "/../etc/passwd", "/a/../b", "/%2e%2e/etc", "/..%2fetc", "/%252e%252e%252f", "/a\\b", "/a\x00b"} {
		if _, err := provider.List(ctx, target, "42", bad); !errors.Is(err, ErrFileInvalidPath) {
			t.Fatalf("List(%q) = %v, want invalidPath", bad, err)
		}
		if _, err := provider.Download(ctx, target, "42", bad); !errors.Is(err, ErrFileInvalidPath) {
			t.Fatalf("Download(%q) = %v, want invalidPath", bad, err)
		}
		if _, err := provider.Upload(ctx, target, "42", bad, strings.NewReader("x"), 1, false); !errors.Is(err, ErrFileInvalidPath) {
			t.Fatalf("Upload(%q) = %v, want invalidPath", bad, err)
		}
		if err := provider.Delete(ctx, target, "42", bad); !errors.Is(err, ErrFileInvalidPath) {
			t.Fatalf("Delete(%q) = %v, want invalidPath", bad, err)
		}
	}
}

func assertFileProviderRejectsEscapePaths(t *testing.T, provider *FileProvider, target Target, ctx context.Context, fs *memFS) {
	t.Helper()
	if _, err := provider.List(ctx, target, "42", "/escape"); !errors.Is(err, ErrFilePathEscape) {
		t.Fatalf("list symlink escape = %v", err)
	}
	if _, err := provider.Download(ctx, target, "42", "/escape/passwd"); !errors.Is(err, ErrFilePathEscape) {
		t.Fatalf("download symlink escape = %v", err)
	}
	if _, err := provider.Upload(ctx, target, "42", "/escape/evil", strings.NewReader("x"), 1, false); !errors.Is(err, ErrFilePathEscape) {
		t.Fatalf("upload through symlink escape = %v", err)
	}
	if err := provider.Mkdir(ctx, target, "42", "/escape/newdir"); !errors.Is(err, ErrFilePathEscape) {
		t.Fatalf("mkdir through symlink escape = %v", err)
	}
	if err := provider.Delete(ctx, target, "42", "/escape"); !errors.Is(err, ErrFileSymlinkForbidden) {
		t.Fatalf("delete symlink escape = %v", err)
	}
	if _, ok := fs.readFile("/etc/evil"); ok {
		t.Fatal("symlink escape created a file outside root")
	}
}

func assertFileProviderInsideSymlink(t *testing.T, provider *FileProvider, target Target, ctx context.Context) {
	t.Helper()
	download, err := provider.Download(ctx, target, "42", "/link-inside")
	if err != nil {
		t.Fatalf("download inside-root symlink: %v", err)
	}
	data, _ := io.ReadAll(download.Reader)
	_ = download.Close()
	if string(data) != "hello" {
		t.Fatalf("inside-root symlink content = %q", data)
	}
	if err := provider.Delete(ctx, target, "42", "/link-inside"); !errors.Is(err, ErrFileSymlinkForbidden) {
		t.Fatalf("delete symlink = %v", err)
	}
}

func TestFileProviderMkdirRenameDeleteRules(t *testing.T) {
	fs := newMemFS()
	provider, _ := newTestFileProvider(t, fs, DefaultLimits(), &fakeResolver{cred: validCredential()}, &recordingSink{})
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 7}
	ctx := context.Background()

	if err := provider.Mkdir(ctx, target, "42", "/newdir"); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	if err := provider.Mkdir(ctx, target, "42", "/newdir"); !errors.Is(err, ErrFileAlreadyExists) {
		t.Fatalf("duplicate mkdir = %v", err)
	}
	if err := provider.Mkdir(ctx, target, "42", "/missing/child"); !errors.Is(err, ErrFileNotFound) {
		t.Fatalf("mkdir missing parent = %v", err)
	}
	if err := provider.Rename(ctx, target, "42", "/readme.txt", "/renamed.txt"); err != nil {
		t.Fatalf("rename: %v", err)
	}
	if _, ok := fs.readFile("/home/tester/readme.txt"); ok {
		t.Fatal("rename left source in place")
	}
	if content, _ := fs.readFile("/home/tester/renamed.txt"); content != "hello" {
		t.Fatalf("renamed content = %q", content)
	}
	if err := provider.Rename(ctx, target, "42", "/renamed.txt", "/sub/a.txt"); !errors.Is(err, ErrFileAlreadyExists) {
		t.Fatalf("rename onto existing = %v", err)
	}
	if err := provider.Rename(ctx, target, "42", "/missing", "/x"); !errors.Is(err, ErrFileNotFound) {
		t.Fatalf("rename missing = %v", err)
	}
	if err := provider.Rename(ctx, target, "42", "/", "/x"); !errors.Is(err, ErrFileInvalidPath) {
		t.Fatalf("rename root = %v", err)
	}
	if err := provider.Delete(ctx, target, "42", "/sub"); !errors.Is(err, ErrFileDirectoryNotEmpty) {
		t.Fatalf("delete non-empty dir = %v", err)
	}
	if err := provider.Delete(ctx, target, "42", "/sub/a.txt"); err != nil {
		t.Fatalf("delete file: %v", err)
	}
	if err := provider.Delete(ctx, target, "42", "/sub"); err != nil {
		t.Fatalf("delete empty dir: %v", err)
	}
	if err := provider.Delete(ctx, target, "42", "/sub"); !errors.Is(err, ErrFileNotFound) {
		t.Fatalf("delete missing = %v", err)
	}
	if err := provider.Delete(ctx, target, "42", "/"); !errors.Is(err, ErrFileInvalidPath) {
		t.Fatalf("delete root = %v", err)
	}
}

func TestFileProviderLimitsCancellationAndCredentialErrors(t *testing.T) {
	fs := newMemFS()
	resolver := &fakeResolver{cred: validCredential()}
	sink := &recordingSink{}
	limits := DefaultLimits()
	limits.MaxDownloadBytes = 4
	limits.MaxFileOpsGlobal = 1
	limits.MaxFileOpsPerUser = 1
	provider, _ := newTestFileProvider(t, fs, limits, resolver, sink)
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 7}
	ctx := context.Background()

	if _, err := provider.Download(ctx, target, "42", "/readme.txt"); !errors.Is(err, ErrFileTooLarge) {
		t.Fatalf("oversized download = %v, want tooLarge", err)
	}
	limits.MaxDownloadBytes = 1024
	provider, opened := newTestFileProvider(t, fs, limits, resolver, sink)
	download, err := provider.Download(ctx, target, "42", "/readme.txt")
	if err != nil {
		t.Fatalf("open download for concurrency test: %v", err)
	}
	if _, err := provider.List(ctx, target, "42", "/"); !errors.Is(err, ErrFileBusy) {
		t.Fatalf("concurrent file op = %v, want busy", err)
	}
	if err := download.Close(); err != nil {
		t.Fatalf("close download: %v", err)
	}
	canceled := sink.waitFor(t, func(e Event) bool {
		return e.Kind == "files.download" && e.Result == ResultCancelled
	})
	if canceled.ErrorKey != KeyCancelled {
		t.Fatalf("unexpected cancelled event: %+v", canceled)
	}
	if _, err := provider.List(ctx, target, "42", "/"); err != nil {
		t.Fatalf("slot not released after close: %v", err)
	}

	resolver.err = ErrCredentialNotFound
	beforeOpen := *opened
	if _, err := provider.List(ctx, target, "42", "/"); !errors.Is(err, ErrCredentialNotFound) {
		t.Fatalf("credential failure = %v", err)
	}
	if *opened != beforeOpen {
		t.Fatal("credential failure must not open a remote filesystem")
	}
	if _, err := provider.List(ctx, Target{TenantID: 1, HostID: 2}, "42", "/"); !errors.Is(err, ErrCredentialRequired) {
		t.Fatalf("missing credential reference = %v", err)
	}
	events := fmt.Sprintf("%+v", sink.snapshot())
	if strings.Contains(events, "correct-horse") || strings.Contains(events, "hello") {
		t.Fatalf("event metadata leaked secret or file content: %s", events)
	}
}

func TestFileProviderContextCancellation(t *testing.T) {
	fs := newMemFS()
	provider, _ := newTestFileProvider(t, fs, DefaultLimits(), &fakeResolver{cred: validCredential()}, &recordingSink{})
	sink := &recordingSink{}
	provider.events = sink
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 7}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := provider.Mkdir(ctx, target, "42", "/never"); !errors.Is(err, ErrCancelled) && !errors.Is(err, ErrTimeout) {
		t.Fatalf("cancelled mkdir = %v", err)
	}
	event := sink.waitFor(t, func(e Event) bool { return e.Kind == "files.mkdir" })
	if event.Result != ResultCancelled && event.Result != ResultTimeout {
		t.Fatalf("unexpected cancelled event: %+v", event)
	}
	// Cancellation while streaming upload cleans up the temporary file.
	slow := &blockingReader{ctx: ctx}
	if _, err := provider.Upload(context.Background(), target, "42", "/blocked.bin", slow, -1, false); !errors.Is(err, ErrCancelled) {
		t.Fatalf("interrupted upload = %v, want cancelled", err)
	}
	if fs.hasUploadTemps() {
		t.Fatal("temporary upload file leaked after interrupted body read")
	}
}

type blockingReader struct {
	ctx context.Context
}

func (b *blockingReader) Read(p []byte) (int, error) {
	return 0, b.ctx.Err()
}

func TestDownloadStreamEnforcesCumulativeLimit(t *testing.T) {
	var finishedErr error
	var finishedBytes int64
	finished := false
	stream := &downloadStream{
		reader:   strings.NewReader("abcdefgh"),
		maxBytes: 4,
		finish: func(err error, bytes int64) {
			finished = true
			finishedErr = err
			finishedBytes = bytes
		},
	}
	buf := make([]byte, 8)
	n, err := stream.Read(buf)
	if !errors.Is(err, ErrFileTooLarge) {
		t.Fatalf("cumulative read error = %v, want tooLarge", err)
	}
	if n != 4 || string(buf[:n]) != "abcd" {
		t.Fatalf("limited read delivered n=%d data=%q, want 4 bytes", n, buf[:n])
	}
	if !finished || !errors.Is(finishedErr, ErrFileTooLarge) || finishedBytes != 4 {
		t.Fatalf("unexpected finish state: finished=%v err=%v bytes=%d", finished, finishedErr, finishedBytes)
	}
}

type contextCheckingSink struct {
	mu        sync.Mutex
	got       []Event
	ctxErrs   []error
	hasTenant []bool
}

func (s *contextCheckingSink) Record(ctx context.Context, event Event) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.got = append(s.got, event)
	s.ctxErrs = append(s.ctxErrs, ctx.Err())
	_, ok := ctx.Value(tenantProbeKey{}).(string)
	s.hasTenant = append(s.hasTenant, ok)
}

type tenantProbeKey struct{}

func TestRecordEventSurvivesCanceledContext(t *testing.T) {
	ctx, cancel := context.WithCancel(context.WithValue(context.Background(), tenantProbeKey{}, "tenant-7"))
	cancel()
	sink := &contextCheckingSink{}
	recordEvent(ctx, sink, Event{TenantID: 7, HostID: 9, Actor: "42", Kind: "files.upload", Result: ResultCancelled, ErrorKey: KeyCancelled})
	if len(sink.got) != 1 || len(sink.ctxErrs) != 1 {
		t.Fatalf("expected one recorded event, got %d", len(sink.got))
	}
	if sink.ctxErrs[0] != nil {
		t.Fatalf("event sink received canceled context: %v", sink.ctxErrs[0])
	}
	if !sink.hasTenant[0] {
		t.Fatal("event context lost request values while detaching cancellation")
	}
}

func TestFileProviderRecordsEventAfterCanceledRequest(t *testing.T) {
	fs := newMemFS()
	sink := &contextCheckingSink{}
	provider, _ := newTestFileProvider(t, fs, DefaultLimits(), &fakeResolver{cred: validCredential()}, sink)
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 7}
	ctx, cancel := context.WithCancel(context.WithValue(context.Background(), tenantProbeKey{}, "tenant-1"))
	cancel()
	if err := provider.Mkdir(ctx, target, "42", "/never"); !errors.Is(err, ErrCancelled) && !errors.Is(err, ErrTimeout) {
		t.Fatalf("canceled mkdir = %v", err)
	}
	sink.mu.Lock()
	defer sink.mu.Unlock()
	if len(sink.got) == 0 {
		t.Fatal("canceled file operation dropped its terminal event")
	}
	found := false
	for i, event := range sink.got {
		if event.Kind == "files.mkdir" {
			found = true
			if sink.ctxErrs[i] != nil {
				t.Fatalf("file event sink got canceled context: %v", sink.ctxErrs[i])
			}
			if !sink.hasTenant[i] {
				t.Fatal("file event context lost request values")
			}
		}
	}
	if !found {
		t.Fatalf("missing files.mkdir event in %+v", sink.got)
	}
}
