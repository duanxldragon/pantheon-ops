package opsinit

import (
	"context"

	cmdbhost "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/credential"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

type cmdbCredentialAdapter struct {
	credentials *credential.Service
}

func newCMDBCredentialAdapter(credentials *credential.Service) *cmdbCredentialAdapter {
	if credentials == nil {
		return nil
	}
	return &cmdbCredentialAdapter{credentials: credentials}
}

func (a *cmdbCredentialAdapter) ResolveHostCredential(
	ctx context.Context,
	credentialID, hostBusinessScopeID uint64,
	dataScope *common.DataScopeReq,
) (cmdbhost.ResolvedSSHCredential, error) {
	resolved, err := a.credentials.ResolveHostCredential(ctx, credentialID, hostBusinessScopeID, dataScope)
	if err != nil {
		return cmdbhost.ResolvedSSHCredential{}, err
	}
	return cmdbhost.ResolvedSSHCredential{
		Username:   resolved.Username,
		AuthMode:   resolved.AuthMode,
		Password:   resolved.Password,
		PrivateKey: resolved.PrivateKey,
	}, nil
}

// ResolveRemoteCredential maps credential vault outcomes onto the shared
// remote-access fail-closed classification without leaking raw vault errors.
func (a *cmdbCredentialAdapter) ResolveRemoteCredential(
	ctx context.Context,
	credentialID, hostBusinessScopeID uint64,
	dataScope *common.DataScopeReq,
) (remoteaccess.Credential, error) {
	if a == nil || a.credentials == nil {
		return remoteaccess.Credential{}, remoteaccess.ErrCredentialResolveFailed
	}
	resolved, err := a.credentials.ResolveHostCredential(ctx, credentialID, hostBusinessScopeID, dataScope)
	if err != nil {
		switch common.ErrMessage(err) {
		case "business.deploy.credential.required":
			return remoteaccess.Credential{}, remoteaccess.ErrCredentialRequired
		case "business.deploy.credential.not_found",
			"business.deploy.credential.out_of_scope",
			"business.deploy.credential.business_scope_forbidden":
			return remoteaccess.Credential{}, remoteaccess.ErrCredentialNotFound
		case "business.deploy.credential.inactive":
			return remoteaccess.Credential{}, remoteaccess.ErrCredentialInactive
		case "business.deploy.credential.auth_mode_invalid":
			return remoteaccess.Credential{}, remoteaccess.ErrCredentialUnsupported
		default:
			return remoteaccess.Credential{}, remoteaccess.ErrCredentialResolveFailed
		}
	}
	switch resolved.AuthMode {
	case "password":
		return remoteaccess.Credential{
			Username: resolved.Username,
			AuthMode: resolved.AuthMode,
			Password: resolved.Password,
		}, nil
	case "private_key":
		return remoteaccess.Credential{
			Username:   resolved.Username,
			AuthMode:   resolved.AuthMode,
			PrivateKey: resolved.PrivateKey,
		}, nil
	default:
		return remoteaccess.Credential{}, remoteaccess.ErrCredentialUnsupported
	}
}

var (
	_ cmdbhost.CredentialResolver     = (*cmdbCredentialAdapter)(nil)
	_ remoteaccess.CredentialResolver = (*cmdbCredentialAdapter)(nil)
)
