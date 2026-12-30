package rbac

import (
	"errors"
	"fmt"
	"slices"
	"strings"

	rbacv1 "k8s.io/api/rbac/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

// Predefined K8s role templates, managed labels, and grant scopes.
// Native Kubernetes `cluster-admin` is strictly prohibited and NEVER bound by Pantheon Ops.
const (
	TemplateViewer         = "k8s_viewer"
	TemplateOperator       = "k8s_operator"
	TemplateNamespaceAdmin = "k8s_namespace_admin"
	TemplateClusterAdmin   = "k8s_cluster_admin"

	// NativeClusterAdminName is Kubernetes' built-in unrestricted superuser
	// ClusterRole, which Pantheon Ops forbids binding.
	NativeClusterAdminName = "cluster-admin"

	LabelManagedBy      = "pantheon-ops.io/managed-by"
	LabelManagedByValue = "pantheon-ops"
	LabelGrantID        = "pantheon-ops.io/grant-id"
	LabelTenantID       = "pantheon-ops.io/tenant-id"
	LabelRoleTemplate   = "pantheon-ops.io/role-template"

	// ManagedClusterRolePrefix prefixes every predefined ClusterRole created in K8s.
	ManagedClusterRolePrefix = "pantheon-ops:"

	ScopeCluster   = "cluster"
	ScopeNamespace = "namespace"

	apiGroupRBAC         = "rbac.authorization.k8s.io"
	apiGroupNetworking   = "networking.k8s.io"
	resPodsStatus        = "pods/status"
	resPodsLog           = "pods/log"
	resDeploymentsScale  = "deployments/scale"
	resStatefulSetsScale = "statefulsets/scale"
)

// Role template validation and compliance errors.
var (
	ErrRoleTemplateInvalid       = errors.New("k8s.rbac.role_template_invalid")
	ErrNativeClusterAdminBlocked = errors.New("k8s.rbac.native_cluster_admin_forbidden")
	ErrGrantScopeInvalid         = errors.New("k8s.rbac.grant_scope_invalid")
	ErrRoleTemplateCompliance    = errors.New("k8s.rbac.role_template_noncompliant")
)

// RoleTemplateSpec describes one of the 4 strictly predefined K8s role templates.
type RoleTemplateSpec struct {
	Name            string              `json:"name"`
	ClusterRoleName string              `json:"clusterRoleName"`
	DisplayName     string              `json:"displayName"`
	Description     string              `json:"description"`
	AllowedScopes   []string            `json:"allowedScopes"`
	Rank            int                 `json:"rank"`
	Rules           []rbacv1.PolicyRule `json:"rules"`
}

// ClusterRoleNameForTemplate returns the Kubernetes ClusterRole metadata.name
// for a predefined template. It never returns native `cluster-admin`.
func ClusterRoleNameForTemplate(template string) string {
	return ManagedClusterRolePrefix + strings.TrimSpace(template)
}

// IsNativeClusterAdmin reports whether a role name targets the forbidden
// Kubernetes built-in `cluster-admin` ClusterRole.
func IsNativeClusterAdmin(name string) bool {
	return strings.EqualFold(strings.TrimSpace(name), NativeClusterAdminName)
}

// ValidateRoleTemplate ensures the template is one of the 4 predefined
// templates and explicitly rejects native `cluster-admin`.
func ValidateRoleTemplate(template string) error {
	trimmed := strings.TrimSpace(template)
	if IsNativeClusterAdmin(trimmed) {
		return ErrNativeClusterAdminBlocked
	}
	if _, ok := predefinedTemplates[trimmed]; !ok {
		return fmt.Errorf("%w: %q", ErrRoleTemplateInvalid, template)
	}
	return nil
}

// RoleTemplateRank returns a monotonic privilege rank (1..4) used to enforce
// `max_role_template` ceilings on tenant-cluster grants.
func RoleTemplateRank(template string) int {
	spec, ok := predefinedTemplates[strings.TrimSpace(template)]
	if !ok {
		return 0
	}
	return spec.Rank
}

// IsReservedSystemNamespace reports whether ns is a control-plane or platform
// system namespace that must not be delegated via k8s_namespace_admin grants.
func IsReservedSystemNamespace(ns string) bool {
	switch strings.ToLower(strings.TrimSpace(ns)) {
	case "kube-system", "kube-public", "kube-node-lease", "pantheon-system":
		return true
	default:
		return false
	}
}

// ValidateScopeForTemplate validates scope_type and namespace compatibility
// with the chosen role template.
func ValidateScopeForTemplate(template, scopeType, namespace string) error {
	if err := ValidateRoleTemplate(template); err != nil {
		return err
	}
	scope := strings.ToLower(strings.TrimSpace(scopeType))
	ns := strings.TrimSpace(namespace)
	spec := predefinedTemplates[strings.TrimSpace(template)]
	if !slices.Contains(spec.AllowedScopes, scope) {
		return fmt.Errorf("%w: template %q does not permit scope %q", ErrGrantScopeInvalid, template, scopeType)
	}
	if scope == ScopeNamespace && ns == "" {
		return fmt.Errorf("%w: namespace is required for namespace-scoped grant", ErrGrantScopeInvalid)
	}
	if scope == ScopeCluster && ns != "" {
		return fmt.Errorf("%w: namespace must be empty for cluster-scoped grant", ErrGrantScopeInvalid)
	}
	if strings.TrimSpace(template) == TemplateNamespaceAdmin && IsReservedSystemNamespace(ns) {
		return fmt.Errorf("%w: reserved system namespace %q cannot be granted via k8s_namespace_admin", ErrGrantScopeInvalid, ns)
	}
	return nil
}

// ListRoleTemplates returns the 4 predefined role templates in privilege order.
func ListRoleTemplates() []RoleTemplateSpec {
	order := []string{TemplateViewer, TemplateOperator, TemplateNamespaceAdmin, TemplateClusterAdmin}
	out := make([]RoleTemplateSpec, 0, len(order))
	for _, key := range order {
		spec := predefinedTemplates[key]
		out = append(out, cloneTemplateSpec(spec))
	}
	return out
}

// BuildClusterRoleForTemplate constructs the declarative Kubernetes ClusterRole
// object for one of the 4 predefined templates.
func BuildClusterRoleForTemplate(template string) (*rbacv1.ClusterRole, error) {
	if err := ValidateRoleTemplate(template); err != nil {
		return nil, err
	}
	spec := cloneTemplateSpec(predefinedTemplates[strings.TrimSpace(template)])
	cr := &rbacv1.ClusterRole{
		ObjectMeta: metav1.ObjectMeta{
			Name: spec.ClusterRoleName,
			Labels: map[string]string{
				LabelManagedBy:    LabelManagedByValue,
				LabelRoleTemplate: spec.Name,
			},
		},
		Rules: spec.Rules,
	}
	if err := AuditClusterRoleCompliance(spec.Name, cr); err != nil {
		return nil, err
	}
	return cr, nil
}

// AuditClusterRoleCompliance enforces the hard security invariants on all 4
// predefined ClusterRoles so regressions or tampering are caught immediately.
func AuditClusterRoleCompliance(template string, cr *rbacv1.ClusterRole) error {
	if cr == nil {
		return fmt.Errorf("%w: nil ClusterRole", ErrRoleTemplateCompliance)
	}
	if IsNativeClusterAdmin(cr.Name) {
		return ErrNativeClusterAdminBlocked
	}
	if !strings.HasPrefix(cr.Name, ManagedClusterRolePrefix) {
		return fmt.Errorf("%w: ClusterRole name %q must start with %q", ErrRoleTemplateCompliance, cr.Name, ManagedClusterRolePrefix)
	}
	for _, rule := range cr.Rules {
		hasWrite, err := auditPolicyRuleBase(template, rule)
		if err != nil {
			return err
		}
		if err := auditTemplateSpecificRule(template, rule, hasWrite); err != nil {
			return err
		}
	}
	return nil
}

func auditPolicyRuleBase(template string, rule rbacv1.PolicyRule) (bool, error) {
	if containsWildcardEntry(rule.APIGroups) {
		return false, fmt.Errorf("%w: wildcard apiGroup forbidden in template %q", ErrRoleTemplateCompliance, template)
	}
	if containsWildcardEntry(rule.Resources) {
		return false, fmt.Errorf("%w: wildcard resource forbidden in template %q", ErrRoleTemplateCompliance, template)
	}
	hasWrite, forbidden := classifyRuleVerbs(rule.Verbs)
	if forbidden != "" {
		return false, fmt.Errorf("%w: forbidden verb %q in template %q", ErrRoleTemplateCompliance, forbidden, template)
	}
	return hasWrite, nil
}

func containsWildcardEntry(entries []string) bool {
	for _, entry := range entries {
		if strings.TrimSpace(entry) == "*" {
			return true
		}
	}
	return false
}

func classifyRuleVerbs(verbs []string) (bool, string) {
	hasWrite := false
	for _, v := range verbs {
		switch strings.ToLower(strings.TrimSpace(v)) {
		case "*", "impersonate", "escalate", "bind":
			return false, v
		case "create", "update", "patch", "delete", "deletecollection":
			hasWrite = true
		}
	}
	return hasWrite, ""
}

func auditTemplateSpecificRule(template string, rule rbacv1.PolicyRule, hasWrite bool) error {
	switch template {
	case TemplateViewer:
		return auditViewerRule(rule, hasWrite)
	case TemplateOperator:
		return auditOperatorRule(rule, hasWrite)
	case TemplateNamespaceAdmin:
		return auditNamespaceAdminRule(rule, hasWrite)
	case TemplateClusterAdmin:
		return auditClusterAdminRule(rule, hasWrite)
	default:
		return nil
	}
}

func auditViewerRule(rule rbacv1.PolicyRule, hasWrite bool) error {
	if hasWrite {
		return fmt.Errorf("%w: k8s_viewer must be strictly read-only", ErrRoleTemplateCompliance)
	}
	if containsResource(rule.Resources, "secrets") {
		return fmt.Errorf("%w: k8s_viewer must never access secrets", ErrRoleTemplateCompliance)
	}
	return nil
}

func auditOperatorRule(rule rbacv1.PolicyRule, hasWrite bool) error {
	if containsResource(rule.Resources, "secrets") {
		return fmt.Errorf("%w: k8s_operator must never access secrets", ErrRoleTemplateCompliance)
	}
	if slices.Contains(rule.APIGroups, apiGroupRBAC) {
		return fmt.Errorf("%w: k8s_operator must never touch RBAC resources", ErrRoleTemplateCompliance)
	}
	if !hasWrite {
		return nil
	}
	if containsResource(rule.Resources, "configmaps") {
		return fmt.Errorf("%w: k8s_operator must only have read-only configmaps", ErrRoleTemplateCompliance)
	}
	if containsResource(rule.Resources, "jobs") || containsResource(rule.Resources, "cronjobs") {
		return fmt.Errorf("%w: k8s_operator must not create arbitrary jobs/cronjobs (prevents secret/SA escalation)", ErrRoleTemplateCompliance)
	}
	return nil
}

func auditNamespaceAdminRule(rule rbacv1.PolicyRule, hasWrite bool) error {
	if hasWrite && slices.Contains(rule.APIGroups, apiGroupRBAC) {
		return fmt.Errorf("%w: k8s_namespace_admin must not mutate cluster RBAC", ErrRoleTemplateCompliance)
	}
	for _, clusterRes := range []string{"clusterroles", "clusterrolebindings", "nodes", "persistentvolumes", "namespaces"} {
		if containsResource(rule.Resources, clusterRes) {
			return fmt.Errorf("%w: k8s_namespace_admin must not access %s", ErrRoleTemplateCompliance, clusterRes)
		}
	}
	return nil
}

func auditClusterAdminRule(rule rbacv1.PolicyRule, hasWrite bool) error {
	if hasWrite {
		if err := auditClusterAdminWriteGroups(rule.APIGroups); err != nil {
			return err
		}
	}
	if containsResource(rule.Resources, "secrets") {
		return fmt.Errorf("%w: k8s_cluster_admin must not hold cluster-wide secrets access (prevents kube-system token theft)", ErrRoleTemplateCompliance)
	}
	if slices.Contains(rule.Resources, "pods/exec") {
		return fmt.Errorf("%w: k8s_cluster_admin must not hold cluster-wide pods/exec", ErrRoleTemplateCompliance)
	}
	return nil
}

func auditClusterAdminWriteGroups(groups []string) error {
	if slices.Contains(groups, apiGroupRBAC) {
		return fmt.Errorf("%w: k8s_cluster_admin must not mutate RBAC bindings/roles directly", ErrRoleTemplateCompliance)
	}
	if slices.Contains(groups, "admissionregistration.k8s.io") {
		return fmt.Errorf("%w: k8s_cluster_admin must not tamper with admission webhooks", ErrRoleTemplateCompliance)
	}
	if slices.Contains(groups, "audit.k8s.io") {
		return fmt.Errorf("%w: k8s_cluster_admin must not tamper with audit rules", ErrRoleTemplateCompliance)
	}
	return nil
}

func containsResource(resources []string, target string) bool {
	for _, r := range resources {
		base := strings.SplitN(strings.ToLower(strings.TrimSpace(r)), "/", 2)[0]
		if base == target {
			return true
		}
	}
	return false
}

func cloneTemplateSpec(in RoleTemplateSpec) RoleTemplateSpec {
	out := in
	out.AllowedScopes = append([]string(nil), in.AllowedScopes...)
	out.Rules = make([]rbacv1.PolicyRule, len(in.Rules))
	for i, rule := range in.Rules {
		out.Rules[i] = rbacv1.PolicyRule{
			Verbs:           append([]string(nil), rule.Verbs...),
			APIGroups:       append([]string(nil), rule.APIGroups...),
			Resources:       append([]string(nil), rule.Resources...),
			ResourceNames:   append([]string(nil), rule.ResourceNames...),
			NonResourceURLs: append([]string(nil), rule.NonResourceURLs...),
		}
	}
	return out
}

var predefinedTemplates = map[string]RoleTemplateSpec{
	TemplateViewer: {
		Name:            TemplateViewer,
		ClusterRoleName: ManagedClusterRolePrefix + TemplateViewer,
		DisplayName:     "Kubernetes Viewer (Read-Only)",
		Description:     "Read-only access to standard workloads, services, configmaps, and topology; strictly forbids reading Secrets or mutating resources.",
		AllowedScopes:   []string{ScopeNamespace, ScopeCluster},
		Rank:            1,
		Rules: []rbacv1.PolicyRule{
			{
				APIGroups: []string{""},
				Resources: []string{"pods", resPodsStatus, "services", "endpoints", "configmaps", "namespaces", "nodes", "persistentvolumeclaims", "events"},
				Verbs:     []string{"get", "list", "watch"},
			},
			{
				APIGroups: []string{"apps"},
				Resources: []string{"deployments", "replicasets", "statefulsets", "daemonsets"},
				Verbs:     []string{"get", "list", "watch"},
			},
			{
				APIGroups: []string{"batch"},
				Resources: []string{"jobs", "cronjobs"},
				Verbs:     []string{"get", "list", "watch"},
			},
			{
				APIGroups: []string{apiGroupNetworking},
				Resources: []string{"ingresses", "networkpolicies"},
				Verbs:     []string{"get", "list", "watch"},
			},
		},
	},
	TemplateOperator: {
		Name:            TemplateOperator,
		ClusterRoleName: ManagedClusterRolePrefix + TemplateOperator,
		DisplayName:     "Kubernetes Operator",
		Description:     "Namespace-scoped workload scale/restart, Pod logs, and read-only ConfigMaps; strictly forbids Secret access, arbitrary Job creation, and RBAC modifications.",
		AllowedScopes:   []string{ScopeNamespace},
		Rank:            2,
		Rules: []rbacv1.PolicyRule{
			{
				APIGroups: []string{""},
				Resources: []string{"pods", resPodsStatus, resPodsLog, "services", "endpoints", "configmaps", "persistentvolumeclaims", "events"},
				Verbs:     []string{"get", "list", "watch"},
			},
			{
				APIGroups: []string{""},
				Resources: []string{"pods"},
				Verbs:     []string{"delete"},
			},
			{
				APIGroups: []string{"apps"},
				Resources: []string{"deployments", "replicasets", "statefulsets", "daemonsets"},
				Verbs:     []string{"get", "list", "watch"},
			},
			{
				APIGroups: []string{"apps"},
				Resources: []string{resDeploymentsScale, resStatefulSetsScale},
				Verbs:     []string{"get", "update", "patch"},
			},
			{
				APIGroups: []string{"batch"},
				Resources: []string{"jobs", "cronjobs"},
				Verbs:     []string{"get", "list", "watch"},
			},
			{
				APIGroups: []string{apiGroupNetworking},
				Resources: []string{"ingresses"},
				Verbs:     []string{"get", "list", "watch"},
			},
		},
	},
	TemplateNamespaceAdmin: {
		Name:            TemplateNamespaceAdmin,
		ClusterRoleName: ManagedClusterRolePrefix + TemplateNamespaceAdmin,
		DisplayName:     "Kubernetes Namespace Admin",
		Description:     "Full application lifecycle management within a single Namespace; strictly forbids cross-namespace access, ClusterRoleBindings, Nodes, and PVs.",
		AllowedScopes:   []string{ScopeNamespace},
		Rank:            3,
		Rules: []rbacv1.PolicyRule{
			{
				APIGroups: []string{""},
				Resources: []string{"pods", resPodsStatus, resPodsLog, "pods/exec", "pods/portforward", "services", "endpoints", "configmaps", "secrets", "persistentvolumeclaims", "serviceaccounts", "events"},
				Verbs:     []string{"get", "list", "watch", "create", "update", "patch", "delete"},
			},
			{
				APIGroups: []string{"apps"},
				Resources: []string{"deployments", resDeploymentsScale, "replicasets", "statefulsets", resStatefulSetsScale, "daemonsets"},
				Verbs:     []string{"get", "list", "watch", "create", "update", "patch", "delete"},
			},
			{
				APIGroups: []string{"batch"},
				Resources: []string{"jobs", "cronjobs"},
				Verbs:     []string{"get", "list", "watch", "create", "update", "patch", "delete"},
			},
			{
				APIGroups: []string{apiGroupNetworking},
				Resources: []string{"ingresses", "networkpolicies"},
				Verbs:     []string{"get", "list", "watch", "create", "update", "patch", "delete"},
			},
			{
				APIGroups: []string{"autoscaling"},
				Resources: []string{"horizontalpodautoscalers"},
				Verbs:     []string{"get", "list", "watch", "create", "update", "patch", "delete"},
			},
		},
	},
	TemplateClusterAdmin: {
		Name:            TemplateClusterAdmin,
		ClusterRoleName: ManagedClusterRolePrefix + TemplateClusterAdmin,
		DisplayName:     "Kubernetes Controlled Cluster Ops Admin",
		Description:     "Controlled cluster operations template (NOT native cluster-admin): manages workloads, namespaces, storage, and node scheduling while explicitly excluding cluster-wide Secrets/pods-exec, privilege escalation (impersonate/escalate/bind), direct RBAC mutation, and audit/webhook tampering.",
		AllowedScopes:   []string{ScopeCluster},
		Rank:            4,
		Rules: []rbacv1.PolicyRule{
			{
				APIGroups: []string{""},
				Resources: []string{"namespaces", "pods", resPodsStatus, resPodsLog, "services", "endpoints", "configmaps", "persistentvolumes", "persistentvolumeclaims", "events", "resourcequotas", "limitranges"},
				Verbs:     []string{"get", "list", "watch", "create", "update", "patch", "delete"},
			},
			{
				APIGroups: []string{""},
				Resources: []string{"nodes"},
				Verbs:     []string{"get", "list", "watch", "patch", "update"},
			},
			{
				APIGroups: []string{"apps"},
				Resources: []string{"deployments", resDeploymentsScale, "replicasets", "statefulsets", resStatefulSetsScale, "daemonsets"},
				Verbs:     []string{"get", "list", "watch", "create", "update", "patch", "delete"},
			},
			{
				APIGroups: []string{"batch"},
				Resources: []string{"jobs", "cronjobs"},
				Verbs:     []string{"get", "list", "watch", "create", "update", "patch", "delete"},
			},
			{
				APIGroups: []string{apiGroupNetworking},
				Resources: []string{"ingresses", "ingressclasses", "networkpolicies"},
				Verbs:     []string{"get", "list", "watch", "create", "update", "patch", "delete"},
			},
			{
				APIGroups: []string{"storage.k8s.io"},
				Resources: []string{"storageclasses", "volumeattachments"},
				Verbs:     []string{"get", "list", "watch", "create", "update", "patch", "delete"},
			},
			{
				APIGroups: []string{"autoscaling"},
				Resources: []string{"horizontalpodautoscalers"},
				Verbs:     []string{"get", "list", "watch", "create", "update", "patch", "delete"},
			},
			{
				APIGroups: []string{apiGroupRBAC},
				Resources: []string{"roles", "rolebindings", "clusterroles", "clusterrolebindings"},
				Verbs:     []string{"get", "list", "watch"},
			},
			{
				APIGroups: []string{"apiextensions.k8s.io"},
				Resources: []string{"customresourcedefinitions"},
				Verbs:     []string{"get", "list", "watch"},
			},
		},
	},
}
