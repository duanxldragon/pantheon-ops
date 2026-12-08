# Runtime & Live 115 SSH Verification Status: 2026-12-07-ops-golden-path-closure

- **Candidate**: `HEAD` `19bc268d` (including PR #250 `2a02843a` + PR #253 `5ec9da49`; foundation `pantheon-base-v0.20.0` / `f33b38d67e5aedb1784c292441579bbd1b62543d`)
- **Backend Binary SHA256**: `8D54364D9CC19C65CB1AD64F4C93B6B076DCC2DBAE4FDFA98A952BBBE1A5285E`
- **Date**: `2026-12-08`

## 1. Closed Gaps (Previously Open)

1. **Real Isolated Linux SSH Target Host + Live Exporter Probe End-to-End Execution (CLOSED)**:
   - Root cause of earlier SSH handshake hang on `115.190.***.143` was confirmed to be target VM overload (1,015 leftover `accept-real-schedule` 5-minute Velero Backup CRDs + 5 leftover test namespaces on a 3.8 GiB RAM no-swap node). After host reboot and k3s cleanup (~2.1 GiB freed, core `kube-system`/`argocd`/`pantheon-obs`/`velero` `1/1 Running`), direct wire SSH (`:22`) and live Prometheus metrics (`:9090/metrics`) responded cleanly.
   - Full isolated Playwright + real SSH suite (`pantheon_ops_live115_20261207` + backend `:18084` + Vite `:15174`, logged in as department-scoped minimum deploy operator `live_deploy_op`) verified:
     - **A1 & A2 (Password/Credential-Only Collect, Auto-Pin, Mismatch Rejection & Default Credential Inheritance)**:
       - Managed credential CMDB SSH collect with empty fingerprint automatically pinned genuine host key `SHA256:i62Swok2N3hS3DRV0QIAiGh4Eai9x6BGK56r1JY/5/A`, persisted `defaultCredentialRefId=1`, and collected live hardware (`Ubuntu 24.04 LTS`, 4 CPU, 3.8 GiB RAM, 40 GiB disk).
       - Pinned fingerprint mismatch (`SHA256:AAA...`) strictly rejected SSH connection with `cmdbhost.ssh_host_key_mismatch`, and re-pinned genuine key only after explicit UI trust checkbox confirmation.
       - Deploy Workbench Step 2 automatically inherited `defaultCredentialRefId=1` and pinned `SHA256:i62Swok2...` with zero manual fingerprint entry.
     - **A3 (Lightweight Service Instance Creation + Decoupled Prometheus HTTP-SD Live Probe)**:
       - Step 1 created & linked VM service instance (`pantheon-live-probe-svc`, `serviceId=1, instanceId=1`), executed real SSH install on 115 (`task #1` `status=success`, remote file verified), registered `115.190.***.143:9090/metrics` into `/api/v1/business/observability/targets/http-sd`, and passed live wire HTTP probe (`healthStatus=up`, UI badge `已纳管 · 探活正常`).
       - Second real SSH deploy (`task #2`) targeting externally filtered port `:9100/metrics` reached `status=success` while independent monitoring bar showed `已纳管 · 探活待就绪`, proving strict decoupling between deploy terminal state and exporter probe status.
     - **A4 (Post-Deploy CMDB Host View & Monitoring/Logs/Alerts Deep Links)**:
       - Returned to `/business/cmdb/host/1` verifying `pantheon-live-probe 1.2.0`, `pantheon-live-probe-svc`, and `:9090/metrics · up`; navigated deep links to `/business/observability/monitoring?host=ops-115-live&ip=...`, `/business/observability/logs?keyword=ops-115-live`, and `/business/observability/alerts?keyword=ops-115-live` across `1440x900` light and `390x844` dark (`0px` overflow, `0` console/page errors, `0` raw i18n keys).
   - Full sanitized receipt and 20+ operation-log audit records (`0` secret plaintext) saved in [live-115-ssh-receipt.json](./live-115-ssh-receipt.json); 13 live screenshots saved in `../screenshots/`; temporary DB and remote `/tmp/pantheon-live-accept` cleaned.
2. **Full `modules/business/deploy` Go `-race` (CLOSED)**: Passed in hosted GitHub CI `Backend Tests` (Linux MySQL `-race`).
3. **Monitoring Target List Pagination (`>100` targets) & CodeQL Alert #88 (CLOSED)**: Closed in PR #253 (`5ec9da49`).

## 2. Remaining Explicit Gap

- None. Maintainer Human Gate sign-off completed on 2026-12-08; manifest status transitioned to `completed`.
