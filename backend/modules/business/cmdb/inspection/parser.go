package inspection

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"
)

// ProfileLinuxBaselineV1 is the only built-in inspection profile. It is a
// fixed, read-only Linux baseline and is not a user script or DSL engine.
const ProfileLinuxBaselineV1 = "linux-baseline-v1"

const (
	loadUnavailableMsg   = "load information unavailable"
	memoryUnavailableMsg = "memory information unavailable"
)

const linuxBaselineScript = `export LC_ALL=C
printf '__CMDB_SECTION_SYSTEM__\n'
uname -srm 2>/dev/null || true
printf '\n'
cut -d' ' -f1 /proc/uptime 2>/dev/null || true
printf '\n__CMDB_SECTION_LOAD__\n'
cat /proc/loadavg 2>/dev/null || true
nproc 2>/dev/null || grep -c '^processor' /proc/cpuinfo 2>/dev/null || true
printf '\n__CMDB_SECTION_MEMORY__\n'
head -n 6 /proc/meminfo 2>/dev/null || true
printf '\n__CMDB_SECTION_DISK__\n'
df -Pk 2>/dev/null | head -n 64 || true
printf '\n__CMDB_SECTION_SYSTEMD__\n'
systemctl is-system-running 2>&1 || true
systemctl --failed --no-legend --plain 2>/dev/null | head -n 20 || true
exit 0`

var inspectionSectionMarkers = []string{
	"__CMDB_SECTION_SYSTEM__",
	"__CMDB_SECTION_LOAD__",
	"__CMDB_SECTION_MEMORY__",
	"__CMDB_SECTION_DISK__",
	"__CMDB_SECTION_SYSTEMD__",
}

func sanitizeText(value string) string {
	value = strings.TrimSpace(value)
	var b strings.Builder
	for _, r := range value {
		if r < 0x20 || r == 0x7f {
			b.WriteByte(' ')
			continue
		}
		b.WriteRune(r)
	}
	out := strings.TrimSpace(b.String())
	if len(out) > 256 {
		out = out[:256]
	}
	return out
}

func splitInspectionSections(output string) map[string][]string {
	sections := make(map[string][]string, len(inspectionSectionMarkers))
	current := ""
	for _, rawLine := range strings.Split(strings.ReplaceAll(output, "\r\n", "\n"), "\n") {
		line := strings.TrimSpace(rawLine)
		markerMatched := false
		for _, marker := range inspectionSectionMarkers {
			if line == marker {
				current = marker
				sections[current] = nil
				markerMatched = true
				break
			}
		}
		if markerMatched || current == "" {
			continue
		}
		sections[current] = append(sections[current], rawLine)
	}
	return sections
}

func nonEmptyLines(lines []string) []string {
	out := make([]string, 0, len(lines))
	for _, line := range lines {
		if trimmed := strings.TrimSpace(line); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func checkResult(id, status, summary string) CheckResult {
	return CheckResult{ID: id, Status: status, Summary: sanitizeText(summary)}
}

func formatUptime(seconds float64) string {
	if seconds <= 0 || math.IsNaN(seconds) || math.IsInf(seconds, 0) {
		return ""
	}
	total := int64(seconds)
	days := total / 86400
	hours := (total % 86400) / 3600
	minutes := (total % 3600) / 60
	if days > 0 {
		return fmt.Sprintf("%dd %dh", days, hours)
	}
	if hours > 0 {
		return fmt.Sprintf("%dh %dm", hours, minutes)
	}
	return fmt.Sprintf("%dm", minutes)
}

func parseSystemCheck(lines []string) CheckResult {
	items := nonEmptyLines(lines)
	if len(items) == 0 {
		return checkResult(CheckSystem, CheckStatusUnknown, "system information unavailable")
	}
	kernel := items[0]
	uptime := ""
	if len(items) > 1 {
		if fields := strings.Fields(items[1]); len(fields) > 0 {
			if seconds, err := strconv.ParseFloat(fields[0], 64); err == nil {
				uptime = formatUptime(seconds)
			}
		}
	}
	if uptime == "" {
		return checkResult(CheckSystem, CheckStatusUnknown, kernel)
	}
	return checkResult(CheckSystem, CheckStatusPass, fmt.Sprintf("%s, up %s", kernel, uptime))
}

func parseLoadCheck(lines []string) CheckResult {
	items := nonEmptyLines(lines)
	if len(items) < 2 {
		return checkResult(CheckLoad, CheckStatusUnknown, loadUnavailableMsg)
	}
	fields := strings.Fields(items[0])
	if len(fields) < 3 {
		return checkResult(CheckLoad, CheckStatusUnknown, loadUnavailableMsg)
	}
	load1, err1 := strconv.ParseFloat(fields[0], 64)
	coreFields := strings.Fields(items[1])
	if len(coreFields) == 0 {
		return checkResult(CheckLoad, CheckStatusUnknown, loadUnavailableMsg)
	}
	cores, err2 := strconv.Atoi(coreFields[0])
	if err1 != nil || err2 != nil || cores <= 0 || load1 < 0 || math.IsNaN(load1) || math.IsInf(load1, 0) {
		return checkResult(CheckLoad, CheckStatusUnknown, loadUnavailableMsg)
	}
	ratio := load1 / float64(cores)
	status := CheckStatusPass
	if ratio > 2.0 {
		status = CheckStatusFail
	} else if ratio > 1.0 {
		status = CheckStatusWarn
	}
	return checkResult(CheckLoad, status, fmt.Sprintf("load %.2f / %d cores (1m)", load1, cores))
}

func parseKBValue(line string) (int64, bool) {
	fields := strings.Fields(line)
	if len(fields) < 2 {
		return 0, false
	}
	value, err := strconv.ParseInt(fields[1], 10, 64)
	if err != nil || value < 0 {
		return 0, false
	}
	return value, true
}

func memoryInvalid(invalid map[string]bool) bool {
	for _, key := range []string{"MemTotal", "MemAvailable", "MemFree", "Buffers", "Cached"} {
		if invalid[key] {
			return true
		}
	}
	return false
}

func memoryAvailable(values map[string]int64) (int64, bool) {
	if value, ok := values["MemAvailable"]; ok {
		return value, true
	}
	memFree, hasFree := values["MemFree"]
	buffers, hasBuffers := values["Buffers"]
	cached, hasCached := values["Cached"]
	if !hasFree && !hasBuffers && !hasCached {
		return 0, false
	}
	return memFree + buffers + cached, true
}

func parseMemoryCheck(lines []string) CheckResult {
	values := make(map[string]int64, 6)
	invalid := make(map[string]bool, 6)
	for _, line := range nonEmptyLines(lines) {
		parts := strings.SplitN(line, ":", 2)
		if len(parts) != 2 {
			continue
		}
		key := strings.TrimSpace(parts[0])
		value, ok := parseKBValue(line)
		if !ok {
			invalid[key] = true
			continue
		}
		values[key] = value
	}
	total, hasTotal := values["MemTotal"]
	if memoryInvalid(invalid) || !hasTotal || total <= 0 {
		return checkResult(CheckMemory, CheckStatusUnknown, memoryUnavailableMsg)
	}
	available, ok := memoryAvailable(values)
	if !ok {
		return checkResult(CheckMemory, CheckStatusUnknown, memoryUnavailableMsg)
	}
	if available > total {
		available = total
	}
	usedPercent := float64(total-available) * 100 / float64(total)
	status := CheckStatusPass
	if usedPercent >= 90 {
		status = CheckStatusFail
	} else if usedPercent >= 80 {
		status = CheckStatusWarn
	}
	return checkResult(CheckMemory, status, fmt.Sprintf("memory %.1f%% used", usedPercent))
}

func parseDiskCheck(lines []string) CheckResult {
	maxPercent := -1.0
	maxMount := ""
	for _, line := range nonEmptyLines(lines) {
		fields := strings.Fields(line)
		if len(fields) < 6 || fields[0] == "Filesystem" {
			continue
		}
		capacity := strings.TrimSuffix(fields[4], "%")
		percent, err := strconv.ParseFloat(capacity, 64)
		if err != nil || percent < 0 || percent > 100 {
			continue
		}
		if percent > maxPercent {
			maxPercent = percent
			maxMount = strings.Join(fields[5:], " ")
		}
	}
	if maxPercent < 0 {
		return checkResult(CheckDisk, CheckStatusUnknown, "disk information unavailable")
	}
	status := CheckStatusPass
	if maxPercent >= 90 {
		status = CheckStatusFail
	} else if maxPercent >= 80 {
		status = CheckStatusWarn
	}
	return checkResult(CheckDisk, status, fmt.Sprintf("disk %.1f%% max on %s", maxPercent, maxMount))
}

func parseSystemdCheck(lines []string) CheckResult {
	items := nonEmptyLines(lines)
	if len(items) == 0 {
		return checkResult(CheckSystemd, CheckStatusUnknown, "systemd state unavailable")
	}
	state := strings.ToLower(strings.TrimSpace(items[0]))
	failedCount := len(items) - 1
	switch state {
	case "running":
		return checkResult(CheckSystemd, CheckStatusPass, "systemd running")
	case "degraded":
		return checkResult(CheckSystemd, CheckStatusWarn, fmt.Sprintf("systemd degraded (%d failed units)", failedCount))
	case "starting", "initializing":
		return checkResult(CheckSystemd, CheckStatusWarn, "systemd "+state)
	case "offline", "stopping", "maintenance":
		return checkResult(CheckSystemd, CheckStatusFail, "systemd "+state)
	default:
		return checkResult(CheckSystemd, CheckStatusUnknown, "systemd state unavailable")
	}
}

func parseInspectionOutput(output string) ([]CheckResult, string) {
	sections := splitInspectionSections(output)
	checks := []CheckResult{
		parseSystemCheck(sections["__CMDB_SECTION_SYSTEM__"]),
		parseLoadCheck(sections["__CMDB_SECTION_LOAD__"]),
		parseMemoryCheck(sections["__CMDB_SECTION_MEMORY__"]),
		parseDiskCheck(sections["__CMDB_SECTION_DISK__"]),
		parseSystemdCheck(sections["__CMDB_SECTION_SYSTEMD__"]),
	}
	return checks, overallInspectionStatus(checks)
}

func overallInspectionStatus(checks []CheckResult) string {
	if len(checks) == 0 {
		return CheckStatusUnknown
	}
	hasUnknown := false
	hasWarn := false
	for _, check := range checks {
		switch check.Status {
		case CheckStatusFail:
			return CheckStatusFail
		case CheckStatusWarn:
			hasWarn = true
		case CheckStatusUnknown:
			hasUnknown = true
		}
	}
	if hasWarn {
		return CheckStatusWarn
	}
	if hasUnknown {
		return CheckStatusUnknown
	}
	return CheckStatusPass
}

func inspectionCounts(checks []CheckResult) (pass, warn, fail, unknown int) {
	for _, check := range checks {
		switch check.Status {
		case CheckStatusPass:
			pass++
		case CheckStatusWarn:
			warn++
		case CheckStatusFail:
			fail++
		default:
			unknown++
		}
	}
	return pass, warn, fail, unknown
}

func formatInspectionTime(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	return t.Format(time.RFC3339)
}
