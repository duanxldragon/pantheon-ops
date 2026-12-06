package pkg

import "context"

type impersonationIdentityContextKey struct{}
type dualIdentityAuditRecorderKey struct{}

// DualIdentityAuditRecorder captures the proxy + impersonated identity tuple
// whenever a user-scoped Kubernetes API client is acquired.
type DualIdentityAuditRecorder func(audit DualIdentityAudit)

// WithImpersonationIdentity attaches a server-derived K8s impersonation
// identity to ctx so downstream ClusterService client acquisition always sends
// Impersonate-User / Impersonate-Group headers for user-initiated requests.
func WithImpersonationIdentity(ctx context.Context, identity ImpersonationIdentity) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	return context.WithValue(ctx, impersonationIdentityContextKey{}, identity)
}

// WithoutImpersonationIdentity strips any request-scoped user impersonation
// identity from ctx so authorized control-plane reconcilers (RBAC sync
// controller, cluster inventory discovery) execute under the cluster's
// control-plane proxy ServiceAccount rather than the HTTP trigger's user
// identity. End-user workload/resource proxy handlers MUST NOT call this.
func WithoutImpersonationIdentity(ctx context.Context) context.Context {
	if ctx == nil {
		return context.Background()
	}
	return context.WithValue(ctx, impersonationIdentityContextKey{}, ImpersonationIdentity{})
}

// ImpersonationIdentityFromContext retrieves the server-derived impersonation
// identity if present on ctx. Background controllers omit it so they run under
// the cluster's proxy ServiceAccount.
func ImpersonationIdentityFromContext(ctx context.Context) (ImpersonationIdentity, bool) {
	if ctx == nil {
		return ImpersonationIdentity{}, false
	}
	identity, ok := ctx.Value(impersonationIdentityContextKey{}).(ImpersonationIdentity)
	if !ok || identity.UserID == 0 {
		return ImpersonationIdentity{}, false
	}
	return identity, true
}

// WithDualIdentityAuditRecorder attaches an audit callback to ctx.
func WithDualIdentityAuditRecorder(ctx context.Context, recorder DualIdentityAuditRecorder) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	return context.WithValue(ctx, dualIdentityAuditRecorderKey{}, recorder)
}

// RecordDualIdentityAudit invokes any attached DualIdentityAuditRecorder.
func RecordDualIdentityAudit(ctx context.Context, audit DualIdentityAudit) {
	if ctx == nil {
		return
	}
	if recorder, ok := ctx.Value(dualIdentityAuditRecorderKey{}).(DualIdentityAuditRecorder); ok && recorder != nil {
		recorder(audit)
	}
}
