package pkg

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/security/ssrf"

	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/clientcmd"
	clientcmdapi "k8s.io/client-go/tools/clientcmd/api"
)

// Impersonation and kubeconfig validation errors.
var (
	errKubeconfigInvalid            = errors.New("k8s.kubeconfig_invalid")
	ErrImpersonationIdentityInvalid = errors.New("k8s.impersonation.identity_invalid")
	ErrImpersonationHeaderSpoofed   = errors.New("k8s.impersonation.spoofed_header_rejected")
	ErrImpersonationGroupForbidden  = errors.New("k8s.impersonation.privileged_group_forbidden")
)

const (
	// ImpersonationSubjectPrefix is the immutable namespace prefix for every
	// server-derived Kubernetes impersonated user and OIDC subject.
	ImpersonationSubjectPrefix = "pantheon:"
)

// ImpersonationIdentity carries the authenticated platform user identity that
// the proxy ServiceAccount will impersonate when talking to a Kubernetes API
// server. The K8s UserName and base tenant Group are ALWAYS derived server-side
// from TenantID and UserID — never from client-supplied headers or free-form
// subject strings.
type ImpersonationIdentity struct {
	TenantID uint64
	UserID   uint64
	Username string
	Groups   []string
}

// DualIdentityAudit records both the proxy ServiceAccount identity and the
// impersonated end-user identity for dual-identity audit trails.
type DualIdentityAudit struct {
	ClusterID           uint64    `json:"clusterId"`
	ProxyIdentity       string    `json:"proxyIdentity"`
	ImpersonatedSubject string    `json:"impersonatedSubject"`
	ImpersonatedGroups  []string  `json:"impersonatedGroups"`
	TenantID            uint64    `json:"tenantId"`
	UserID              uint64    `json:"userId"`
	Username            string    `json:"username"`
	RecordedAt          time.Time `json:"recordedAt"`
}

// ToAuditJSON serializes the dual-identity audit record for operation logs.
func (a DualIdentityAudit) ToAuditJSON() string {
	raw, err := json.Marshal(a)
	if err != nil {
		return "{}"
	}
	return string(raw)
}

// FormatImpersonationSubject derives the canonical Kubernetes User subject
// from the immutable Base tenantId and userId: `pantheon:t<tenantId>:u<userId>`.
func FormatImpersonationSubject(tenantID, userID uint64) string {
	return fmt.Sprintf("%st%d:u%d", ImpersonationSubjectPrefix, tenantID, userID)
}

// FormatImpersonationTenantGroup derives the canonical Kubernetes tenant group
// `pantheon:t<tenantId>`.
func FormatImpersonationTenantGroup(tenantID uint64) string {
	return fmt.Sprintf("%st%d", ImpersonationSubjectPrefix, tenantID)
}

// RejectSpoofedImpersonationHeaders fails closed if an incoming HTTP request
// contains any client-supplied Kubernetes impersonation header (`Impersonate-*`
// or `X-Impersonate-*`). Frontend or external callers must NEVER control
// Kubernetes impersonation targets.
func RejectSpoofedImpersonationHeaders(headers http.Header) error {
	for name := range headers {
		lower := strings.ToLower(strings.TrimSpace(name))
		if strings.HasPrefix(lower, "impersonate-") || strings.HasPrefix(lower, "x-impersonate-") {
			return fmt.Errorf("%w: header %q is forbidden from clients", ErrImpersonationHeaderSpoofed, name)
		}
	}
	return nil
}

// DeriveImpersonationIdentity validates incoming headers against spoofing and
// builds a server-derived ImpersonationIdentity from authenticated session
// claims (tenantID, userID, username).
func DeriveImpersonationIdentity(tenantID, userID uint64, username string, incomingHeaders http.Header, extraGroups ...string) (ImpersonationIdentity, error) {
	if err := RejectSpoofedImpersonationHeaders(incomingHeaders); err != nil {
		return ImpersonationIdentity{}, err
	}
	identity := ImpersonationIdentity{
		TenantID: tenantID,
		UserID:   userID,
		Username: strings.TrimSpace(username),
		Groups:   extraGroups,
	}
	if _, _, err := identity.Canonical(); err != nil {
		return ImpersonationIdentity{}, err
	}
	return identity, nil
}

// Canonical validates the identity and returns the server-derived subject and
// sanitized, deduplicated groups. Privileged Kubernetes system groups (such as
// `system:masters`) are unconditionally rejected.
func (id ImpersonationIdentity) Canonical() (subject string, groups []string, err error) {
	if id.UserID == 0 {
		return "", nil, fmt.Errorf("%w: userID must be greater than zero", ErrImpersonationIdentityInvalid)
	}
	subject = FormatImpersonationSubject(id.TenantID, id.UserID)
	tenantGroup := FormatImpersonationTenantGroup(id.TenantID)
	seen := map[string]struct{}{tenantGroup: {}}
	groups = []string{tenantGroup}
	for _, rawGroup := range id.Groups {
		g := strings.TrimSpace(rawGroup)
		if g == "" {
			continue
		}
		if isForbiddenImpersonationGroup(g) {
			return "", nil, fmt.Errorf("%w: group %q is not allowed", ErrImpersonationGroupForbidden, g)
		}
		if _, exists := seen[g]; exists {
			continue
		}
		seen[g] = struct{}{}
		groups = append(groups, g)
	}
	slices.Sort(groups[1:])
	return subject, groups, nil
}

func isForbiddenImpersonationGroup(group string) bool {
	lower := strings.ToLower(strings.TrimSpace(group))
	if strings.HasPrefix(lower, "system:") || strings.HasPrefix(lower, "kubeadm:") {
		return true
	}
	return lower == "cluster-admin"
}

// ExtractProxyIdentity returns the logical kubeconfig user identity representing
// the platform proxy ServiceAccount (never secrets or token values).
func ExtractProxyIdentity(kubeconfig string) string {
	cfg, err := clientcmd.Load([]byte(kubeconfig))
	if err != nil || cfg == nil {
		return "unknown-proxy"
	}
	if ctx, ok := cfg.Contexts[cfg.CurrentContext]; ok && ctx != nil && strings.TrimSpace(ctx.AuthInfo) != "" {
		return strings.TrimSpace(ctx.AuthInfo)
	}
	for name := range cfg.AuthInfos {
		if strings.TrimSpace(name) != "" {
			return strings.TrimSpace(name)
		}
	}
	return "unknown-proxy"
}

// RESTConfigForIdentity builds a Kubernetes REST config that authenticates with
// the minimal-privilege proxy kubeconfig and impersonates the server-derived
// user identity. Any impersonation config embedded in the kubeconfig is wiped
// and replaced by the canonical server-derived identity.
func RESTConfigForIdentity(clusterID uint64, kubeconfig string, identity ImpersonationIdentity) (*rest.Config, DualIdentityAudit, error) {
	subject, groups, err := identity.Canonical()
	if err != nil {
		return nil, DualIdentityAudit{}, err
	}
	restConfig, err := RESTConfigFromKubeconfig(kubeconfig)
	if err != nil {
		return nil, DualIdentityAudit{}, err
	}
	restConfig.Impersonate = rest.ImpersonationConfig{
		UserName: subject,
		Groups:   groups,
		Extra: map[string][]string{
			"pantheon.tenant": {strconv.FormatUint(identity.TenantID, 10)},
			"pantheon.user":   {strconv.FormatUint(identity.UserID, 10)},
		},
	}
	audit := DualIdentityAudit{
		ClusterID:           clusterID,
		ProxyIdentity:       ExtractProxyIdentity(kubeconfig),
		ImpersonatedSubject: subject,
		ImpersonatedGroups:  append([]string(nil), groups...),
		TenantID:            identity.TenantID,
		UserID:              identity.UserID,
		Username:            strings.TrimSpace(identity.Username),
		RecordedAt:          time.Now().UTC(),
	}
	return restConfig, audit, nil
}

// NewClientForIdentity builds a Kubernetes Clientset configured with controlled
// server-side impersonation for the specified platform user identity.
func NewClientForIdentity(clusterID uint64, kubeconfig string, identity ImpersonationIdentity) (*kubernetes.Clientset, DualIdentityAudit, error) {
	return newClientForIdentityWithDialer(clusterID, kubeconfig, identity, nil)
}

func newClientForIdentityWithDialer(clusterID uint64, kubeconfig string, identity ImpersonationIdentity, dial func(ctx context.Context, network, addr string) (net.Conn, error)) (*kubernetes.Clientset, DualIdentityAudit, error) {
	restConfig, audit, err := RESTConfigForIdentity(clusterID, kubeconfig, identity)
	if err != nil {
		return nil, DualIdentityAudit{}, err
	}
	if dial != nil {
		restConfig.Dial = dial
	}
	clientset, err := kubernetes.NewForConfig(restConfig)
	if err != nil {
		return nil, DualIdentityAudit{}, errKubeconfigInvalid
	}
	return clientset, audit, nil
}

// NewClientFromKubeconfig builds a kubernetes Clientset from a raw kubeconfig
// payload. The clientset is created lazily; no connection is established until
// the first request.
func NewClientFromKubeconfig(kubeconfig string) (*kubernetes.Clientset, error) {
	return newClientFromKubeconfigWithDialer(kubeconfig, nil)
}

func newClientFromKubeconfigWithDialer(kubeconfig string, dial func(ctx context.Context, network, addr string) (net.Conn, error)) (*kubernetes.Clientset, error) {
	if kubeconfig == "" {
		return nil, errKubeconfigInvalid
	}
	restConfig, err := RESTConfigFromKubeconfig(kubeconfig)
	if err != nil {
		return nil, err
	}
	if dial != nil {
		restConfig.Dial = dial
	}

	clientset, err := kubernetes.NewForConfig(restConfig)
	if err != nil {
		return nil, errKubeconfigInvalid
	}
	return clientset, nil
}

// validateEmbeddedCredentials rejects kubeconfig credential sources that run
// commands or read local files on the server. client-go would otherwise
// execute an exec/auth-provider plugin or read a TokenFile/certificate path
// supplied by the uploader when the first request is made, so the upload
// boundary only accepts fully embedded material.
func validateEmbeddedCredentials(cfg *clientcmdapi.Config) error {
	for name, auth := range cfg.AuthInfos {
		if err := validateEmbeddedAuthInfo(name, auth); err != nil {
			return err
		}
	}
	for name, cl := range cfg.Clusters {
		if err := validateEmbeddedCluster(name, cl); err != nil {
			return err
		}
	}
	return nil
}

func validateEmbeddedAuthInfo(name string, auth *clientcmdapi.AuthInfo) error {
	if auth == nil {
		return nil
	}
	if hasExternalCredentialSource(auth) {
		return fmt.Errorf("%w: user %q requires exec/auth-provider or local credential files", errKubeconfigInvalid, name)
	}
	if hasEmbeddedImpersonation(auth) {
		return fmt.Errorf("%w: user %q embedded impersonation fields are forbidden", errKubeconfigInvalid, name)
	}
	return nil
}

func hasExternalCredentialSource(auth *clientcmdapi.AuthInfo) bool {
	return auth.Exec != nil || auth.AuthProvider != nil || auth.TokenFile != "" || auth.ClientCertificate != "" || auth.ClientKey != ""
}

func hasEmbeddedImpersonation(auth *clientcmdapi.AuthInfo) bool {
	return strings.TrimSpace(auth.Impersonate) != "" || len(auth.ImpersonateGroups) > 0 || len(auth.ImpersonateUserExtra) > 0
}

func validateEmbeddedCluster(name string, cl *clientcmdapi.Cluster) error {
	if cl == nil {
		return nil
	}
	if cl.CertificateAuthority != "" {
		return fmt.Errorf("%w: cluster %q requires a local CA file", errKubeconfigInvalid, name)
	}
	if strings.TrimSpace(cl.ProxyURL) != "" {
		return fmt.Errorf("%w: cluster %q proxy URL is not allowed", errKubeconfigInvalid, name)
	}
	return nil
}

// NewClientFromEncrypted decrypts an encrypted kubeconfig and returns a
// Clientset for it. It combines the encryptor and client factory into the
// single call used by cluster services.
func NewClientFromEncrypted(encrypted string) (*kubernetes.Clientset, error) {
	kubeconfig, err := DecryptKubeconfig(encrypted)
	if err != nil {
		return nil, err
	}
	return NewClientFromKubeconfig(kubeconfig)
}

// ExtractAPIServer derives the API server URL from a kubeconfig. It returns an
// empty string when the config is malformed or the current context cannot be
// resolved.
func ExtractAPIServer(kubeconfig string) string {
	cfg, err := clientcmd.Load([]byte(kubeconfig))
	if err != nil {
		return ""
	}
	if cfg.CurrentContext == "" {
		return firstClusterServer(cfg)
	}
	ctx, ok := cfg.Contexts[cfg.CurrentContext]
	if !ok {
		return ""
	}
	cl, ok := cfg.Clusters[ctx.Cluster]
	if !ok {
		return ""
	}
	return cl.Server
}

func firstClusterServer(cfg *clientcmdapi.Config) string {
	for _, cl := range cfg.Clusters {
		return cl.Server
	}
	return ""
}

// RESTConfigFromKubeconfig creates a REST config from kubeconfig string.
// This is used for creating dynamic clients for CRD access (e.g., Velero).
func RESTConfigFromKubeconfig(kubeconfig string) (*rest.Config, error) {
	if kubeconfig == "" {
		return nil, errKubeconfigInvalid
	}
	cfg, err := clientcmd.Load([]byte(kubeconfig))
	if err != nil {
		return nil, errKubeconfigInvalid
	}
	if err := validateEmbeddedCredentials(cfg); err != nil {
		return nil, err
	}
	restConfig, err := clientcmd.RESTConfigFromKubeConfig([]byte(kubeconfig))
	if err != nil {
		return nil, errKubeconfigInvalid
	}

	// Validate API server URL against SSRF attacks and wire the SSRF-checked dialer.
	validator := ssrf.DefaultValidator()
	validator.AllowedPorts = []int{443, 6443, 8443, 16443}
	if err := validator.ValidateURL(restConfig.Host); err != nil {
		return nil, fmt.Errorf("k8s.apiserver_invalid_url: %w", err)
	}
	restConfig.Proxy = nil
	if safeClient := validator.CreateHTTPClient(30 * time.Second); safeClient != nil {
		if tr, ok := safeClient.Transport.(*http.Transport); ok && tr != nil && tr.DialContext != nil {
			restConfig.Dial = tr.DialContext
		}
	}

	// Client-side throttle: without it a burst of console requests saturates
	// one cluster's API server; the values are conservative console defaults.
	restConfig.QPS = 20
	restConfig.Burst = 40

	return restConfig, nil
}
