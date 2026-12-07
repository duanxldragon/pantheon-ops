# Runtime & Verification Gaps: 2026-12-07-ops-golden-path-closure

1. **Real Isolated SSH Target Host End-to-End Execution (Environmental Proxy Blocker)**:
   - Local acceptance credentials for an isolated Linux SSH target host are configured in gitignored `pantheon-ops/.env.local`.
   - Probing the target host from this Windows machine showed traffic routing through a local TUN proxy virtual interface (`198.18.0.1`), producing a 3ms local TCP ACK followed by stalled SSH handshake / `:9100` HTTP timeout.
   - This live probe exposed and led to fixing a real production bug (`cmdb/host/host_service.go` bare `ssh.Dial` replaced with `dialSSHWithTimeout` + `TestDialSSHWithTimeoutBoundsHangingHandshake`).
   - Controlled first-connect auto-pinning (`collectHostKeyCallback`, `deployAutoPinHostKeyCallback`), pinned mismatch rejection, `PINNED_PER_HOST` multi-host fail-closed re-entry, tenant-scoped `RecordSSHHostFingerprint`, and decoupled monitoring probe UI have been verified via unit tests, CGO `-race`, hosted Linux MySQL `-race`, and live isolated backend Playwright smoke (`59/59`), while live wire SSH + live `:9100` exporter probe remain open until the target IP is bypassed (`DIRECT`) on the local proxy.
2. **Closed Gaps (Previously Open)**:
   - **Full `modules/business/deploy` Go `-race`**: Closed by hosted GitHub CI `Backend Tests` (Linux MySQL `-race` passed across `modules/business/...`).
   - **Monitoring Target List Pagination (`>100` targets)**: Closed by adding `hostId` filtering to backend `TargetListQuery`/`ListTargets` and passing `hostId` from `CmdbHostDetail.tsx` and `DeployTaskDetail.tsx`.
   - **CodeQL Alert #88 (`js/double-escaping`)**: Closed via single-pass `escapePromQLRegexLiteral` + regression test.
3. **Maintainer Human Gate & Visual Walkthrough**:
   - Maintainer final walkthrough of password-only CMDB collect (auto-pin + mismatch refresh), Deploy Step 1 lightweight Service/Monitoring checkboxes, and Monitoring/Logs/Alerts deep links across light/dark and 1440/390 viewports remains open; manifest status stays `in-progress`.
