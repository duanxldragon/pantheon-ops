# Verification Summary: 2026-12-06-ops-v1-readiness-closure

## Scope Closed

1. **FileDist Large-File Chunked Upload & Pipelined SFTP**:
   - Added 4MB chunked upload endpoints (`POST /business/filedist/files/upload/{init,chunk,complete}`) with tenant + user ownership isolation, SHA256 checksum verification, 2h TTL cleanup, and frontend auto-chunking + upload progress bar (solving >10MB HTTP 413 without modifying `pantheon-base` global `BodySizeLimit`).
   - Enabled SFTP concurrent writes (`UseConcurrentWrites`, `MaxPacketUnchecked(131072)`, `MaxConcurrentRequestsPerFile(64)`, 256KB buffer).
2. **Deploy & K8s Reliability & Error Semantics**:
   - Normalized upstream `prometheus-*.tar.gz` binary path in `renderPrometheusSystemdScript`.
   - Allowed `packageId=0` for self-contained multi-package orchestrated DAG templates.
   - Mapped `business.deploy.package.immutable` to HTTP `409 Conflict` and missing K8s RBAC tenant cluster grants to `400` / `403` (instead of `500`).
   - Added `dashboard=true` summary contract on `/business/k8s/workloads` and `/business/k8s/clusters`.
3. **Deployment & Topology Flowchart Upgrades**:
   - Upgraded `ArgoCDAppDetailDrawer` with a 4-stage **GitOps Delivery Pipeline** on Overview and a 4-layer horizontal SVG **Resource Topology Flowchart** (`ArgoCDResourceFlowGraph`) with Bezier connectors colored by health/sync status, click-to-diff, K8s workload jump, and Tree View toggle.
   - Wired live `TemplateDagCanvas` with per-step runtime status/duration badges and click-to-filter log synchronization into `DeployTaskDetail`.
   - Tuned `K8sSyncCenter` 47-node ECharts force layout (`repulsion: 420`, hover-only edge labels) to eliminate label clutter.
4. **i18n & UI Polish (All 5 Locales)**:
   - Eliminated raw i18n keys (`business.deploy.task.create`, `operations.observability.alerts.menu`, custom CMDB label categories), fixed Observability metrics limit copy (`business.observability.metrics.limit`), added `ingress`/`pvc`/`release` to K8s namespace creation action groups, and synced all 16 new keys across `zh-CN`, `en-US`, `ja-JP`, `ko-KR`, `fr-FR`.

## Evidence Highlights

- **115 Real Host**: 11.6MB `node_exporter` (0.27s chunked upload, 87.1 KB/s pipelined SFTP — 3.5x faster than 25 KB/s baseline), 108.4MB `prometheus` (2.29s, 28 chunks), 174.7MB `jdk-17` (3.55s, 44 chunks), all SHA256 verified.
- **Browser Acceptance (`ops_admin`, 1440×900)**: 10 pages audited with 0 pageErrors, 0 consoleErrors, 0 raw i18n keys, 0px overflow; `cmdb-pages.spec.ts:504` passed.
- **Gates**: `check:shared-drift` (900 shared files, 0 unexpected drift), `check:business-ui-contract --strict` (0 findings), `check:business-overlay` PASS, `check:boundaries` (0 findings), `check:duplication` (0.87%), Vitest 71/71 (495/495), `npm run build` (all 14 prebuild checks PASS), Go tests 5/5 packages PASS.
