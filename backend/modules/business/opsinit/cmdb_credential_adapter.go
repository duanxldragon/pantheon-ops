package opsinit

import (
	"context"

	cmdbhost "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	deploy "github.com/duanxldragon/pantheon-base/backend/modules/business/deploy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

type cmdbDeployCredentialAdapter struct {
	deployService *deploy.DeployService
}

func newCMDBCredentialAdapter(deployService *deploy.DeployService) cmdbhost.CredentialResolver {
	if deployService == nil {
		return nil
	}
	return &cmdbDeployCredentialAdapter{deployService: deployService}
}

func (a *cmdbDeployCredentialAdapter) ResolveHostCredential(
	ctx context.Context,
	credentialID uint64,
	hostBusinessScopeID uint64,
	dataScope *common.DataScopeReq,
) (cmdbhost.ResolvedSSHCredential, error) {
	resolved, err := a.deployService.ResolveCredentialForHost(ctx, credentialID, hostBusinessScopeID, dataScope)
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
