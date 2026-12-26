package inspection

import (
	"strings"
	"testing"
)

const sampleInspectionOutput = `__CMDB_SECTION_SYSTEM__
Linux 6.8.0-45-generic x86_64
276480.50
__CMDB_SECTION_LOAD__
0.42 0.31 0.25 1/200 12345
4
__CMDB_SECTION_MEMORY__
MemTotal:        8192000 kB
MemFree:         2048000 kB
MemAvailable:    4915200 kB
Buffers:          102400 kB
Cached:          1536000 kB
SwapCached:            0 kB
__CMDB_SECTION_DISK__
Filesystem     1024-blocks     Used Available Capacity Mounted on
/dev/sda1         10240000  5120000   5120000      50% /
tmpfs               409600        0    409600       0% /run
__CMDB_SECTION_SYSTEMD__
running
`

func TestParseInspectionOutputPassWarnFailAndUnknown(t *testing.T) {
	checks, overall := parseInspectionOutput(sampleInspectionOutput)
	if len(checks) != 5 || overall != CheckStatusPass {
		t.Fatalf("expected 5 pass checks, got %+v overall=%s", checks, overall)
	}
	for _, check := range checks {
		if check.Status != CheckStatusPass {
			t.Fatalf("check %s should pass: %+v", check.ID, check)
		}
	}

	assertInspectionWarnOutput(t)
	assertInspectionFailOutput(t)
	assertInspectionEmptyOutput(t)
}

func assertInspectionWarnOutput(t *testing.T) {
	t.Helper()
	warnOutput := strings.Replace(sampleInspectionOutput, "4915200 kB", "1400000 kB", 1)
	warnOutput = strings.Replace(warnOutput, "5120000   5120000      50%", "700000    10240000      85%", 1)
	warnChecks, warnOverall := parseInspectionOutput(warnOutput)
	if warnOverall != CheckStatusWarn {
		t.Fatalf("expected warn overall, got %s checks=%+v", warnOverall, warnChecks)
	}
	if warnChecks[2].Status != CheckStatusWarn || warnChecks[3].Status != CheckStatusWarn {
		t.Fatalf("expected memory and disk warnings: %+v", warnChecks)
	}
}

func assertInspectionFailOutput(t *testing.T) {
	t.Helper()
	failOutput := strings.Replace(sampleInspectionOutput, "4915200 kB", "400000 kB", 1)
	failOutput = strings.Replace(failOutput, "running", "degraded\nfailed-a.service loaded failed failed A\nfailed-b.service loaded failed failed B", 1)
	failChecks, failOverall := parseInspectionOutput(failOutput)
	if failOverall != CheckStatusFail || failChecks[2].Status != CheckStatusFail || failChecks[4].Status != CheckStatusWarn {
		t.Fatalf("expected memory fail and degraded warn: overall=%s checks=%+v", failOverall, failChecks)
	}
	if !strings.Contains(failChecks[4].Summary, "2 failed units") {
		t.Fatalf("unexpected systemd summary: %+v", failChecks[4])
	}
}

func assertInspectionEmptyOutput(t *testing.T) {
	t.Helper()
	unknownChecks, unknownOverall := parseInspectionOutput("")
	if unknownOverall != CheckStatusUnknown || len(unknownChecks) != 5 {
		t.Fatalf("empty output should be unknown: overall=%s checks=%+v", unknownOverall, unknownChecks)
	}
	for _, check := range unknownChecks {
		if check.Status != CheckStatusUnknown {
			t.Fatalf("empty output check should be unknown: %+v", check)
		}
	}
}

func TestInspectionCountsAndSeverity(t *testing.T) {
	checks := []CheckResult{
		{ID: CheckSystem, Status: CheckStatusPass},
		{ID: CheckLoad, Status: CheckStatusWarn},
		{ID: CheckMemory, Status: CheckStatusFail},
		{ID: CheckDisk, Status: CheckStatusUnknown},
		{ID: CheckSystemd, Status: CheckStatusPass},
	}
	pass, warn, fail, unknown := inspectionCounts(checks)
	if pass != 2 || warn != 1 || fail != 1 || unknown != 1 {
		t.Fatalf("unexpected counts: pass=%d warn=%d fail=%d unknown=%d", pass, warn, fail, unknown)
	}
	if got := overallInspectionStatus(checks); got != CheckStatusFail {
		t.Fatalf("overall status = %s, want fail", got)
	}
	if got := overallInspectionStatus([]CheckResult{{ID: CheckSystem, Status: CheckStatusPass}, {ID: CheckLoad, Status: CheckStatusUnknown}}); got != CheckStatusUnknown {
		t.Fatalf("pass+unknown overall = %s, want unknown", got)
	}
}

func TestInspectionParserHandlesMalformedNumericInputAsUnknown(t *testing.T) {
	for _, tc := range []struct {
		name  string
		lines []string
	}{
		{name: "missing availability", lines: []string{"MemTotal: 8192000 kB"}},
		{name: "missing total", lines: []string{"MemAvailable: 4915200 kB"}},
		{name: "malformed total", lines: []string{"MemTotal: not-a-number", "MemAvailable: 4915200 kB"}},
		{name: "negative available", lines: []string{"MemTotal: 8192000 kB", "MemAvailable: -1 kB"}},
	} {
		if got := parseMemoryCheck(tc.lines); got.Status != CheckStatusUnknown {
			t.Fatalf("%s memory status = %s, want unknown (%+v)", tc.name, got.Status, got)
		}
	}
	for _, tc := range []struct {
		name  string
		lines []string
	}{
		{name: "nan", lines: []string{"NaN 0.1 0.1 1/2 3", "4"}},
		{name: "inf", lines: []string{"+Inf 0.1 0.1 1/2 3", "4"}},
		{name: "negative", lines: []string{"-0.5 0.1 0.1 1/2 3", "4"}},
		{name: "missing cores", lines: []string{"0.42 0.31 0.25 1/200 12345"}},
		{name: "malformed cores", lines: []string{"0.42 0.31 0.25 1/200 12345", "four"}},
	} {
		if got := parseLoadCheck(tc.lines); got.Status != CheckStatusUnknown {
			t.Fatalf("%s load status = %s, want unknown (%+v)", tc.name, got.Status, got)
		}
	}
}
