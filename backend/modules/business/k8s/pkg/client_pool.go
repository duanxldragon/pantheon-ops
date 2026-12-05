package pkg

import (
	"context"
	"crypto/sha256"
	"errors"
	"net"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"k8s.io/client-go/kubernetes"
)

// ErrKubeconfigLoaderNotConfigured is returned when ClientForIdentity is called
// without first registering a KubeconfigLoader on the ClientPool.
var ErrKubeconfigLoaderNotConfigured = errors.New("k8s.kubeconfig_loader_not_configured")

// KubeconfigLoader loads the decrypted proxy kubeconfig for a given cluster.
type KubeconfigLoader func(ctx context.Context, clusterID uint64) (string, error)

// poolKey identifies a cached Clientset by the cluster that owns it, a digest
// of the kubeconfig it was built from, and (for impersonated user clients) the
// canonical impersonated subject and groups digest. Keying on both the
// credential digest and impersonation identity ensures neither rotated
// credentials nor different end users ever share a cached clientset.
type poolKey struct {
	clusterID           uint64
	digest              [32]byte
	impersonatedSubject string
	groupsDigest        [32]byte
}

// ClientPool caches kubernetes Clientsets keyed by cluster ID, credential
// digest, and optional impersonated identity so concurrent request handlers
// reuse authenticated clients safely without cross-user leakage.
type ClientPool struct {
	mu               sync.RWMutex
	clients          map[poolKey]*pooledClient
	idleTTL          time.Duration
	lastGC           atomic.Int64
	dialOverride     func(ctx context.Context, network, addr string) (net.Conn, error)
	kubeconfigLoader KubeconfigLoader
}

// SetKubeconfigLoader configures the cluster kubeconfig loader used by
// ClientForIdentity.
func (p *ClientPool) SetKubeconfigLoader(loader KubeconfigLoader) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.kubeconfigLoader = loader
}

// SetDialOverride configures a custom dialer for newly created pooled clients
// (used by in-process integration test fixtures to route validated API server
// addresses to a local httptest server without relaxing kubeconfig validation).
func (p *ClientPool) SetDialOverride(dial func(ctx context.Context, network, addr string) (net.Conn, error)) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.dialOverride = dial
	p.clients = make(map[poolKey]*pooledClient)
}

type pooledClient struct {
	clientset *kubernetes.Clientset
	lastUsed  atomic.Int64
}

// NewClientPool creates a client pool with the given idle timeout.
func NewClientPool(idleTTL time.Duration) *ClientPool {
	if idleTTL <= 0 {
		idleTTL = 30 * time.Second
	}
	pool := &ClientPool{
		clients: make(map[poolKey]*pooledClient),
		idleTTL: idleTTL,
	}
	pool.lastGC.Store(time.Now().UnixNano())
	return pool
}

// keyFor derives the cache identity for a cluster and its supplied kubeconfig.
func keyFor(clusterID uint64, kubeconfig string) poolKey {
	return poolKey{clusterID: clusterID, digest: sha256.Sum256([]byte(kubeconfig))}
}

// keyForIdentity derives the cache identity for an impersonated user client.
func keyForIdentity(clusterID uint64, kubeconfig, subject string, groups []string) poolKey {
	return poolKey{
		clusterID:           clusterID,
		digest:              sha256.Sum256([]byte(kubeconfig)),
		impersonatedSubject: subject,
		groupsDigest:        sha256.Sum256([]byte(strings.Join(groups, "\x00"))),
	}
}

// ClientForIdentity returns a pooled Kubernetes clientset configured to
// impersonate the server-derived identity (`pantheon:t<tenantId>:u<userId>`)
// against the target cluster. It loads the cluster's proxy kubeconfig using
// the configured KubeconfigLoader.
func (p *ClientPool) ClientForIdentity(ctx context.Context, clusterID uint64, identity ImpersonationIdentity) (*kubernetes.Clientset, error) {
	if ctx != nil && ctx.Err() != nil {
		return nil, ctx.Err()
	}
	p.mu.RLock()
	loader := p.kubeconfigLoader
	p.mu.RUnlock()
	if loader == nil {
		return nil, ErrKubeconfigLoaderNotConfigured
	}
	kubeconfig, err := loader(ctx, clusterID)
	if err != nil {
		return nil, err
	}
	clientset, _, err := p.GetOrCreateForIdentity(clusterID, kubeconfig, identity)
	return clientset, err
}

// GetOrCreateForIdentity returns a cached clientset for the exact cluster,
// proxy credential, and server-derived impersonated identity, plus the dual-
// identity audit record for the caller's operation log.
func (p *ClientPool) GetOrCreateForIdentity(clusterID uint64, kubeconfig string, identity ImpersonationIdentity) (*kubernetes.Clientset, DualIdentityAudit, error) {
	subject, groups, err := identity.Canonical()
	if err != nil {
		return nil, DualIdentityAudit{}, err
	}
	key := keyForIdentity(clusterID, kubeconfig, subject, groups)
	now := time.Now()
	audit := DualIdentityAudit{
		ClusterID:           clusterID,
		ProxyIdentity:       ExtractProxyIdentity(kubeconfig),
		ImpersonatedSubject: subject,
		ImpersonatedGroups:  append([]string(nil), groups...),
		TenantID:            identity.TenantID,
		UserID:              identity.UserID,
		Username:            strings.TrimSpace(identity.Username),
		RecordedAt:          now.UTC(),
	}

	p.mu.RLock()
	entry, ok := p.clients[key]
	dialOverride := p.dialOverride
	p.mu.RUnlock()
	if ok && entry.clientset != nil {
		entry.lastUsed.Store(now.UnixNano())
		return entry.clientset, audit, nil
	}

	clientset, builtAudit, err := newClientForIdentityWithDialer(clusterID, kubeconfig, identity, dialOverride)
	if err != nil {
		return nil, DualIdentityAudit{}, err
	}

	p.mu.Lock()
	if entry, ok := p.clients[key]; ok && entry.clientset != nil {
		p.mu.Unlock()
		entry.lastUsed.Store(now.UnixNano())
		return entry.clientset, builtAudit, nil
	}
	entry = &pooledClient{clientset: clientset}
	entry.lastUsed.Store(now.UnixNano())
	p.clients[key] = entry
	p.mu.Unlock()

	p.gc(now)
	return clientset, builtAudit, nil
}

// GetOrCreate returns the cached clientset for a cluster and its exact
// supplied credential, building a new one when no live entry exists. A changed
// kubeconfig for the same cluster hashes to a different key, so callers that
// present rotated credentials never receive a client built from the previous
// ones.
func (p *ClientPool) GetOrCreate(clusterID uint64, kubeconfig string) (*kubernetes.Clientset, error) {
	key := keyFor(clusterID, kubeconfig)
	now := time.Now()

	p.mu.RLock()
	entry, ok := p.clients[key]
	dialOverride := p.dialOverride
	p.mu.RUnlock()
	if ok && entry.clientset != nil {
		entry.lastUsed.Store(now.UnixNano())
		return entry.clientset, nil
	}

	clientset, err := newClientFromKubeconfigWithDialer(kubeconfig, dialOverride)
	if err != nil {
		return nil, err
	}

	p.mu.Lock()
	// Re-check after acquiring the lock to avoid duplicate builds.
	if entry, ok := p.clients[key]; ok && entry.clientset != nil {
		p.mu.Unlock()
		entry.lastUsed.Store(now.UnixNano())
		return entry.clientset, nil
	}
	entry = &pooledClient{clientset: clientset}
	entry.lastUsed.Store(now.UnixNano())
	p.clients[key] = entry
	p.mu.Unlock()

	p.gc(now)
	return clientset, nil
}

// gcInterval is the minimum interval between garbage-collection sweeps.
const gcInterval = time.Minute

// gc evicts entries idle longer than the TTL. It runs at most once per minute
// to avoid lock contention on hot paths; the atomic lastGC lets the cheap
// read-side check skip the sweep lock entirely when no sweep is due.
func (p *ClientPool) gc(now time.Time) {
	if now.Sub(time.Unix(0, p.lastGC.Load())) < gcInterval {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if now.Sub(time.Unix(0, p.lastGC.Load())) < gcInterval {
		return
	}
	for key, entry := range p.clients {
		if now.Sub(time.Unix(0, entry.lastUsed.Load())) > p.idleTTL {
			delete(p.clients, key)
		}
	}
	p.lastGC.Store(now.UnixNano())
}

// Evict removes every cached client for a cluster. It is called after a
// successful credential change to drop stale-warmed clients promptly;
// digest-keyed lookups already guarantee rotated input can never hit an entry
// built from the previous credential.
func (p *ClientPool) Evict(clusterID uint64) {
	p.mu.Lock()
	defer p.mu.Unlock()
	for key := range p.clients {
		if key.clusterID == clusterID {
			delete(p.clients, key)
		}
	}
}
