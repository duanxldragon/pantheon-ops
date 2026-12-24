package host

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"github.com/masterzen/winrm"
	"gorm.io/gorm"
)

const (
	winrmDefaultHTTPPort  = 5985
	winrmDefaultHTTPSPort = 5986
)

// winrmEndpoint resolves the WinRM port and scheme for one Windows host. A host
// whose SSH port is left at the platform default (22) uses plain WinRM 5985; an
// explicit 5986 selects HTTPS. Any other explicit port is used as-is over HTTP.
func winrmEndpoint(hostRow *Host) (port int, https bool) {
	port = hostRow.SSHPort
	if port <= 0 || port == defaultSSHDefaultPort {
		return winrmDefaultHTTPPort, false
	}
	if port == winrmDefaultHTTPSPort {
		return port, true
	}
	return port, false
}

// resolveWinRMCredential resolves the username/password pair used for WinRM
// password authentication (certificate/key auth is not supported by WinRM here).
func (s *HostService) resolveWinRMCredential(req CollectRequest, hostRow *Host, dataScope *common.DataScopeReq) (string, string, error) {
	effectiveCredID := effectiveCollectCredentialID(req, hostRow)
	if effectiveCredID > 0 {
		if s.credentialResolver == nil {
			return "", "", errors.New("business.cmdb.collect.credentialResolverNotConfigured")
		}
		cred, err := s.credentialResolver.ResolveHostCredential(
			tenantcontext.With(context.Background(), s.TenantCtx),
			effectiveCredID,
			hostRow.BusinessScopeID,
			dataScope,
		)
		if err != nil {
			return "", "", err
		}
		if strings.EqualFold(strings.TrimSpace(cred.AuthMode), "private_key") {
			return "", "", errors.New("business.cmdb.collect.winrmAuthUnsupported")
		}
		user := strings.TrimSpace(cred.Username)
		if user == "" || cred.Password == "" {
			return "", "", errors.New("common.param_invalid")
		}
		return user, cred.Password, nil
	}
	user := strings.TrimSpace(req.SSHUser)
	if strings.EqualFold(strings.TrimSpace(req.AuthMode), "private_key") {
		return "", "", errors.New("business.cmdb.collect.winrmAuthUnsupported")
	}
	if user == "" || req.SSHPassword == "" {
		return "", "", errors.New("common.param_invalid")
	}
	return user, req.SSHPassword, nil
}

const collectWindowsSystemInfoCommand = `
$os = Get-CimInstance Win32_OperatingSystem
$cpu = Get-CimInstance Win32_Processor | Measure-Object -Property NumberOfLogicalProcessors -Sum
$mem = Get-CimInstance Win32_ComputerSystem
$disk = Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | Measure-Object -Property Size -Sum
$osName = if ($os.Caption) { $os.Caption } else { "Windows" }
$osVersion = if ($os.Version) { $os.Version } else { "" }
$cores = if ($cpu.Sum) { $cpu.Sum } else { 0 }
$memGB = if ($mem.TotalPhysicalMemory) { [math]::Round($mem.TotalPhysicalMemory / 1GB, 1) } else { 0 }
$diskGB = if ($disk.Sum) { [math]::Round($disk.Sum / 1GB, 0) } else { 0 }
Write-Output ("os=windows")
Write-Output ("os_version=" + $osName + " " + $osVersion)
Write-Output ("cpu_cores=" + $cores)
Write-Output ("memory_gb=" + $memGB)
Write-Output ("disk_gb=" + $diskGB)
`

type winrmCommandRunner interface {
	RunPSWithContext(ctx context.Context, command string) (string, string, int, error)
}

// collectWindowsSystemInfo runs the read-only inventory command over WinRM and
// parses the key=value output. Credentials are released with the client.
func collectWindowsSystemInfo(ctx context.Context, client winrmCommandRunner) (*systemInfo, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	stdout, _, _, err := client.RunPSWithContext(ctx, collectWindowsSystemInfoCommand)
	if err != nil {
		return nil, err
	}
	info, err := parseSystemInfoOutput([]byte(stdout))
	if err != nil {
		return nil, err
	}
	info.OS = "windows"
	if info.OSVersion == "" {
		return nil, errors.New("incomplete system info values")
	}
	return info, nil
}

// newWinRMEndpoint builds the bounded WinRM endpoint. HTTPS always verifies the
// server certificate (Insecure=false); the password is never part of it.
func newWinRMEndpoint(hostRow *Host, timeout time.Duration) *winrm.Endpoint {
	if timeout <= 0 {
		timeout = defaultSSHCollectTTL
	}
	port, https := winrmEndpoint(hostRow)
	return winrm.NewEndpoint(hostRow.IP, port, https, false, nil, nil, nil, timeout)
}

// newWinRMClient builds the bounded WinRM client. The password is never logged
// or persisted; the client is discarded when the collection returns.
func newWinRMClient(hostRow *Host, user, password string, timeout time.Duration) (*winrm.Client, error) {
	endpoint := newWinRMEndpoint(hostRow, timeout)
	params := winrm.NewParameters(strconv.Itoa(int(timeout.Seconds()))+"S", "en-US", 153600)
	return winrm.NewClientWithParameters(endpoint, user, password, params)
}

// collectWindowsHost performs the WinRM inventory collection for a Windows host
// and applies the same bounded host updates as the SSH collection path.
func (s *HostService) collectWindowsHost(
	hostRow *Host,
	req CollectRequest,
	dataScope *common.DataScopeReq,
	failRun func(error, string) (*HostResponse, error),
) (*HostResponse, error) {
	user, password, err := s.resolveWinRMCredential(req, hostRow, dataScope)
	if err != nil {
		return failRun(err, "business.cmdb.collect.executionFailed")
	}
	client, err := newWinRMClient(hostRow, user, password, s.collectTimeout())
	if err != nil {
		return failRun(errors.New("business.cmdb.collect.executionFailed"), "business.cmdb.collect.executionFailed")
	}
	cmdCtx, cancel := context.WithTimeout(context.Background(), s.collectCommandTimeout())
	defer cancel()
	info, err := collectWindowsSystemInfo(cmdCtx, client)
	if err != nil {
		key := "business.cmdb.collect.executionFailed"
		if strings.Contains(strings.ToLower(err.Error()), "timeout") {
			key = "business.cmdb.collect.winrmTimeout"
		}
		return failRun(errors.New(key), key)
	}
	return s.applyCollectedInfo(hostRow, info, "", req, dataScope, req.SaveDefaultCredential)
}

// applyCollectedInfo persists collected inventory fields and the connectivity
// observation, records the collection run and returns the refreshed host view.
func (s *HostService) applyCollectedInfo(
	hostRow *Host,
	info *systemInfo,
	fingerprint string,
	req CollectRequest,
	dataScope *common.DataScopeReq,
	saveDefault bool,
) (*HostResponse, error) {
	now := time.Now()
	normalizeHostState(hostRow)
	nextStatus := hostStatusFromState(hostRow.LifecycleState, HostConnectivityReachable)
	updates := map[string]interface{}{
		"os":                       info.OS,
		"os_version":               info.OSVersion,
		"cpu_cores":                info.CPUCores,
		"memory_gb":                info.MemoryGB,
		"disk_gb":                  info.DiskGB,
		"connectivity_state":       HostConnectivityReachable,
		"connectivity_observed_at": &now,
		"status":                   nextStatus,
		"state_version":            gorm.Expr("state_version + 1"),
		"updated_at":               now,
	}
	if fingerprint != "" {
		updates["ssh_host_fingerprint"] = fingerprint
	}
	effectiveCredID := effectiveCollectCredentialID(req, hostRow)
	if effectiveCredID > 0 && (saveDefault || hostRow.DefaultCredentialRefID == 0) {
		updates["default_credential_ref_id"] = effectiveCredID
	}
	if err := s.db.Model(hostRow).Updates(updates).Error; err != nil { // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
		return nil, err
	}
	if err := s.hostQuery(dataScope).First(hostRow, hostRow.ID).Error; err != nil {
		return nil, err
	}
	groupIndex, err := s.loadGroupIndex()
	if err != nil {
		return nil, err
	}
	resp := hostToResponse(hostRow, groupIndex)
	return &resp, nil
}
