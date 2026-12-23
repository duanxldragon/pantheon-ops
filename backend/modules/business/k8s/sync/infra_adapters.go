package sync

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/netip"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/pkg/security/ssrf"

	"gorm.io/gorm"
)

var (
	// ErrProbeTargetBlocked reports that an SSRF/port guard blocked an unsafe
	// infrastructure probe target (e.g., loopback, link-local metadata
	// 169.254.169.254, or disallowed port).
	ErrProbeTargetBlocked = errors.New("sync.infra.probe_target_blocked")
)

// DialFunc dials a TCP address with context timeout (overrideable in unit tests).
type DialFunc func(ctx context.Context, network, addr string) (net.Conn, error)

// ValidateInfraProbeTarget applies SSRF protection to VM / MySQL / Redis TCP
// targets. Even when allowPrivateIPs is true (for managed intranet CMDB/DB
// hosts), loopback, link-local / cloud metadata (169.254.0.0/16, fe80::/10),
// multicast, and unspecified addresses are ALWAYS rejected, and ports must fall
// within allowedPorts.
func ValidateInfraProbeTarget(rawHost string, port int, allowedPorts []int, allowPrivateIPs bool) error {
	h := strings.TrimSpace(rawHost)
	if h == "" {
		return fmt.Errorf("%w: empty host", ErrProbeTargetBlocked)
	}
	if port <= 0 || port > 65535 {
		return fmt.Errorf("%w: invalid port %d", ErrProbeTargetBlocked, port)
	}
	if len(allowedPorts) > 0 {
		matched := false
		for _, p := range allowedPorts {
			if p == port {
				matched = true
				break
			}
		}
		if !matched {
			return fmt.Errorf("%w: port %d not in allowed list", ErrProbeTargetBlocked, port)
		}
	}

	if ip, err := netip.ParseAddr(h); err == nil {
		if ip.IsLoopback() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsMulticast() || ip.IsUnspecified() {
			return fmt.Errorf("%w: forbidden IP %s", ErrProbeTargetBlocked, h)
		}
		if !allowPrivateIPs && ip.IsPrivate() {
			return fmt.Errorf("%w: private IP %s blocked by SSRF policy", ErrProbeTargetBlocked, h)
		}
		return nil
	}

	// Hostname validation via Base SSRF validator.
	validator := ssrf.DefaultValidator()
	validator.AllowedSchemes = []string{"https"}
	validator.AllowedPorts = allowedPorts
	validator.BlockPrivateIPs = !allowPrivateIPs
	if err := validator.ValidateURL(fmt.Sprintf("https://%s:%d", h, port)); err != nil {
		return fmt.Errorf("%w: %v", ErrProbeTargetBlocked, err)
	}
	return nil
}

// ---------------------------------------------------------------------------
// Stage 5.1: VM Periodic Connectivity Probe Adapter
// ---------------------------------------------------------------------------

// VMProbeConfig tunes the CMDB VM connectivity probe adapter.
type VMProbeConfig struct {
	Timeout         time.Duration `json:"timeout"`
	AllowedPorts    []int         `json:"allowedPorts"`
	AllowPrivateIPs bool          `json:"allowPrivateIps"`
	ReadSSHBanner   bool          `json:"readSshBanner"`
}

// VMProbeAdapter periodically probes CMDB hosts (`biz_cmdb_host`) via SSRF-
// protected TCP/SSH banner checks and updates ONLY `connectivity_state` and
// `connectivity_observed_at`. Platform-authoritative CMDB fields
// (`business_scope_id`, `label_values`, `owner`, `dept_id`, `remark`,
// `lifecycle_state`) are NEVER overwritten.
type VMProbeAdapter struct {
	db                 *gorm.DB
	dialer             DialFunc
	cfg                VMProbeConfig
	integrationEnabled func(string) bool
}

// SetIntegrationEnabledChecker installs the composition-root integration gate.
func (a *VMProbeAdapter) SetIntegrationEnabledChecker(checker func(string) bool) {
	if a == nil {
		return
	}
	a.integrationEnabled = checker
}

func (a *VMProbeAdapter) discoveryIntegrationEnabled() bool {
	if a.integrationEnabled == nil {
		return true
	}
	return a.integrationEnabled("k8s.cmdb.vm_discovery")
}

// NewVMProbeAdapter constructs a VM connectivity probe adapter.
func NewVMProbeAdapter(db *gorm.DB, cfg VMProbeConfig, dialer DialFunc) *VMProbeAdapter {
	if cfg.Timeout <= 0 {
		cfg.Timeout = 3 * time.Second
	}
	if len(cfg.AllowedPorts) == 0 {
		cfg.AllowedPorts = []int{22, 2222}
	}
	if dialer == nil {
		d := &net.Dialer{Timeout: cfg.Timeout}
		dialer = d.DialContext
	}
	return &VMProbeAdapter{db: db, dialer: dialer, cfg: cfg}
}

// SourceType implements DiscoveryAdapter.
func (a *VMProbeAdapter) SourceType() string {
	return SourceTypeVMHost
}

// Discover probes every non-deleted CMDB host for the source's tenant, updates
// ONLY connectivity_state & connectivity_observed_at on `biz_cmdb_host`, and
// returns VMHost skeleton records for the Sync Center.
func (a *VMProbeAdapter) Discover(ctx context.Context, source *SyncSource) (*DiscoveryResult, error) {
	if a.db == nil || source == nil {
		return nil, errors.New("sync.vm.adapter_not_configured")
	}
	if !a.discoveryIntegrationEnabled() {
		return nil, errors.New("business.module_governance.integration_disabled")
	}

	var hosts []host.Host
	if err := a.db.WithContext(ctx).
		Where("tenant_id = ?", source.TenantID).
		Order("id ASC").
		Find(&hosts).Error; err != nil {
		return nil, err
	}

	res := &DiscoveryResult{
		Resources: make([]DiscoveredResource, 0, len(hosts)),
	}

	for _, h := range hosts {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		port := h.SSHPort
		if port <= 0 {
			port = 22
		}
		now := time.Now().UTC()
		state := host.HostConnectivityUnreachable
		banner := ""
		probeErr := ""

		if err := ValidateInfraProbeTarget(h.IP, port, a.cfg.AllowedPorts, a.cfg.AllowPrivateIPs); err != nil {
			probeErr = err.Error()
		} else {
			reachable, sshBanner, err := a.probeTCPAndSSHBanner(ctx, h.IP, port)
			if reachable {
				state = host.HostConnectivityReachable
				banner = sshBanner
			} else if err != nil {
				probeErr = err.Error()
			}
		}

		// STRICT PLATFORM-AUTHORITATIVE PROTECTION:
		// Only connectivity_state and connectivity_observed_at are updated on
		// biz_cmdb_host. BusinessScopeID, LabelValues, Owner, DeptID, Remark,
		// and LifecycleState are NEVER touched!
		if err := a.db.WithContext(ctx).Model(&host.Host{}).
			Where("id = ? AND tenant_id = ?", h.ID, source.TenantID).
			Updates(map[string]any{
				"connectivity_state":       state,
				"connectivity_observed_at": &now,
				"updated_at":               now,
			}).Error; err != nil {
			return nil, err
		}

		res.Resources = append(res.Resources, DiscoveredResource{
			Kind:          KindVMHost,
			Name:          h.Hostname,
			ExternalUID:   fmt.Sprintf("vm-host-%d", h.ID),
			OwnershipMode: OwnershipExternalAuthoritative,
			Spec: map[string]any{
				"hostId":            h.ID,
				"ip":                h.IP,
				"sshPort":           port,
				"connectivityState": state,
				"sshBanner":         banner,
				"probeError":        probeErr,
			},
		})
	}

	return res, nil
}

func (a *VMProbeAdapter) probeTCPAndSSHBanner(ctx context.Context, ip string, port int) (bool, string, error) {
	probeCtx, cancel := context.WithTimeout(ctx, a.cfg.Timeout)
	defer cancel()

	addr := net.JoinHostPort(strings.TrimSpace(ip), strconv.Itoa(port))
	conn, err := a.dialer(probeCtx, "tcp", addr)
	if err != nil {
		return false, "", err
	}
	defer func() { _ = conn.Close() }()

	if !a.cfg.ReadSSHBanner {
		return true, "", nil
	}
	_ = conn.SetReadDeadline(time.Now().Add(minDuration(a.cfg.Timeout, 1500*time.Millisecond)))
	buf := make([]byte, 256)
	n, _ := conn.Read(buf)
	banner := strings.TrimSpace(string(buf[:n]))
	if idx := strings.IndexAny(banner, "\r\n"); idx >= 0 {
		banner = banner[:idx]
	}
	return true, banner, nil
}

// ---------------------------------------------------------------------------
// Stage 5.2: MySQL & Redis Metadata-Only Middleware Discovery Adapter
// ---------------------------------------------------------------------------

// MiddlewareTarget describes one MySQL or Redis instance to probe for
// connectivity, version, and replication topology metadata ONLY.
// Business table data and business keys are NEVER queried.
type MiddlewareTarget struct {
	Name            string `json:"name"`
	Host            string `json:"host"`
	Port            int    `json:"port"`
	Password        string `json:"password,omitempty"`
	AllowPrivateIPs bool   `json:"allowPrivateIps"`
}

// MiddlewareSourceConfig is stored in SyncSource.ConfigJSON for mysql/redis sources.
type MiddlewareSourceConfig struct {
	Targets         []MiddlewareTarget `json:"targets"`
	TimeoutSeconds  int                `json:"timeoutSeconds"`
	AllowPrivateIPs bool               `json:"allowPrivateIps"`
}

// MiddlewareDiscoveryAdapter discovers MySQL or Redis metadata (version,
// connectivity, replication role/topology) using strictly read-only protocol
// handshakes (`MySQL initial handshake packet` or `Redis PING + INFO server/replication`).
// It NEVER reads any business table rows or Redis business keys, and NEVER
// overwrites platform-authoritative resource fields.
type MiddlewareDiscoveryAdapter struct {
	sourceType string
	dialer     DialFunc
	timeout    time.Duration
}

// NewMySQLDiscoveryAdapter creates a controlled metadata-only MySQL discovery adapter.
func NewMySQLDiscoveryAdapter(dialer DialFunc, timeout time.Duration) *MiddlewareDiscoveryAdapter {
	return newMiddlewareAdapter(SourceTypeMySQL, dialer, timeout)
}

// NewRedisDiscoveryAdapter creates a controlled metadata-only Redis discovery adapter.
func NewRedisDiscoveryAdapter(dialer DialFunc, timeout time.Duration) *MiddlewareDiscoveryAdapter {
	return newMiddlewareAdapter(SourceTypeRedis, dialer, timeout)
}

func newMiddlewareAdapter(sourceType string, dialer DialFunc, timeout time.Duration) *MiddlewareDiscoveryAdapter {
	if timeout <= 0 {
		timeout = 3 * time.Second
	}
	if dialer == nil {
		d := &net.Dialer{Timeout: timeout}
		dialer = d.DialContext
	}
	return &MiddlewareDiscoveryAdapter{
		sourceType: sourceType,
		dialer:     dialer,
		timeout:    timeout,
	}
}

// SourceType implements DiscoveryAdapter.
func (a *MiddlewareDiscoveryAdapter) SourceType() string {
	return a.sourceType
}

// Discover probes configured MySQL or Redis targets for metadata only.
func (a *MiddlewareDiscoveryAdapter) Discover(ctx context.Context, source *SyncSource) (*DiscoveryResult, error) {
	if source == nil {
		return nil, errors.New("sync.middleware.source_required")
	}
	var cfg MiddlewareSourceConfig
	if len(source.ConfigJSON) > 0 {
		if err := json.Unmarshal(source.ConfigJSON, &cfg); err != nil {
			return nil, fmt.Errorf("sync.middleware.invalid_config: %w", err)
		}
	}
	if len(cfg.Targets) == 0 && strings.TrimSpace(source.Endpoint) != "" {
		h, portStr, err := net.SplitHostPort(strings.TrimSpace(source.Endpoint))
		if err == nil {
			if p, pErr := strconv.Atoi(portStr); pErr == nil {
				cfg.Targets = append(cfg.Targets, MiddlewareTarget{
					Name:            source.Name,
					Host:            h,
					Port:            p,
					AllowPrivateIPs: cfg.AllowPrivateIPs,
				})
			}
		}
	}

	res := &DiscoveryResult{Resources: make([]DiscoveredResource, 0, len(cfg.Targets))}
	allowedPorts := []int{3306, 3307, 13306, 23306}
	if a.sourceType == SourceTypeRedis {
		allowedPorts = []int{6379, 6380, 16379, 26379}
	}

	for _, target := range cfg.Targets {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		allowPriv := cfg.AllowPrivateIPs || target.AllowPrivateIPs
		name := strings.TrimSpace(target.Name)
		if name == "" {
			name = fmt.Sprintf("%s:%d", target.Host, target.Port)
		}

		if err := ValidateInfraProbeTarget(target.Host, target.Port, allowedPorts, allowPriv); err != nil {
			return nil, err
		}

		var spec map[string]any
		var kind string
		switch a.sourceType {
		case SourceTypeMySQL:
			kind = KindMySQLInstance
			spec = a.probeMySQLMetadata(ctx, target)
		case SourceTypeRedis:
			kind = KindRedisInstance
			spec = a.probeRedisMetadata(ctx, target)
		default:
			return nil, fmt.Errorf("unsupported middleware source type %q", a.sourceType)
		}

		res.Resources = append(res.Resources, DiscoveredResource{
			Kind:          kind,
			Name:          name,
			ExternalUID:   fmt.Sprintf("%s:%s:%d", a.sourceType, target.Host, target.Port),
			OwnershipMode: OwnershipExternalAuthoritative,
			Spec:          spec,
		})
	}
	return res, nil
}

// probeMySQLMetadata reads ONLY the MySQL server initial greeting handshake
// packet (protocol version + server version string + connection ID). It does
// NOT authenticate to any business database and NEVER reads any business table!
func (a *MiddlewareDiscoveryAdapter) probeMySQLMetadata(ctx context.Context, target MiddlewareTarget) map[string]any {
	probeCtx, cancel := context.WithTimeout(ctx, a.timeout)
	defer cancel()

	addr := net.JoinHostPort(target.Host, strconv.Itoa(target.Port))
	conn, err := a.dialer(probeCtx, "tcp", addr)
	if err != nil {
		return map[string]any{
			"host":              target.Host,
			"port":              target.Port,
			"connectivityState": host.HostConnectivityUnreachable,
			"error":             err.Error(),
		}
	}
	defer func() { _ = conn.Close() }()
	_ = conn.SetReadDeadline(time.Now().Add(a.timeout))

	// MySQL packet header: 3-byte payload length + 1-byte sequence id.
	header := make([]byte, 4)
	if _, err := io.ReadFull(conn, header); err != nil {
		return map[string]any{
			"host":              target.Host,
			"port":              target.Port,
			"connectivityState": host.HostConnectivityUnreachable,
			"error":             "handshake header read failed",
		}
	}
	payloadLen := int(header[0]) | int(header[1])<<8 | int(header[2])<<16
	if payloadLen <= 0 || payloadLen > 4096 {
		return map[string]any{
			"host":              target.Host,
			"port":              target.Port,
			"connectivityState": host.HostConnectivityReachable,
			"version":           "unknown",
		}
	}
	payload := make([]byte, payloadLen)
	if _, err := io.ReadFull(conn, payload); err != nil {
		return map[string]any{
			"host":              target.Host,
			"port":              target.Port,
			"connectivityState": host.HostConnectivityUnreachable,
			"error":             "handshake payload read failed",
		}
	}

	protocolVer := int(payload[0])
	serverVer := "unknown"
	if len(payload) > 1 {
		rest := payload[1:]
		if nul := strings.IndexByte(string(rest), 0); nul > 0 {
			serverVer = string(rest[:nul])
		}
	}
	return map[string]any{
		"host":              target.Host,
		"port":              target.Port,
		"connectivityState": host.HostConnectivityReachable,
		"protocolVersion":   protocolVer,
		"version":           serverVer,
		"metadataOnly":      true,
	}
}

// probeRedisMetadata sends ONLY `PING`, `INFO server`, and `INFO replication`
// (preceded by optional `AUTH`). It NEVER runs KEYS, SCAN, GET, or reads any
// business keys!
func (a *MiddlewareDiscoveryAdapter) probeRedisMetadata(ctx context.Context, target MiddlewareTarget) map[string]any {
	probeCtx, cancel := context.WithTimeout(ctx, a.timeout)
	defer cancel()

	addr := net.JoinHostPort(target.Host, strconv.Itoa(target.Port))
	conn, err := a.dialer(probeCtx, "tcp", addr)
	if err != nil {
		return map[string]any{
			"host":              target.Host,
			"port":              target.Port,
			"connectivityState": host.HostConnectivityUnreachable,
			"error":             err.Error(),
		}
	}
	defer func() { _ = conn.Close() }()
	_ = conn.SetDeadline(time.Now().Add(a.timeout))

	reader := bufio.NewReader(conn)
	if strings.TrimSpace(target.Password) != "" {
		if _, err := writeRESPCommand(conn, "AUTH", target.Password); err != nil {
			return map[string]any{"host": target.Host, "port": target.Port, "connectivityState": host.HostConnectivityUnreachable, "error": err.Error()}
		}
		if _, err := readRESPLine(reader); err != nil {
			return map[string]any{"host": target.Host, "port": target.Port, "connectivityState": host.HostConnectivityUnreachable, "error": err.Error()}
		}
	}

	if _, err := writeRESPCommand(conn, "PING"); err != nil {
		return map[string]any{"host": target.Host, "port": target.Port, "connectivityState": host.HostConnectivityUnreachable, "error": err.Error()}
	}
	pong, err := readRESPLine(reader)
	if err != nil || !strings.Contains(strings.ToUpper(pong), "PONG") {
		return map[string]any{"host": target.Host, "port": target.Port, "connectivityState": host.HostConnectivityUnreachable, "error": "unexpected ping reply"}
	}

	infoFields := map[string]string{}
	for _, section := range []string{"server", "replication"} {
		if _, err := writeRESPCommand(conn, "INFO", section); err == nil {
			if bulk, bErr := readRESPBulkString(reader); bErr == nil {
				parseRedisInfoLines(bulk, infoFields)
			}
		}
	}

	return map[string]any{
		"host":              target.Host,
		"port":              target.Port,
		"connectivityState": host.HostConnectivityReachable,
		"version":           infoFields["redis_version"],
		"mode":              infoFields["redis_mode"],
		"role":              infoFields["role"],
		"connectedSlaves":   infoFields["connected_slaves"],
		"metadataOnly":      true,
	}
}

func writeRESPCommand(w io.Writer, args ...string) (int, error) {
	var b strings.Builder
	fmt.Fprintf(&b, "*%d\r\n", len(args))
	for _, arg := range args {
		fmt.Fprintf(&b, "$%d\r\n%s\r\n", len(arg), arg)
	}
	return io.WriteString(w, b.String())
}

func readRESPLine(r *bufio.Reader) (string, error) {
	line, err := r.ReadString('\n')
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(line), nil
}

func readRESPBulkString(r *bufio.Reader) (string, error) {
	header, err := readRESPLine(r)
	if err != nil {
		return "", err
	}
	if !strings.HasPrefix(header, "$") {
		return header, nil
	}
	length, err := strconv.Atoi(strings.TrimPrefix(header, "$"))
	if err != nil || length <= 0 || length > 128*1024 {
		return "", nil
	}
	buf := make([]byte, length+2)
	if _, err := io.ReadFull(r, buf); err != nil {
		return "", err
	}
	return string(buf[:length]), nil
}

func parseRedisInfoLines(raw string, out map[string]string) {
	for _, line := range strings.Split(raw, "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, ":")
		if ok {
			out[strings.TrimSpace(k)] = strings.TrimSpace(v)
		}
	}
}

func minDuration(a, b time.Duration) time.Duration {
	if a < b {
		return a
	}
	return b
}
