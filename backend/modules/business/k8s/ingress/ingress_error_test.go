package ingress

import (
	"errors"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

// TestIngressErrorCodeClassifiesNamespaceOwnershipRejections pins the contract
// that a namespace the caller cannot read is a 403, not a 500. The keys are
// bare strings produced by the namespace service, so classification has to be
// explicit; a regression here silently turns a permission answer into an
// internal fault and tells the caller to retry something that cannot succeed.
func TestIngressErrorCodeClassifiesNamespaceOwnershipRejections(t *testing.T) {
	cases := []struct {
		name string
		err  error
		want int
	}{
		{"unbound namespace", errors.New("k8s.namespace.binding_required"), common.CodeForbidden},
		{"foreign namespace", errors.New("k8s.namespace.binding_invalid"), common.CodeForbidden},
		{"action not allowed", errors.New("k8s.namespace.action_forbidden"), common.CodeForbidden},
		{"typed forbidden", common.NewForbidden("k8s.rbac.permission_denied"), common.CodeForbidden},
		{"typed not found", common.NewNotFound("k8s.cluster.not_found"), common.CodeNotFound},
		{"provider failure stays internal", errors.New("k8s.ingress.sync_failed"), common.CodeError},
		{"missing cluster argument", errors.New("k8s.ingress.cluster_required"), common.CodeError},
		{"nil error", nil, common.CodeError},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := ingressErrorCode(tc.err); got != tc.want {
				t.Fatalf("ingressErrorCode(%v) = %d, want %d", tc.err, got, tc.want)
			}
		})
	}
}

// TestIngressErrorCodeKeepsWrappedSentinelClass proves the classifier defers to
// errors.Is before the string table, so a wrapped key keeps its own class even
// when its text would match a namespace contract.
func TestIngressErrorCodeKeepsWrappedSentinelClass(t *testing.T) {
	wrapped := common.NewBadRequest("k8s.namespace.binding_required")
	if got := ingressErrorCode(wrapped); got != common.CodeParamInvalid {
		t.Fatalf("wrapped sentinel classified as %d, want %d", got, common.CodeParamInvalid)
	}
}
