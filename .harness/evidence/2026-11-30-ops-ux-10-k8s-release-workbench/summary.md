# UX-10 Kubernetes 发布预览与 rollout 工作台 — Summary

## Candidate

- `pantheon-ops`, baseline `26b5f098` + uncommitted working tree; foundation `pantheon-base-v0.19.1` (`7f5cc804`).
- Backend verified with a client-go fake and real MySQL; UI verified by type-check/lint. Browser acceptance is deferred to the unified functional acceptance round agreed with the maintainer.

## Behaviour

- **预览后再确认**：`POST /releases/preview` reads the live workload (image, desired/available/ready replicas, generation, revision, conditions) and returns `previewHash`; the confirmation step posts the same payload with `expectedPreviewHash`.
- **冲突处理**：if the workload changed between preview and confirm, create returns 409 `release.preview_stale` and nothing is persisted; the UI returns to the edit step with an explicit banner.
- **风险提示**：unchanged target image and degraded replica counts are surfaced as warnings in the confirmation view.
- **rollout 观测**：a drawer separates the immutable intent (target image/generation/revision/status) from the observed cluster state (observed generation/revision, desired/updated/available/ready, condition summary, failure message, last reconcile) and can refresh the observation.
- **Helm 边界**：the preview explains that only the container image changes; charts, replicas and strategy stay untouched.

## Changes

- `backend/.../k8s/release/release_preview.go` (new): read-only preview, hash, stale-preview guard.
- `release_dto.go` / `release_service.go` / `release_handler.go`: `expectedPreviewHash`, 409 mapping, `POST /releases/preview`.
- `k8s/permission_routes.go`: preview route mapped to `business:k8s:release:create`.
- `frontend/.../release/ReleaseList.tsx`: two-step preview modal, rollout drawer, reconcile action; fixed the `success` vs `succeeded` status mismatch that hid rollback.
- `api.ts`: `previewK8sRelease`, preview type, payload hash field.
- Locale keys in zh-CN/en-US runtime resources and v12 bundles.

## Verification

| Check                                                           | Result                                                                                               |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `go build ./...`                                                | pass                                                                                                 |
| `go test -count=1 ./modules/business/k8s/release/` (real MySQL) | pass 4.656s, incl. `TestPreviewReleaseReportsIntentWithoutApplying`, `TestCreateRejectsStalePreview` |
| `tsc -b`                                                        | pass                                                                                                 |
| eslint (page, api)                                              | 0 findings                                                                                           |

## Gaps

- Browser journey for preview → confirm → rollout drawer is not executed yet (unified acceptance).
- No independent L2 review; dark theme/390px rendering pending.
