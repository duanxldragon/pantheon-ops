# UX-08/BSL Velero 存储位置归属与管理 — Summary

## Candidate

- Repository: `pantheon-ops`, baseline `26b5f098` + uncommitted working tree
- Foundation: `pantheon-base-v0.19.1` (`7f5cc804`)
- Runtime: real k3s, Velero, MinIO S3 on `115.190.251.143` (`192.168.94.127:9000`, bucket `ops-t19-minio-1128`)

## Decision

The maintainer authorised BSL management on the test host (install/delete of BSL resources). Storage locations are therefore cluster-bound: `biz_velero_storage_location.cluster_id` records the owning cluster, the registry row is written only after the cluster accepted the location, and the default flag is scoped per cluster. The registry-only mode (`clusterId = 0`) remains for legacy rows but no longer masks a failed CRD apply.

## Changes

- Model/DTO: `ClusterID`, `Phase`, `Message`; `GET /backup/locations?clusterId=` filters by cluster.
- `CreateStorageLocation` writes the credential secret (`pantheon-bsl-<name>`, key `cloud`) and the BackupStorageLocation before persisting; `UpdateStorageLocation` re-applies the same spec; `DeleteStorageLocation` removes the CRD first.
- `VeleroClient`: list/update/delete BSL plus `UpsertCredentialSecret`.
- `GetVeleroStatus` counts live BSLs from the cluster and falls back to the registry only when listing fails.
- Import: BSLs created outside the platform (including the stale `default`) are imported with their phase and provider message.
- Frontend: cluster-scoped list, phase/message rendering, create dialog with provider/bucket/endpoint/credentials.

## Verification (live)

| Check                                                                            | Result                                                                                           |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `POST /backup/locations` (provider minio, endpoint `http://192.168.94.127:9000`) | 200, row id 3                                                                                    |
| `kubectl -n velero get bsl pantheon-bsl-verify`                                  | created by the product, `status.phase: Available`, credential `pantheon-bsl-pantheon-bsl-verify` |
| `kubectl -n velero get secret pantheon-bsl-pantheon-bsl-verify`                  | present with the AWS credentials file under key `cloud`                                          |
| `GET /backup/locations?clusterId=1`                                              | 3 rows: two Available, stale SeaweedFS `default` Unavailable with the provider message           |
| `GET /backup/velero/status?clusterId=1`                                          | `storageLocations: 3` (live count)                                                               |
| `go build ./...`, backup package tests                                           | pass                                                                                             |
| Playwright workbench spec                                                        | pass; locations tab shows Available/Unavailable and the create action                            |

## Gaps

- Independent L2 review not obtained.
- No delete/recreate browser journey was run (API delete path is covered by code review only); the verification BSL is intentionally left for maintainer sign-off.
- Provider coverage is MinIO/S3 only; Azure/GCP remain untested.
