# Runtime & Verification Gaps: 2026-12-07-ops-golden-path-closure

1. **Real Isolated SSH Target Host End-to-End Execution**:
   - No authorized isolated Linux SSH target host (with live `node_exporter` on `:9100`) was provisioned in this local Windows session.
   - Controlled first-connect auto-pinning (`collectHostKeyCallback`, `deployAutoPinHostKeyCallback`), pinned mismatch rejection, `PINNED_PER_HOST` multi-host fail-closed re-entry, tenant-scoped `RecordSSHHostFingerprint`, and decoupled monitoring probe UI have been verified via unit tests, CGO `-race`, and live isolated backend Playwright smoke (`59/59`), but live SSH wire handshake + live exporter HTTP probe remain open for a real target host or maintainer acceptance.
2. **Full `modules/business/deploy` Go `-race` Package Run**:
   - Affected deploy security/auto-pin/preview/migration suites passed Windows MinGW64 CGO `-race` with 0 DATA RACE (`43.3s` / `54.1s`), alongside full `cmdb/...`, `opsinit`, and `service` packages. The full legacy `modules/business/deploy` package exceeds local Windows MySQL timeout thresholds and relies on hosted CI `Backend Tests` (Linux MySQL) for full-package `-race` coverage.
3. **Monitoring Target List Pagination (>100 Targets)**:
   - `frontend/src/modules/business/observability/api.ts` (`getMonitoringTargetList`) fetches `page: 1, pageSize: 100` without a backend `hostId` query filter. In tenants with more than 100 monitoring targets, host lookups in `CmdbHostDetail.tsx` and `DeployTaskDetail.tsx` may miss targets beyond page 1. Non-blocking info follow-up once backend `/targets` supports `hostId` filtering.
4. **Maintainer Human Gate & Visual Walkthrough**:
   - Maintainer final walkthrough of password-only CMDB collect (auto-pin + mismatch refresh), Deploy Step 1 lightweight Service/Monitoring checkboxes, and Monitoring/Logs/Alerts deep links across light/dark and 1440/390 viewports remains open; manifest status stays `in-progress`.
