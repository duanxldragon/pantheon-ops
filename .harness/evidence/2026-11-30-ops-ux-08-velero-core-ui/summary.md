# UX-08 Velero 备份、计划与恢复界面 — Summary

## Candidate

- Repository: `pantheon-ops`, baseline `26b5f098` + uncommitted working tree
- Foundation lock: `pantheon-base-v0.19.1` (`7f5cc804`); no Base shared source was edited
- Runtime: real k3s `v1.36.3+k3s1` at `115.190.251.143:6443` (cluster id 1, registered through `POST /business/k8s/clusters`), real Velero in namespace `velero`, real MinIO S3 on the host (`192.168.94.127:9000`)

## Behaviour

- The workbench no longer reads only the platform registry: `POST /business/k8s/backup/sync` imports Backups, Schedules, Restores and BackupStorageLocations from the target cluster, so backups created by Velero itself are visible with the phase Velero reports.
- Providers failures are first-class: the stale `default` BSL (SeaweedFS 18333, no listener) renders `Unavailable` with the Velero validation message, while `ops-t19-minio-1128` and `pantheon-bsl-verify` render `Available`.
- Schedules expose create/edit/pause/resume; Restores expose create-from-backup with PV toggle; Storage locations expose create with provider/bucket/endpoint/credential.
- Critical actions stay behind `business:k8s:backup:create` / `:delete`; the page keeps the existing cluster selector, governance summary and list-page shell.

## Changes

- `backend/.../backup/velero_client.go`: list schedules/restores/BSLs, replace schedule spec, update/delete BSL, upsert the credentials secret. Also fixed a real defect found by live acceptance: Velero names the field `spec.paused`, not `spec.suspend`; the old key was silently pruned by the CRD schema, so pause/resume never reached the cluster.
- `backend/.../backup/velero_sync.go`: transactional CRD import with one preload per kind (a 160-backup cluster syncs in a couple of seconds instead of timing out).
- `backend/.../backup/backup_service.go` / `backup_handler.go` / `backup_dto.go` / `backup_model.go`: cluster-bound BSL (`cluster_id`, `phase`, `message`), provider-first CRD apply, live BSL count in the Velero status.
- `backend/.../k8s/permission_routes.go`: `POST /backup/sync` and the `PUT` schedule/location routes are mapped to the backup create permission.
- `frontend/.../k8s/backup/BackupList.tsx` + `api.ts`: sync action, schedule editor, restore dialog, storage-location dialog, provider phase/message, live counters; runtime and v12 locale keys for zh-CN/en-US.
- New smoke spec `frontend/tests/smoke/business/k8s/backup-workbench.spec.ts` drives the live page (no API mocks).

## Verification

| Check                                                            | Result                                                                                                                              |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `go build ./...`                                                 | pass                                                                                                                                |
| `go test -count=1 ./modules/business/k8s/backup/`                | pass                                                                                                                                |
| `POST /business/k8s/backup/sync?clusterId=1` on the live cluster | 200, imported 160 backups / 2 schedules / 1 restore / 3 locations                                                                   |
| `GET /business/k8s/backup/locations?clusterId=1`                 | `pantheon-bsl-verify` and `ops-t19-minio-1128` = Available, stale `default` = Unavailable with provider message                     |
| `kubectl -n velero get bsl pantheon-bsl-verify`                  | phase Available, credential secret referenced                                                                                       |
| Backup → restore loop through the product API                    | backup `pantheon-verify-backup` Completed; restore `pantheon-verify-restore` Completed, namespace `pantheon-restore-verify` created |
| `tsc -b`, eslint (page, api, spec)                               | pass                                                                                                                                |
| Playwright `backup-workbench.spec.ts` against the live backend   | 1 passed (27.4s)                                                                                                                    |
| Screenshots                                                      | 1440×900 backups/schedules/locations, 390×844 workbench                                                                             |

## Gaps

- Independent L2 review was not obtained; `review.md` records a findings-first self-review and this gap.
- Rendering evidence is light theme only (dark theme not captured this round).
- No restricted-role browser journey was run; permission keys are asserted from the route map and existing role tests only.
- Cleanup of the verification CRDs (schedule/BSL/backup/restore/namespace) is listed in `review.md` as follow-up; they were created by the product on the test cluster.
