package deploy

import (
	"context"
	"errors"
	"testing"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
)

type stubAutoPinCMDB struct {
	cmdb.DeployCMDBCapability
	page           bizcap.HostPage
	getErr         error
	gotGetTenant   *tenant.Context
	gotRecTenant   *tenant.Context
	recordedHostID uint64
	recordedFP     string
}

func (s *stubAutoPinCMDB) GetByIDs(ctx context.Context, _ bizcap.HostIDsQuery) (bizcap.HostPage, error) {
	s.gotGetTenant = tenantcontext.From(ctx)
	if s.getErr != nil {
		return bizcap.HostPage{}, s.getErr
	}
	return s.page, nil
}

func (s *stubAutoPinCMDB) RecordSSHHostFingerprint(ctx context.Context, hostID uint64, fingerprint string) error {
	s.gotRecTenant = tenantcontext.From(ctx)
	s.recordedHostID = hostID
	s.recordedFP = fingerprint
	return nil
}

func TestNormalizeDeploySSHHostFingerprint(t *testing.T) {
	t.Run("fail closed when empty and autoPin is false", testNormalizeFingerprintEmptyFailClosed)
	t.Run("rejects forged AUTO_PIN sentinel without autoPin flag", testNormalizeFingerprintRejectsForgedAutoPin)
	t.Run("rejects forged PINNED_PER_HOST sentinel at external request ingress", testRejectExternalPinnedPerHostSentinel)
	t.Run("second-pass normalizeDeploySSHHostFingerprint accepts PINNED_PER_HOST when all hosts remain pinned and fails closed otherwise", testNormalizeFingerprintSecondPassPinnedPerHost)
	t.Run("inherits pinned fingerprint from single CMDB host automatically", testNormalizeFingerprintInheritsSingleHost)
	t.Run("uses PINNED_PER_HOST for multi-host distinct pinned keys without enabling TOFU", testNormalizeFingerprintMultiHostDistinct)
	t.Run("allows controlled auto-pin on first connect when requested", testNormalizeFingerprintControlledAutoPin)
}

func testNormalizeFingerprintEmptyFailClosed(t *testing.T) {
	_, err := normalizeDeploySSHHostFingerprint(StartTaskRequest{}, []cmdbHostSnapshot{{ID: 1, IP: "10.0.0.1"}})
	if err == nil || err.Error() != errDeployTaskSSHHostKeyRequired {
		t.Fatalf("expected %s, got %v", errDeployTaskSSHHostKeyRequired, err)
	}
}

func testNormalizeFingerprintRejectsForgedAutoPin(t *testing.T) {
	_, err := normalizeDeploySSHHostFingerprint(StartTaskRequest{HostFingerprint: deployAutoPinHostKeySentinel}, []cmdbHostSnapshot{{ID: 1, IP: "10.0.0.1"}})
	if err == nil || err.Error() != errDeployTaskSSHHostKeyRequired {
		t.Fatalf("expected %s, got %v", errDeployTaskSSHHostKeyRequired, err)
	}
}

func testRejectExternalPinnedPerHostSentinel(t *testing.T) {
	if err := rejectExternalDeployHostKeySentinels(StartTaskRequest{HostFingerprint: deployPinnedPerHostSentinel, AutoPinHostKey: true}); err == nil || err.Error() != errDeployTaskSSHHostKeyRequired {
		t.Fatalf("expected %s, got %v", errDeployTaskSSHHostKeyRequired, err)
	}
}

func testNormalizeFingerprintSecondPassPinnedPerHost(t *testing.T) {
	pinnedHosts := []cmdbHostSnapshot{
		{ID: 1, IP: "10.0.0.1", SSHHostFingerprint: "SHA256:host-1"},
		{ID: 2, IP: "10.0.0.2", SSHHostFingerprint: "SHA256:host-2"},
	}
	first, err := normalizeDeploySSHHostFingerprint(StartTaskRequest{}, pinnedHosts)
	if err != nil || first.HostFingerprint != deployPinnedPerHostSentinel || first.AutoPinHostKey {
		t.Fatalf("unexpected first pass: req=%+v err=%v", first, err)
	}
	second, err := normalizeDeploySSHHostFingerprint(first, pinnedHosts)
	if err != nil || second.HostFingerprint != deployPinnedPerHostSentinel || second.AutoPinHostKey {
		t.Fatalf("expected second pass (validatePreview) to succeed without enabling TOFU: req=%+v err=%v", second, err)
	}
	if _, err := normalizeDeploySSHHostFingerprint(first, []cmdbHostSnapshot{{ID: 1, IP: "10.0.0.1"}}); err == nil {
		t.Fatal("expected second pass to fail closed when a host lost its pinned fingerprint")
	}
}

func testNormalizeFingerprintInheritsSingleHost(t *testing.T) {
	got, err := normalizeDeploySSHHostFingerprint(StartTaskRequest{}, []cmdbHostSnapshot{{ID: 1, IP: "10.0.0.1", SSHHostFingerprint: "SHA256:pinned-host-key"}})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got.HostFingerprint != "SHA256:pinned-host-key" {
		t.Fatalf("expected inherited fingerprint, got %q", got.HostFingerprint)
	}
	if got.AutoPinHostKey {
		t.Fatal("expected AutoPinHostKey to remain false")
	}
}

func testNormalizeFingerprintMultiHostDistinct(t *testing.T) {
	got, err := normalizeDeploySSHHostFingerprint(StartTaskRequest{}, []cmdbHostSnapshot{
		{ID: 1, IP: "10.0.0.1", SSHHostFingerprint: "SHA256:host-1"},
		{ID: 2, IP: "10.0.0.2", SSHHostFingerprint: "SHA256:host-2"},
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got.HostFingerprint != deployPinnedPerHostSentinel {
		t.Fatalf("expected %q, got %q", deployPinnedPerHostSentinel, got.HostFingerprint)
	}
	if got.AutoPinHostKey {
		t.Fatal("must never silently promote AutoPinHostKey to true for pinned hosts")
	}
}

func testNormalizeFingerprintControlledAutoPin(t *testing.T) {
	got, err := normalizeDeploySSHHostFingerprint(StartTaskRequest{AutoPinHostKey: true}, []cmdbHostSnapshot{{ID: 1, IP: "10.0.0.1"}})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got.HostFingerprint != deployAutoPinHostKeySentinel {
		t.Fatalf("expected sentinel %q, got %q", deployAutoPinHostKeySentinel, got.HostFingerprint)
	}
}

func TestOpenHostSSHRunnerFailClosedAndTenantScoped(t *testing.T) {
	tctx := &tenant.Context{TenantID: 42, Mode: tenant.ModeMulti}

	t.Run("fails closed on GetByIDs error under AUTO_PIN without downgrading to TOFU", func(t *testing.T) {
		testOpenSSHRunnerGetByIDsFailClosed(t, tctx)
	})
	t.Run("fails closed under PINNED_PER_HOST if live host fingerprint is empty", func(t *testing.T) {
		testOpenSSHRunnerEmptyPinnedKeyFailClosed(t, tctx)
	})
	t.Run("propagates tenant context to RecordSSHHostFingerprint on first connect", func(t *testing.T) {
		testOpenSSHRunnerPropagatesTenantToRecorder(t, tctx)
	})
}

func testOpenSSHRunnerGetByIDsFailClosed(t *testing.T, tctx *tenant.Context) {
	stub := &stubAutoPinCMDB{getErr: errors.New("db unavailable")}
	svc := &DeployService{
		cmdbCapability: stub,
		sshRunnerFactory: func(context.Context, cmdbHostSnapshot, StartTaskRequest) (deploySSHRunner, error) {
			t.Fatal("sshRunnerFactory must not be called when host lookup fails")
			return nil, nil
		},
	}
	svc.TenantCtx = tctx

	_, err := svc.openHostSSHRunner(context.Background(), cmdbHostSnapshot{ID: 11, IP: "10.0.0.11"}, StartTaskRequest{
		HostFingerprint: deployAutoPinHostKeySentinel,
		AutoPinHostKey:  true,
	})
	if err == nil || err.Error() != errDeployTaskSSHHostKeyRequired {
		t.Fatalf("expected %s, got %v", errDeployTaskSSHHostKeyRequired, err)
	}
	if stub.gotGetTenant == nil || stub.gotGetTenant.TenantID != 42 {
		t.Fatalf("expected tenant context 42 on GetByIDs, got %+v", stub.gotGetTenant)
	}
}

func testOpenSSHRunnerEmptyPinnedKeyFailClosed(t *testing.T, tctx *tenant.Context) {
	stub := &stubAutoPinCMDB{page: bizcap.HostPage{Items: []bizcap.HostRef{{ID: 12, IP: "10.0.0.12", SSHHostFingerprint: ""}}}}
	svc := &DeployService{
		cmdbCapability: stub,
		sshRunnerFactory: func(context.Context, cmdbHostSnapshot, StartTaskRequest) (deploySSHRunner, error) {
			t.Fatal("sshRunnerFactory must not be called when PINNED_PER_HOST host has empty fingerprint")
			return nil, nil
		},
	}
	svc.TenantCtx = tctx

	_, err := svc.openHostSSHRunner(context.Background(), cmdbHostSnapshot{ID: 12, IP: "10.0.0.12"}, StartTaskRequest{
		HostFingerprint: deployPinnedPerHostSentinel,
	})
	if err == nil || err.Error() != errDeployTaskSSHHostKeyRequired {
		t.Fatalf("expected %s, got %v", errDeployTaskSSHHostKeyRequired, err)
	}
}

func testOpenSSHRunnerPropagatesTenantToRecorder(t *testing.T, tctx *tenant.Context) {
	stub := &stubAutoPinCMDB{page: bizcap.HostPage{Items: []bizcap.HostRef{{ID: 13, IP: "10.0.0.13", SSHHostFingerprint: ""}}}}
	svc := &DeployService{
		cmdbCapability: stub,
		sshRunnerFactory: func(context.Context, cmdbHostSnapshot, StartTaskRequest) (deploySSHRunner, error) {
			return &deployPinnedSSHClient{pinnedFingerprint: "SHA256:newly-pinned"}, nil
		},
	}
	svc.TenantCtx = tctx

	runner, err := svc.openHostSSHRunner(context.Background(), cmdbHostSnapshot{ID: 13, IP: "10.0.0.13"}, StartTaskRequest{
		HostFingerprint: deployAutoPinHostKeySentinel,
		AutoPinHostKey:  true,
	})
	if err != nil || runner == nil {
		t.Fatalf("expected runner, got runner=%v err=%v", runner, err)
	}
	if stub.gotRecTenant == nil || stub.gotRecTenant.TenantID != 42 {
		t.Fatalf("expected tenant context 42 on RecordSSHHostFingerprint, got %+v", stub.gotRecTenant)
	}
	if stub.recordedHostID != 13 || stub.recordedFP != "SHA256:newly-pinned" {
		t.Fatalf("unexpected record call: host=%d fp=%q", stub.recordedHostID, stub.recordedFP)
	}
}
