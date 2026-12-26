package host

import (
	"errors"
	"math"
	"net/netip"
	"strings"
)

const (
	maxHostnameLength  = 128
	maxIPLength        = 45
	maxOSLength        = 32
	maxOSVersionLength = 128
	maxOwnerLength     = 64
	maxLabelKeyLength  = 64
	maxLabelValLength  = 256
	maxRemarkLength    = 2000
)

func normalizeHostCreateRequest(req *CreateHostRequest) {
	req.Hostname = strings.TrimSpace(req.Hostname)
	req.IP = strings.TrimSpace(req.IP)
	req.OS = strings.ToLower(strings.TrimSpace(req.OS))
	req.OSVersion = strings.TrimSpace(req.OSVersion)
	req.Owner = strings.TrimSpace(req.Owner)
	req.Remark = strings.TrimSpace(req.Remark)
	req.Labels = normalizeLabelEntries(req.Labels)
}

func normalizeHostUpdateRequest(req *UpdateHostRequest) {
	if req.Hostname != nil {
		value := strings.TrimSpace(*req.Hostname)
		req.Hostname = &value
	}
	if req.IP != nil {
		value := strings.TrimSpace(*req.IP)
		req.IP = &value
	}
	if req.OS != nil {
		value := strings.ToLower(strings.TrimSpace(*req.OS))
		req.OS = &value
	}
	if req.OSVersion != nil {
		value := strings.TrimSpace(*req.OSVersion)
		req.OSVersion = &value
	}
	if req.Owner != nil {
		value := strings.TrimSpace(*req.Owner)
		req.Owner = &value
	}
	if req.Remark != nil {
		value := strings.TrimSpace(*req.Remark)
		req.Remark = &value
	}
	if req.Labels != nil {
		labels := normalizeLabelEntries(*req.Labels)
		req.Labels = &labels
	}
}

func normalizeLabelEntries(labels []LabelEntry) []LabelEntry {
	normalized := make([]LabelEntry, 0, len(labels))
	for _, label := range labels {
		key := strings.TrimSpace(label.Key)
		val := strings.TrimSpace(label.Val)
		if key == "" && val == "" {
			continue
		}
		normalized = append(normalized, LabelEntry{Key: key, Val: val})
	}
	return normalized
}

func validateHostCreateRequest(req CreateHostRequest) error {
	if req.Hostname == "" {
		return errors.New("business.cmdb.host.hostnameRequired")
	}
	if len(req.Hostname) > maxHostnameLength {
		return errors.New("common.param_invalid")
	}
	if req.IP == "" {
		return errors.New("business.cmdb.host.ipRequired")
	}
	if err := validateHostIP(req.IP); err != nil {
		return err
	}
	if req.OS == "" {
		return errors.New("business.cmdb.host.osRequired")
	}
	if len(req.OS) > maxOSLength || len(req.OSVersion) > maxOSVersionLength {
		return errors.New("common.param_invalid")
	}
	if err := validateHostSSHPort(req.SSHPort, true); err != nil {
		return err
	}
	if err := validateHostResources(req.CPUCores, req.MemoryGB, req.DiskGB); err != nil {
		return err
	}
	if len(req.Owner) > maxOwnerLength || len(req.Remark) > maxRemarkLength {
		return errors.New("common.param_invalid")
	}
	return validateHostLabels(req.Labels)
}

func validateUpdatedHostIdentity(req UpdateHostRequest) error {
	if req.Hostname != nil {
		if *req.Hostname == "" {
			return errors.New("business.cmdb.host.hostnameRequired")
		}
		if len(*req.Hostname) > maxHostnameLength {
			return errors.New("common.param_invalid")
		}
	}
	if req.IP != nil {
		if *req.IP == "" {
			return errors.New("business.cmdb.host.ipRequired")
		}
		if err := validateHostIP(*req.IP); err != nil {
			return err
		}
	}
	if req.OS != nil {
		if *req.OS == "" {
			return errors.New("business.cmdb.host.osRequired")
		}
		if len(*req.OS) > maxOSLength {
			return errors.New("common.param_invalid")
		}
	}
	if req.SSHPort != nil {
		return validateHostSSHPort(*req.SSHPort, false)
	}
	return nil
}

func validateUpdatedHostMetadata(req UpdateHostRequest) error {
	if req.OSVersion != nil && len(*req.OSVersion) > maxOSVersionLength {
		return errors.New("common.param_invalid")
	}
	if req.Owner != nil && len(*req.Owner) > maxOwnerLength {
		return errors.New("common.param_invalid")
	}
	if req.Remark != nil && len(*req.Remark) > maxRemarkLength {
		return errors.New("common.param_invalid")
	}
	if req.CPUCores != nil && *req.CPUCores < 0 {
		return errors.New("common.param_invalid")
	}
	if req.MemoryGB != nil && !isFiniteNonNegative(*req.MemoryGB) {
		return errors.New("common.param_invalid")
	}
	if req.DiskGB != nil && !isFiniteNonNegative(*req.DiskGB) {
		return errors.New("common.param_invalid")
	}
	if req.Labels != nil {
		return validateHostLabels(*req.Labels)
	}
	return nil
}

func validateHostUpdateRequest(req UpdateHostRequest) error {
	if err := validateUpdatedHostIdentity(req); err != nil {
		return err
	}
	return validateUpdatedHostMetadata(req)
}

func validateHostIP(value string) error {
	if len(value) > maxIPLength {
		return errors.New("common.param_invalid")
	}
	if _, err := netip.ParseAddr(value); err != nil {
		return errors.New("common.param_invalid")
	}
	return nil
}

func validateHostSSHPort(port int, allowDefaultZero bool) error {
	if port == 0 && allowDefaultZero {
		return nil
	}
	if port < sshPortMin || port > sshPortMax {
		return errors.New("common.param_invalid")
	}
	return nil
}

func validateHostResources(cpu int, memoryGB, diskGB float64) error {
	if cpu < 0 {
		return errors.New("common.param_invalid")
	}
	if !isFiniteNonNegative(memoryGB) || !isFiniteNonNegative(diskGB) {
		return errors.New("common.param_invalid")
	}
	return nil
}

func isFiniteNonNegative(value float64) bool {
	return !math.IsNaN(value) && !math.IsInf(value, 0) && value >= 0
}

func validateHostLabels(labels []LabelEntry) error {
	seen := make(map[string]struct{}, len(labels))
	for _, label := range labels {
		if label.Key == "" || label.Val == "" {
			return errors.New("common.param_invalid")
		}
		if len(label.Key) > maxLabelKeyLength || len(label.Val) > maxLabelValLength {
			return errors.New("common.param_invalid")
		}
		if _, duplicate := seen[label.Key]; duplicate {
			return errors.New("common.param_invalid")
		}
		seen[label.Key] = struct{}{}
	}
	return nil
}
