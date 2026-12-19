package opsinit

import (
	"context"

	cmdbhost "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/credential"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

type cmdbCredentialAdapter struct {
	credentials *credential.Service
}

func newCMDBCredentialAdapter(credentials *credential.Service) cmdbhost.CredentialResolver {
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
