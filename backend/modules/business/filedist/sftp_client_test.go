package filedist

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"
)

// TestUploadContextRemoteDirUsesPathPinsDocuments the Windows path fix in
// sftp_client.go's UploadContext: the MkdirAll argument for a remote (POSIX)
// path must be derived with path.Dir. On a Windows controller,
// filepath.Dir("/data/pkg.tgz") yields `\data`, while pkg/sftp MkdirAll only
// splits on "/" — so it would create one literal backslash-named directory and
// the dispatch would fail masked as transferFailed. Local downloads (line
// localDir := filepath.Dir(localPath)) must stay on the host separator.
// There is no in-process SFTP server in this package, so the test pins the
// call sites rather than hitting a real endpoint; a revert of either line
// fails this test regardless of the host OS.
func TestUploadContextRemoteDirUsesPathPins(t *testing.T) {
	src, err := os.ReadFile("sftp_client.go")
	if err != nil {
		t.Fatal(err)
	}
	body := string(src)
	const remote = "remoteDir := path.Dir(remotePath)"
	const local = "localDir := filepath.Dir(localPath)"
	if !strings.Contains(body, remote) {
		t.Fatalf("sftp_client.go lost %q; switching it to filepath.Dir would recreate the Windows garbage-directory bug", remote)
	}
	if strings.Contains(body, "localDir := path.Dir") {
		t.Fatalf("sftp_client.go must keep %q for the local download directory (host separator), not path.Dir", local)
	}
}

func TestTransferFailureKeyNeverLeaksRawDiagnostics(t *testing.T) {
	cases := []struct {
		name string
		err  error
		want string
	}{
		{"nil", nil, "business.filedist.task.transferFailed"},
		{"cancel", fmt.Errorf("ssh_dial_failed: %w", context.Canceled), executionInterruptedKey},
		{"mismatch", errors.New("filedist.host_key_mismatch"), "business.filedist.task.hostKeyMismatch"},
		{"missing", errors.New("filedist.host_fingerprint_required"), "business.filedist.task.hostFingerprintRequired"},
		{"private-key", fmt.Errorf("parse_private_key_failed: %w", errors.New("ssh: no key found")), "business.filedist.task.privateKeyInvalid"},
		{"dial", fmt.Errorf("ssh_dial_failed: %w", errors.New("dial tcp 10.0.0.9:22: connection refused")), "business.filedist.task.sshDialFailed"},
		{"remote-size", errors.New("verify_remote_size_mismatch: local 10 remote 4"), "business.filedist.task.verifyFailed"},
		{"unknown", errors.New("unexpected backend diagnostic"), "business.filedist.task.transferFailed"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			key := transferFailureKey(tc.err)
			if key != tc.want {
				t.Fatalf("transferFailureKey(%v) = %q, want %q", tc.err, key, tc.want)
			}
			if strings.ContainsAny(key, ":/ ") || strings.Contains(key, "10.0.0.9") {
				t.Fatalf("key %q leaks raw diagnostics or is not an i18n key", key)
			}
		})
	}
}
