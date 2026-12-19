package host

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"errors"
	"net"
	"strings"
	"testing"
	"time"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/impexp"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"golang.org/x/crypto/ssh"
)

type recordingBizScopeReader struct {
	gotTenant *tenant.Context
	gotScope  *common.DataScopeReq
	gotID     uint64
	ref       bizcap.BizScopeRef
	err       error
}

func (r *recordingBizScopeReader) GetActive(ctx context.Context, id uint64, scope *common.DataScopeReq) (bizcap.BizScopeRef, error) {
	r.gotTenant = tenantcontext.From(ctx)
	r.gotScope = scope
	r.gotID = id
	return r.ref, r.err
}

func (r *recordingBizScopeReader) ResolveActiveByCodes(context.Context, []string, *common.DataScopeReq) (map[string]bizcap.BizScopeRef, error) {
	return map[string]bizcap.BizScopeRef{}, nil
}

func (r *recordingBizScopeReader) VisibleIDs(context.Context, *common.DataScopeReq) ([]uint64, error) {
	return nil, nil
}

type recordingCredentialResolver struct {
	gotTenant    *tenant.Context
	gotCredID    uint64
	gotBizScope  uint64
	gotDataScope *common.DataScopeReq
	cred         ResolvedSSHCredential
	err          error
}

func (r *recordingCredentialResolver) ResolveHostCredential(
	ctx context.Context,
	credentialID, hostBusinessScopeID uint64,
	dataScope *common.DataScopeReq,
) (ResolvedSSHCredential, error) {
	r.gotTenant = tenantcontext.From(ctx)
	r.gotCredID = credentialID
	r.gotBizScope = hostBusinessScopeID
	r.gotDataScope = dataScope
	return r.cred, r.err
}

type recordingServiceRefReader struct {
	gotTenant *tenant.Context
	gotHostID uint64
	active    bool
	err       error
}

func (r *recordingServiceRefReader) HasActiveHostReferences(ctx context.Context, hostID uint64, _ *common.DataScopeReq) (bool, error) {
	r.gotTenant = tenantcontext.From(ctx)
	r.gotHostID = hostID
	return r.active, r.err
}

func TestValidateHostDeptDataScope(t *testing.T) {
	deptScope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 10}
	if got, err := validateHostDept(0, deptScope); err != nil || got != 10 {
		t.Fatalf("expected default dept 10, got %d err=%v", got, err)
	}
	if got, err := validateHostDept(10, deptScope); err != nil || got != 10 {
		t.Fatalf("expected own dept 10 allowed, got %d err=%v", got, err)
	}
	if _, err := validateHostDept(20, deptScope); err == nil || err.Error() != "permission.denied" {
		t.Fatalf("expected foreign dept rejected, got %v", err)
	}

	treeScope := &common.DataScopeReq{Mode: common.DataScopeModeDeptAndChildren, DeptID: 10, DeptIDs: []uint64{10, 11}}
	if got, err := validateHostDept(11, treeScope); err != nil || got != 11 {
		t.Fatalf("expected child dept 11 allowed, got %d err=%v", got, err)
	}
	if _, err := validateHostDept(99, treeScope); err == nil || err.Error() != "permission.denied" {
		t.Fatalf("expected outside tree dept rejected, got %v", err)
	}

	adminScope := &common.DataScopeReq{IsAdmin: true, Mode: common.DataScopeModeDept, DeptID: 10}
	if got, err := validateHostDept(99, adminScope); err != nil || got != 99 {
		t.Fatalf("expected admin bypass, got %d err=%v", got, err)
	}
}

func TestGetBusinessScopePropagatesDataScopeAndTenant(t *testing.T) {
	reader := &recordingBizScopeReader{ref: bizcap.BizScopeRef{ID: 7, Code: "prod", Name: "Prod"}}
	tc := &tenant.Context{Mode: tenant.ModeMulti, TenantID: 42}
	svc := NewHostService(nil, reader).WithTenantContext(tc)
	scope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 10}

	got, err := svc.getBusinessScope(7, scope)
	if err != nil {
		t.Fatalf("getBusinessScope failed: %v", err)
	}
	if got.ID != 7 || reader.gotScope != scope || reader.gotTenant == nil || reader.gotTenant.TenantID != 42 {
		t.Fatalf("expected scope & tenant forwarded, got ref=%+v scope=%+v tenant=%+v", got, reader.gotScope, reader.gotTenant)
	}
}

func TestApplyHostScalarUpdatesEnforcesDeptDataScope(t *testing.T) {
	scope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 10}
	foreign := uint64(20)
	if err := applyHostScalarUpdates(map[string]any{}, UpdateHostRequest{DeptID: &foreign}, scope); err == nil || err.Error() != "permission.denied" {
		t.Fatalf("expected foreign dept update rejected, got %v", err)
	}
	own := uint64(10)
	updates := map[string]any{}
	if err := applyHostScalarUpdates(updates, UpdateHostRequest{DeptID: &own}, scope); err != nil {
		t.Fatalf("expected own dept update allowed, got %v", err)
	}
	if updates["dept_id"] != uint64(10) {
		t.Fatalf("expected dept_id=10 in updates, got %#v", updates["dept_id"])
	}
}

func TestParseHostImportRowsEnforcesDeptAndForeignIPIsolation(t *testing.T) {
	records := [][]string{
		hostImportExportHeaders(),
		{"host-default-dept", "10.0.0.10", "22", "linux", "", "4", "8", "100", "", "", "", "ops", "", ""},
		{"host-foreign-dept", "10.0.0.11", "22", "linux", "", "4", "8", "100", "", "", "20", "ops", "", ""},
		{"host-foreign-ip", "10.0.0.99", "22", "linux", "", "4", "8", "100", "", "", "10", "ops", "", ""},
	}
	headerIndex := impexp.BuildHeaderIndex(records)
	result := &impexp.ImportResult{Errors: []impexp.ImportError{}}
	scope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 10}
	tenantIPs := map[string]struct{}{"10.0.0.99": {}}

	rows := parseHostImportRows(records, headerIndex, result, map[string]*Host{}, tenantIPs, map[string]bizcap.BizScopeRef{}, scope)
	if len(rows) != 3 {
		t.Fatalf("expected 3 parsed rows, got %d", len(rows))
	}
	if rows[0].DeptID != 10 {
		t.Fatalf("expected omitted deptId defaulted to caller dept 10, got %d", rows[0].DeptID)
	}
	if result.Failed != 2 {
		t.Fatalf("expected 2 errors (foreign dept + foreign IP), got %d: %+v", result.Failed, result.Errors)
	}
	foundDeptErr, foundIPErr := false, false
	for _, e := range result.Errors {
		if e.Row == 3 && e.Field == "deptId" && e.Message == "permission.denied" {
			foundDeptErr = true
		}
		if e.Row == 4 && e.Field == "ip" && e.Message == "permission.denied" {
			foundIPErr = true
		}
	}
	if !foundDeptErr || !foundIPErr {
		t.Fatalf("expected both deptId and ip permission.denied errors, got %+v", result.Errors)
	}
}

func TestResolveCollectFingerprintAndCredentialResolver(t *testing.T) {
	stored := &Host{ID: 5, BusinessScopeID: 9, SSHHostFingerprint: "SHA256:persisted-key"}
	fp, err := resolveCollectFingerprint(CollectRequest{}, stored)
	if err != nil || fp != "SHA256:persisted-key" {
		t.Fatalf("expected fallback to persisted fingerprint, got %q err=%v", fp, err)
	}
	fp, err = resolveCollectFingerprint(CollectRequest{HostFingerprint: "SHA256:explicit-key"}, stored)
	if err != nil || fp != "SHA256:explicit-key" {
		t.Fatalf("expected explicit fingerprint override, got %q err=%v", fp, err)
	}
	if _, err := resolveCollectFingerprint(CollectRequest{}, &Host{}); err == nil || err.Error() != "business.cmdb.collect.sshHostKeyRequired" {
		t.Fatalf("expected ssh_host_key_required, got %v", err)
	}

	resolver := &recordingCredentialResolver{
		cred: ResolvedSSHCredential{
			Username: "ops",
			AuthMode: "password",
			Password: "secret",
		},
	}
	tc := &tenant.Context{Mode: tenant.ModeMulti, TenantID: 77}
	scope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 12}
	svc := NewHostService(nil).WithTenantContext(tc)
	svc.SetCredentialResolver(resolver)

	user, methods, err := svc.resolveCollectAuth(CollectRequest{CredentialID: 33}, stored, scope)
	if err != nil {
		t.Fatalf("resolveCollectAuth with credentialId failed: %v", err)
	}
	if user != "ops" || len(methods) != 1 {
		t.Fatalf("unexpected auth resolution: user=%q methods=%d", user, len(methods))
	}
	if resolver.gotCredID != 33 || resolver.gotBizScope != 9 || resolver.gotDataScope != scope || resolver.gotTenant == nil || resolver.gotTenant.TenantID != 77 {
		t.Fatalf("credential resolver context mismatch: %+v", resolver)
	}

	svcNoResolver := NewHostService(nil)
	if _, _, err := svcNoResolver.resolveCollectAuth(CollectRequest{CredentialID: 33}, stored, scope); err == nil || err.Error() != "business.cmdb.collect.credentialResolverNotConfigured" {
		t.Fatalf("expected credential_resolver_not_configured, got %v", err)
	}
}

func TestEnsureHostRetirableForwardsTenantContext(t *testing.T) {
	refs := &recordingServiceRefReader{active: true}
	tc := &tenant.Context{Mode: tenant.ModeMulti, TenantID: 88}
	svc := NewHostService(nil).WithTenantContext(tc)
	svc.SetServiceInstanceReferenceReader(refs)

	err := svc.ensureHostRetirable(&Host{ID: 15, LifecycleState: HostLifecyclePending}, nil)
	if err == nil || err.Error() != "business.cmdb.host.activeServiceReference" {
		t.Fatalf("expected active service reference error, got %v", err)
	}
	if refs.gotHostID != 15 || refs.gotTenant == nil || refs.gotTenant.TenantID != 88 {
		t.Fatalf("expected tenant context forwarded to HasActiveHostReferences, got hostID=%d tenant=%+v", refs.gotHostID, refs.gotTenant)
	}
}

func TestCollectSystemInfoWithContextTimesOutHangingSSH(t *testing.T) {
	_, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("generate host key: %v", err)
	}
	signer, err := ssh.NewSignerFromKey(priv)
	if err != nil {
		t.Fatalf("new signer: %v", err)
	}

	serverCfg := &ssh.ServerConfig{NoClientAuth: true}
	serverCfg.AddHostKey(signer)

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	defer ln.Close()

	stopServer := make(chan struct{})
	defer close(stopServer)
	go func() {
		conn, acceptErr := ln.Accept()
		if acceptErr != nil {
			return
		}
		defer conn.Close()
		_, chans, reqs, hsErr := ssh.NewServerConn(conn, serverCfg)
		if hsErr != nil {
			return
		}
		go ssh.DiscardRequests(reqs)
		for newChan := range chans {
			ch, chReqs, chErr := newChan.Accept()
			if chErr != nil {
				return
			}
			go func(c ssh.Channel, in <-chan *ssh.Request) {
				defer c.Close()
				for req := range in {
					if req.Type == "exec" {
						_ = req.Reply(true, nil)
						// Intentionally hang without sending exit-status or closing channel.
						<-stopServer
						return
					}
					_ = req.Reply(false, nil)
				}
			}(ch, chReqs)
		}
	}()

	fp := strings.TrimSpace(ssh.FingerprintSHA256(signer.PublicKey()))
	client, err := ssh.Dial("tcp", ln.Addr().String(), &ssh.ClientConfig{
		User:            "test",
		HostKeyCallback: hostKeyCallback(fp),
		Timeout:         2 * time.Second,
	})
	if err != nil {
		t.Fatalf("ssh dial: %v", err)
	}
	defer client.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 150*time.Millisecond)
	defer cancel()
	start := time.Now()
	_, err = collectSystemInfoWithContext(ctx, client)
	elapsed := time.Since(start)
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("expected context.DeadlineExceeded, got %v", err)
	}
	if elapsed > 2*time.Second {
		t.Fatalf("expected prompt timeout cancellation, took %v", elapsed)
	}
}
