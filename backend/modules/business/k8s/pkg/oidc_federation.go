package pkg

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/security/ssrf"
	"gopkg.in/yaml.v3"
)

// OIDC federation validation, probe, and revocation errors.
var (
	ErrOIDCConfigInvalid     = errors.New("k8s.oidc.config_invalid")
	ErrOIDCProbeFailed       = errors.New("k8s.oidc.probe_failed")
	ErrOIDCRevocationInvalid = errors.New("k8s.oidc.revocation_invalid")
)

const (
	// DefaultOIDCTokenTTLSeconds is the default short-lived OIDC token lifetime (1 hour).
	DefaultOIDCTokenTTLSeconds = 3600
	// MinOIDCTokenTTLSeconds prevents misconfigured zero/negative TTLs.
	MinOIDCTokenTTLSeconds = 300
	// MaxOIDCTokenTTLSeconds caps kubeconfig OIDC token TTL to 24 hours.
	MaxOIDCTokenTTLSeconds = 86400
	// DefaultOIDCUsernameClaim binds kube-apiserver `--oidc-username-claim` to
	// the immutable `sub` claim carrying `t<tenantId>:u<userId>`.
	DefaultOIDCUsernameClaim = "sub"
	// DefaultOIDCUsernamePrefix ensures kube-apiserver `--oidc-username-prefix`
	// aligns with Stage 1/2 `pantheon:t<tenantId>:u<userId>` subjects.
	DefaultOIDCUsernamePrefix = "pantheon:"
	// DefaultOIDCGroupsClaim is the standard claim carrying `pantheon:t<tenantId>`.
	DefaultOIDCGroupsClaim = "groups"
	// DefaultOIDCGroupsPrefix is empty because group values already carry the
	// canonical `pantheon:t<tenantId>` prefix.
	DefaultOIDCGroupsPrefix = ""
)

// OIDCSubject returns the immutable OIDC `sub` claim derived from Base
// `tenantId:userId`, matching the Stage 1/2 RBAC RoleBinding subject 100%.
func OIDCSubject(tenantID, userID uint64) string {
	return FormatImpersonationSubject(tenantID, userID)
}

// OIDCGroups returns the immutable OIDC `groups` claim for a tenant, matching
// Stage 1/2 `pantheon:t<tenantId>` group conventions.
func OIDCGroups(tenantID uint64) []string {
	return []string{FormatImpersonationTenantGroup(tenantID)}
}

// OIDCSubClaimForAPIServer returns the raw `sub` value issued by the IdP when
// kube-apiserver configures `--oidc-username-prefix=pantheon:` (i.e.
// `t<tenantId>:u<userId>`), or the full subject when usernamePrefix is empty.
func OIDCSubClaimForAPIServer(tenantID, userID uint64, usernamePrefix string) string {
	full := OIDCSubject(tenantID, userID)
	if usernamePrefix == "" {
		return full
	}
	return strings.TrimPrefix(full, usernamePrefix)
}

// TenantOIDCConfig defines tenant- and cluster-level OIDC federation parameters.
type TenantOIDCConfig struct {
	TenantID           uint64   `json:"tenantId"`
	ClusterID          uint64   `json:"clusterId"`
	IssuerURL          string   `json:"issuerUrl"`
	ClientID           string   `json:"clientId"`
	UsernameClaim      string   `json:"usernameClaim"`
	UsernamePrefix     string   `json:"usernamePrefix"`
	GroupsClaim        string   `json:"groupsClaim"`
	GroupsPrefix       string   `json:"groupsPrefix"`
	TokenTTLSeconds    int      `json:"tokenTtlSeconds"`
	RevocationEndpoint string   `json:"revocationEndpoint,omitempty"`
	AllowedAudiences   []string `json:"allowedAudiences,omitempty"`
	Enabled            bool     `json:"enabled"`
}

// Validate checks OIDC federation configuration safety bounds.
func (c *TenantOIDCConfig) Validate() error {
	if c == nil {
		return fmt.Errorf("%w: nil config", ErrOIDCConfigInvalid)
	}
	if strings.TrimSpace(c.IssuerURL) == "" {
		return fmt.Errorf("%w: issuerUrl is required", ErrOIDCConfigInvalid)
	}
	if err := validateOIDCHTTPSURL(c.IssuerURL, "issuerUrl"); err != nil {
		return err
	}
	if strings.TrimSpace(c.ClientID) == "" {
		return fmt.Errorf("%w: clientId is required", ErrOIDCConfigInvalid)
	}
	if c.TokenTTLSeconds == 0 {
		c.TokenTTLSeconds = DefaultOIDCTokenTTLSeconds
	}
	if c.TokenTTLSeconds < MinOIDCTokenTTLSeconds || c.TokenTTLSeconds > MaxOIDCTokenTTLSeconds {
		return fmt.Errorf("%w: tokenTtlSeconds must be between %d and %d", ErrOIDCConfigInvalid, MinOIDCTokenTTLSeconds, MaxOIDCTokenTTLSeconds)
	}
	if err := c.normalizeAndValidateClaims(); err != nil {
		return err
	}
	if c.RevocationEndpoint != "" {
		return validateOIDCHTTPSURL(c.RevocationEndpoint, "revocationEndpoint")
	}
	return nil
}

func validateOIDCHTTPSURL(raw, fieldName string) error {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || !strings.EqualFold(parsed.Scheme, "https") || parsed.Host == "" {
		return fmt.Errorf("%w: %s must be a valid https URL", ErrOIDCConfigInvalid, fieldName)
	}
	return nil
}

func (c *TenantOIDCConfig) normalizeAndValidateClaims() error {
	c.UsernameClaim = strings.TrimSpace(c.UsernameClaim)
	if c.UsernameClaim == "" {
		c.UsernameClaim = DefaultOIDCUsernameClaim
	}
	if c.UsernameClaim != DefaultOIDCUsernameClaim {
		return fmt.Errorf("%w: usernameClaim must be %q to match canonical RBAC subjects", ErrOIDCConfigInvalid, DefaultOIDCUsernameClaim)
	}
	trimmedPrefix := strings.TrimSpace(c.UsernamePrefix)
	if trimmedPrefix == "" {
		trimmedPrefix = DefaultOIDCUsernamePrefix
	}
	if trimmedPrefix != DefaultOIDCUsernamePrefix {
		return fmt.Errorf("%w: usernamePrefix must be %q to match canonical RBAC subjects", ErrOIDCConfigInvalid, DefaultOIDCUsernamePrefix)
	}
	c.UsernamePrefix = trimmedPrefix
	c.GroupsClaim = strings.TrimSpace(c.GroupsClaim)
	if c.GroupsClaim == "" {
		c.GroupsClaim = DefaultOIDCGroupsClaim
	}
	c.GroupsPrefix = strings.TrimSpace(c.GroupsPrefix)
	if c.GroupsPrefix != DefaultOIDCGroupsPrefix {
		return fmt.Errorf("%w: groupsPrefix must be empty because tenant groups already carry %q", ErrOIDCConfigInvalid, ImpersonationSubjectPrefix)
	}
	return nil
}

// OIDCProbeOptions controls how ProbeOIDCCompatibility executes network probes.
type OIDCProbeOptions struct {
	HTTPClient      *http.Client
	Timeout         time.Duration
	AllowPrivateIPs bool
	AllowedPorts    []int
}

// OIDCProbeResult captures OIDC discovery metadata and Kubernetes API server
// compatibility checks.
type OIDCProbeResult struct {
	Reachable             bool      `json:"reachable"`
	Issuer                string    `json:"issuer"`
	AuthorizationEndpoint string    `json:"authorizationEndpoint"`
	TokenEndpoint         string    `json:"tokenEndpoint"`
	JWKSURI               string    `json:"jwksUri"`
	RevocationEndpoint    string    `json:"revocationEndpoint,omitempty"`
	SupportedScopes       []string  `json:"supportedScopes,omitempty"`
	APIServerCompatible   bool      `json:"apiServerCompatible"`
	RecommendedFlags      []string  `json:"recommendedFlags"`
	Warnings              []string  `json:"warnings,omitempty"`
	ProbedAt              time.Time `json:"probedAt"`
}

type oidcDiscoveryDocument struct {
	Issuer                string   `json:"issuer"`
	AuthorizationEndpoint string   `json:"authorization_endpoint"`
	TokenEndpoint         string   `json:"token_endpoint"`
	JWKSURI               string   `json:"jwks_uri"`
	RevocationEndpoint    string   `json:"revocation_endpoint"`
	ScopesSupported       []string `json:"scopes_supported"`
}

// ProbeOIDCCompatibility fetches `<issuerURL>/.well-known/openid-configuration`
// with SSRF validation and verifies compatibility with Kubernetes API server
// OIDC flags (`--oidc-issuer-url`, `--oidc-client-id`, `--oidc-username-claim`,
// `--oidc-username-prefix`, `--oidc-groups-claim`).
func ProbeOIDCCompatibility(ctx context.Context, cfg TenantOIDCConfig, apiServerURL string, opts *OIDCProbeOptions) (*OIDCProbeResult, error) {
	if err := cfg.Validate(); err != nil {
		return nil, err
	}
	if opts == nil {
		opts = &OIDCProbeOptions{}
	}
	timeout := opts.Timeout
	if timeout <= 0 {
		timeout = 10 * time.Second
	}
	discoveryURL := strings.TrimRight(strings.TrimSpace(cfg.IssuerURL), "/") + "/.well-known/openid-configuration"

	client := opts.HTTPClient
	if client == nil {
		validator := ssrf.DefaultValidator()
		validator.AllowedSchemes = []string{"https"}
		validator.BlockPrivateIPs = !opts.AllowPrivateIPs
		if len(opts.AllowedPorts) > 0 {
			validator.AllowedPorts = opts.AllowedPorts
		} else {
			validator.AllowedPorts = []int{443, 8443}
		}
		if err := validator.ValidateURL(discoveryURL); err != nil {
			return nil, fmt.Errorf("%w: %v", ErrOIDCProbeFailed, err)
		}
		client = validator.CreateHTTPClient(timeout)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, discoveryURL, nil)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrOIDCProbeFailed, err)
	}
	req.Header.Set("Accept", "application/json")

	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrOIDCProbeFailed, err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%w: discovery returned HTTP %d", ErrOIDCProbeFailed, resp.StatusCode)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, 256*1024))
	if err != nil {
		return nil, fmt.Errorf("%w: read discovery document: %v", ErrOIDCProbeFailed, err)
	}
	var doc oidcDiscoveryDocument
	if err := json.Unmarshal(body, &doc); err != nil {
		return nil, fmt.Errorf("%w: invalid discovery JSON: %v", ErrOIDCProbeFailed, err)
	}

	result := &OIDCProbeResult{
		Reachable:             true,
		Issuer:                strings.TrimSpace(doc.Issuer),
		AuthorizationEndpoint: strings.TrimSpace(doc.AuthorizationEndpoint),
		TokenEndpoint:         strings.TrimSpace(doc.TokenEndpoint),
		JWKSURI:               strings.TrimSpace(doc.JWKSURI),
		RevocationEndpoint:    strings.TrimSpace(doc.RevocationEndpoint),
		SupportedScopes:       doc.ScopesSupported,
		ProbedAt:              time.Now().UTC(),
		RecommendedFlags: []string{
			"--oidc-issuer-url=" + strings.TrimSpace(cfg.IssuerURL),
			"--oidc-client-id=" + strings.TrimSpace(cfg.ClientID),
			"--oidc-username-claim=sub",
			"--oidc-username-prefix=" + cfg.UsernamePrefix,
			"--oidc-groups-claim=" + cfg.GroupsClaim,
		},
	}

	compatible := true
	if strings.TrimRight(result.Issuer, "/") != strings.TrimRight(strings.TrimSpace(cfg.IssuerURL), "/") {
		compatible = false
		result.Warnings = append(result.Warnings, fmt.Sprintf("discovery issuer %q does not match configured issuer %q", result.Issuer, cfg.IssuerURL))
	}
	if result.JWKSURI == "" || !strings.HasPrefix(strings.ToLower(result.JWKSURI), "https://") {
		compatible = false
		result.Warnings = append(result.Warnings, "jwks_uri missing or not HTTPS")
	}
	if result.TokenEndpoint == "" {
		compatible = false
		result.Warnings = append(result.Warnings, "token_endpoint missing in OIDC discovery")
	}
	if strings.TrimSpace(apiServerURL) != "" {
		apiParsed, err := url.Parse(strings.TrimSpace(apiServerURL))
		if err != nil || !strings.EqualFold(apiParsed.Scheme, "https") {
			compatible = false
			result.Warnings = append(result.Warnings, "kube-apiserver URL must use https for OIDC federation")
		}
	}
	result.APIServerCompatible = compatible
	return result, nil
}

// KubeconfigOIDCRequest holds inputs for generating a non-privileged user
// kubeconfig that authenticates via OIDC and reuses the Stage 1/2 RoleBindings.
type KubeconfigOIDCRequest struct {
	ClusterName  string           `json:"clusterName"`
	APIServerURL string           `json:"apiServerUrl"`
	CADataBase64 string           `json:"caDataBase64,omitempty"`
	Namespace    string           `json:"namespace,omitempty"`
	TenantID     uint64           `json:"tenantId"`
	UserID       uint64           `json:"userId"`
	Username     string           `json:"username,omitempty"`
	Config       TenantOIDCConfig `json:"config"`
}

// OIDCKubeconfigSummary reports the exact K8s RBAC identity bound by the
// generated kubeconfig (no proxy credentials are ever embedded).
type OIDCKubeconfigSummary struct {
	ClusterName       string    `json:"clusterName"`
	ContextName       string    `json:"contextName"`
	UserEntryName     string    `json:"userEntryName"`
	ExpectedK8sUser   string    `json:"expectedK8sUser"`
	ExpectedSubClaim  string    `json:"expectedSubClaim"`
	ExpectedK8sGroups []string  `json:"expectedK8sGroups"`
	TokenTTLSeconds   int       `json:"tokenTtlSeconds"`
	ExpiresHintAt     time.Time `json:"expiresHintAt"`
}

type oidcKubeconfigDoc struct {
	APIVersion     string                  `yaml:"apiVersion"`
	Kind           string                  `yaml:"kind"`
	CurrentContext string                  `yaml:"current-context"`
	Clusters       []oidcKubeconfigCluster `yaml:"clusters"`
	Contexts       []oidcKubeconfigContext `yaml:"contexts"`
	Users          []oidcKubeconfigUser    `yaml:"users"`
}

type oidcKubeconfigCluster struct {
	Name    string `yaml:"name"`
	Cluster struct {
		Server                   string `yaml:"server"`
		CertificateAuthorityData string `yaml:"certificate-authority-data,omitempty"`
	} `yaml:"cluster"`
}

type oidcKubeconfigContext struct {
	Name    string `yaml:"name"`
	Context struct {
		Cluster   string `yaml:"cluster"`
		User      string `yaml:"user"`
		Namespace string `yaml:"namespace,omitempty"`
	} `yaml:"context"`
}

type oidcKubeconfigUser struct {
	Name string `yaml:"name"`
	User struct {
		Exec *oidcKubeconfigExec `yaml:"exec"`
	} `yaml:"user"`
}

type oidcKubeconfigExec struct {
	APIVersion         string   `yaml:"apiVersion"`
	Command            string   `yaml:"command"`
	Args               []string `yaml:"args"`
	InteractiveMode    string   `yaml:"interactiveMode"`
	ProvideClusterInfo bool     `yaml:"provideClusterInfo"`
}

// GenerateOIDCKubeconfig generates a standard, non-privileged `kubectl`
// kubeconfig configured for OIDC authentication (`kubectl oidc-login`).
// It NEVER embeds platform proxy ServiceAccount tokens, static bearer tokens,
// or client private keys.
func GenerateOIDCKubeconfig(req KubeconfigOIDCRequest) (string, *OIDCKubeconfigSummary, error) {
	if req.UserID == 0 {
		return "", nil, fmt.Errorf("%w: userId is required", ErrOIDCConfigInvalid)
	}
	if err := req.Config.Validate(); err != nil {
		return "", nil, err
	}
	clusterName := strings.TrimSpace(req.ClusterName)
	if clusterName == "" {
		return "", nil, fmt.Errorf("%w: clusterName is required", ErrOIDCConfigInvalid)
	}
	apiURL := strings.TrimSpace(req.APIServerURL)
	parsedAPI, err := url.Parse(apiURL)
	if err != nil || !strings.EqualFold(parsedAPI.Scheme, "https") || parsedAPI.Host == "" {
		return "", nil, fmt.Errorf("%w: apiServerUrl must be a valid https URL", ErrOIDCConfigInvalid)
	}
	caData := strings.TrimSpace(req.CADataBase64)
	if caData != "" {
		if _, err := base64.StdEncoding.DecodeString(caData); err != nil {
			return "", nil, fmt.Errorf("%w: caDataBase64 must be valid base64", ErrOIDCConfigInvalid)
		}
	}

	k8sUser := OIDCSubject(req.TenantID, req.UserID)
	k8sGroups := OIDCGroups(req.TenantID)
	subClaim := OIDCSubClaimForAPIServer(req.TenantID, req.UserID, req.Config.UsernamePrefix)
	userEntryName := k8sUser
	contextName := fmt.Sprintf("%s@%s", userEntryName, clusterName)

	args := []string{
		"oidc-login",
		"get-token",
		"--oidc-issuer-url=" + strings.TrimSpace(req.Config.IssuerURL),
		"--oidc-client-id=" + strings.TrimSpace(req.Config.ClientID),
		"--oidc-extra-scope=openid",
		"--oidc-extra-scope=profile",
		"--oidc-extra-scope=" + req.Config.GroupsClaim,
		"--grant-type=auto",
	}

	clusterEntry := oidcKubeconfigCluster{Name: clusterName}
	clusterEntry.Cluster.Server = apiURL
	clusterEntry.Cluster.CertificateAuthorityData = caData

	contextEntry := oidcKubeconfigContext{Name: contextName}
	contextEntry.Context.Cluster = clusterName
	contextEntry.Context.User = userEntryName
	contextEntry.Context.Namespace = strings.TrimSpace(req.Namespace)

	userEntry := oidcKubeconfigUser{Name: userEntryName}
	userEntry.User.Exec = &oidcKubeconfigExec{
		APIVersion:         "client.authentication.k8s.io/v1beta1",
		Command:            "kubectl",
		Args:               args,
		InteractiveMode:    "IfAvailable",
		ProvideClusterInfo: false,
	}

	doc := oidcKubeconfigDoc{
		APIVersion:     "v1",
		Kind:           "Config",
		CurrentContext: contextName,
		Clusters:       []oidcKubeconfigCluster{clusterEntry},
		Contexts:       []oidcKubeconfigContext{contextEntry},
		Users:          []oidcKubeconfigUser{userEntry},
	}

	raw, err := yaml.Marshal(&doc)
	if err != nil {
		return "", nil, fmt.Errorf("%w: marshal kubeconfig: %v", ErrOIDCConfigInvalid, err)
	}

	summary := &OIDCKubeconfigSummary{
		ClusterName:       clusterName,
		ContextName:       contextName,
		UserEntryName:     userEntryName,
		ExpectedK8sUser:   k8sUser,
		ExpectedSubClaim:  subClaim,
		ExpectedK8sGroups: k8sGroups,
		TokenTTLSeconds:   req.Config.TokenTTLSeconds,
		ExpiresHintAt:     time.Now().UTC().Add(time.Duration(req.Config.TokenTTLSeconds) * time.Second),
	}
	return string(raw), summary, nil
}

// RevokeOIDCToken invokes the configured RFC 7009 OIDC token revocation
// endpoint when a user is disabled or a grant is revoked.
func RevokeOIDCToken(ctx context.Context, cfg TenantOIDCConfig, token string, opts *OIDCProbeOptions) error {
	if err := cfg.Validate(); err != nil {
		return err
	}
	endpoint := strings.TrimSpace(cfg.RevocationEndpoint)
	if endpoint == "" {
		return fmt.Errorf("%w: revocationEndpoint not configured", ErrOIDCRevocationInvalid)
	}
	if strings.TrimSpace(token) == "" {
		return fmt.Errorf("%w: token is empty", ErrOIDCRevocationInvalid)
	}
	if opts == nil {
		opts = &OIDCProbeOptions{}
	}
	timeout := opts.Timeout
	if timeout <= 0 {
		timeout = 10 * time.Second
	}
	client := opts.HTTPClient
	if client == nil {
		validator := ssrf.DefaultValidator()
		validator.AllowedSchemes = []string{"https"}
		validator.BlockPrivateIPs = !opts.AllowPrivateIPs
		validator.AllowedPorts = []int{443, 8443}
		if err := validator.ValidateURL(endpoint); err != nil {
			return fmt.Errorf("%w: %v", ErrOIDCRevocationInvalid, err)
		}
		client = validator.CreateHTTPClient(timeout)
	}

	form := url.Values{}
	form.Set("token", token)
	form.Set("client_id", strings.TrimSpace(cfg.ClientID))

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return fmt.Errorf("%w: %v", ErrOIDCRevocationInvalid, err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrOIDCRevocationInvalid, err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("%w: revocation endpoint returned HTTP %d", ErrOIDCRevocationInvalid, resp.StatusCode)
	}
	return nil
}
