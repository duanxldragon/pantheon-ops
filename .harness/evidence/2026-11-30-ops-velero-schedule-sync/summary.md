# UX-08/Schedule Velero 计划编辑与 CRD 一致性 — Summary

## Candidate

- Repository: `pantheon-ops`, baseline `26b5f098` + uncommitted working tree
- Foundation: `pantheon-base-v0.19.1` (`7f5cc804`)
- Runtime: real k3s `v1.36.3+k3s1` (`115.190.251.143:6443`), Velero in namespace `velero`, BSL `ops-t19-minio-1128` Available

## Root cause

`UpdateSchedule` only wrote the registry row. The CRD kept whatever it had, so the UI and the cluster disagreed; the only remote write was the suspend flag, and that one used the wrong field name (`spec.suspend`, pruned by the CRD schema — Velero uses `spec.paused`).

## Changes

- `VeleroClient.ReplaceScheduleSpec` creates or replaces the live Schedule spec.
- `BackupService.UpdateSchedule`: provider first (replace spec, move the CRD on rename with rollback), registry second.
- `scheduleCRDSpec` always carries `paused`; the sync importer reads `spec.paused`.
- Frontend: schedule editor in the Velero workbench (`BackupList.tsx`), create/edit/pause/resume wired to the existing endpoints.

## Verification (live)

| Check                                                           | Result                                                                             |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `POST /backup/schedules` (live cluster)                         | 200, CRD `pantheon-sched-verify` created                                           |
| `PUT /backup/schedules/2` (cron `*/10`, ttl 48h, enabled=false) | 200; `kubectl` shows `schedule: */10 * * * *`, `ttl: 48h`, `paused: true`          |
| `POST /backup/schedules/2/resume` then `/pause`                 | `paused` false then true on the cluster                                            |
| `go test -count=1 ./modules/business/k8s/backup/`               | pass (workflow test updated to `spec.paused`)                                      |
| `go build ./...`                                                | pass                                                                               |
| Playwright workbench spec                                       | pass; schedule tab shows live rows and the edit dialog opens with the current cron |
| `tsc -b`, eslint                                                | pass                                                                               |

## Gaps

- Independent L2 review not obtained (self-review recorded in the UX-08 review).
- Rename rollback deletes the new CRD when moving the old one fails; there is no automated test for that branch, only the live happy path.
- Verification schedule `pantheon-sched-verify` is still on the test cluster for the maintainer walkthrough.
