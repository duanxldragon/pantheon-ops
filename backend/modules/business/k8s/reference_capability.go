package k8s

import (
	"context"
	"errors"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
)

// HasBusinessScopeReferences exposes the K8s-owned reference check through the
// business capability boundary. It is intentionally implemented by the K8s
// owner rather than by BizScope querying biz_k8s_cluster directly.
func (r *targetReader) HasBusinessScopeReferences(ctx context.Context, businessScopeID uint64) (bool, error) {
	if r == nil || r.referenceReader == nil {
		return false, errors.New("business.k8s.reference_reader_not_configured")
	}
	return r.referenceReader.HasBusinessScopeReferences(ctx, businessScopeID)
}

var _ bizcap.BizScopeReferenceReader = (*targetReader)(nil)

func (r *targetReader) CountUnhealthyClusters(ctx context.Context, tc *tenant.Context) (int64, error) {
	if r == nil || r.dashboardReader == nil {
		return 0, errors.New("business.k8s.dashboard_reader_not_configured")
	}
	return r.dashboardReader.CountUnhealthyClusters(ctx, tc)
}
