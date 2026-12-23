package host

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestWinRMEndpointSelectsPortAndScheme(t *testing.T) {
	for name, tc := range map[string]struct {
		sshPort int
		want    int
		https   bool
	}{
		"unset":         {0, 5985, false},
		"default-ssh":   {22, 5985, false},
		"explicit-http": {5985, 5985, false},
		"https":         {5986, 5986, true},
		"custom-port":   {12345, 12345, false},
	} {
		port, https := winrmEndpoint(&Host{SSHPort: tc.sshPort})
		if port != tc.want || https != tc.https {
			t.Fatalf("%s: endpoint = (%d,%v), want (%d,%v)", name, port, https, tc.want, tc.https)
		}
	}
}

type winrmFakeRunner struct {
	stdout  string
	stderr  string
	code    int
	err     error
	command string
}

func (f *winrmFakeRunner) RunPSWithContext(_ context.Context, command string) (string, string, int, error) {
	f.command = command
	return f.stdout, f.stderr, f.code, f.err
}

func TestCollectWindowsSystemInfoParsesInventory(t *testing.T) {
	runner := &winrmFakeRunner{stdout: "os=windows\nos_version=Microsoft Windows Server 2022 10.0.20348\ncpu_cores=4\nmemory_gb=16.0\ndisk_gb=100\n"}
	info, err := collectWindowsSystemInfo(context.Background(), runner)
	if err != nil {
		t.Fatalf("collect windows info: %v", err)
	}
	if info.OS != "windows" || info.OSVersion != "Microsoft Windows Server 2022 10.0.20348" ||
		info.CPUCores != 4 || info.MemoryGB != 16 || info.DiskGB != 100 {
		t.Fatalf("unexpected info: %+v", info)
	}
	if !strings.Contains(runner.command, "Win32_OperatingSystem") {
		t.Fatalf("expected the read-only inventory command, got %q", runner.command)
	}
}

func TestCollectWindowsSystemInfoRejectsIncompleteOrCanceled(t *testing.T) {
	canceled, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := collectWindowsSystemInfo(canceled, &winrmFakeRunner{stdout: "os=windows\n"}); err == nil {
		t.Fatal("canceled context must fail before running the command")
	}
	for name, out := range map[string]string{
		"empty":             "",
		"missing-version":   "os=windows\ncpu_cores=4\nmemory_gb=16\ndisk_gb=100\n",
		"missing-resources": "os=windows\nos_version=Windows 11 10.0\ncpu_cores=0\nmemory_gb=0\ndisk_gb=0\n",
	} {
		if _, err := collectWindowsSystemInfo(context.Background(), &winrmFakeRunner{stdout: out}); err == nil {
			t.Fatalf("%s: expected parse error", name)
		}
	}
}

func TestResolveWinRMCredentialRejectsKeyAuthAndEmptyPassword(t *testing.T) {
	svc := &HostService{}
	// Private key auth is not supported by WinRM; it must fail closed.
	if _, _, err := svc.resolveWinRMCredential(CollectRequest{SSHUser: "admin", AuthMode: "private_key", SSHPrivateKey: "key"}, &Host{}, nil); err == nil || err.Error() != "business.cmdb.collect.winrmAuthUnsupported" {
		t.Fatalf("private key error = %v", err)
	}
	if _, _, err := svc.resolveWinRMCredential(CollectRequest{SSHUser: "admin"}, &Host{}, nil); err == nil || err.Error() != "common.param_invalid" {
		t.Fatalf("missing password error = %v", err)
	}
	user, password, err := svc.resolveWinRMCredential(CollectRequest{SSHUser: " admin ", AuthMode: "password", SSHPassword: "secret"}, &Host{}, nil)
	if err != nil || user != "admin" || password != "secret" {
		t.Fatalf("unexpected credential: %q %q %v", user, password, err)
	}
	if _, _, err := svc.resolveWinRMCredential(CollectRequest{CredentialID: 9}, &Host{}, nil); err == nil || err.Error() != "business.cmdb.collect.credentialResolverNotConfigured" {
		t.Fatalf("credential resolver missing error = %v", err)
	}
}

func TestNewWinRMClientBuildsBoundedEndpoint(t *testing.T) {
	client, err := newWinRMClient(&Host{IP: "127.0.0.1", SSHPort: 5985}, "admin", "secret", 5*time.Second)
	if err != nil || client == nil {
		t.Fatalf("build winrm client: %v", err)
	}
	// HTTPS endpoints must keep certificate verification on.
	httpsEndpoint := newWinRMEndpoint(&Host{IP: "127.0.0.1", SSHPort: 5986}, 5*time.Second)
	if !httpsEndpoint.HTTPS || httpsEndpoint.Insecure {
		t.Fatalf("https endpoint must verify certificate: %+v", httpsEndpoint)
	}
	plainEndpoint := newWinRMEndpoint(&Host{IP: "127.0.0.1"}, 0)
	if plainEndpoint.HTTPS || plainEndpoint.Port != 5985 || plainEndpoint.Timeout <= 0 {
		t.Fatalf("unexpected default endpoint: %+v", plainEndpoint)
	}
}
