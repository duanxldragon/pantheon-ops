package host

import (
	"context"
	"errors"
	"net"
	"strconv"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"gorm.io/gorm"
)

// RemoteTarget is the minimal authorized host view passed to the shared
// remote-access technical layer. It carries no decrypted credential material.
type RemoteTarget struct {
	HostID             uint64
	TenantID           uint64
	Hostname           string
	Address            string
	HostKeyFingerprint string
	BusinessScopeID    uint64
	CredentialRefID    uint64
	OS                 string
}

// ResolveRemoteTarget authorizes one host inside the caller's tenant and
// DataScope and returns its bounded dial target metadata. Tenant ownership is
// taken from ctx when the caller wrapped the request tenant context.
func (s *HostService) ResolveRemoteTarget(ctx context.Context, id uint64, dataScope *common.DataScopeReq) (*RemoteTarget, error) {
	if s == nil || s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if id == 0 {
		return nil, errors.New(errHostNotFound)
	}
	targetService := s
	if tenantCtx := tenantcontext.From(ctx); tenantCtx != nil {
		targetService = s.WithTenantContext(tenantCtx)
	}
	var host Host
	if err := targetService.hostQuery(dataScope).First(&host, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New(errHostNotFound)
		}
		return nil, err
	}
	port := targetService.effectiveSSHPort(host.SSHPort)
	tenantID := host.TenantID
	if tenantID == 0 {
		tenantID = targetService.TenantOwnerID()
	}
	return &RemoteTarget{
		HostID:             host.ID,
		TenantID:           tenantID,
		Hostname:           host.Hostname,
		Address:            net.JoinHostPort(strings.TrimSpace(host.IP), strconv.Itoa(port)),
		HostKeyFingerprint: strings.TrimSpace(host.SSHHostFingerprint),
		BusinessScopeID:    host.BusinessScopeID,
		CredentialRefID:    host.DefaultCredentialRefID,
		OS:                 strings.TrimSpace(host.OS),
	}, nil
}
