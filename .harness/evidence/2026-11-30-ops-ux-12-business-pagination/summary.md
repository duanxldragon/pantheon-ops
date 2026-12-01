# UX-12 业务列表分页与 Kubernetes 游标 — Summary

## Candidate

- Repository: `pantheon-ops`, baseline `26b5f098` (working tree, uncommitted)
- Foundation lock: `pantheon-base-v0.19.1` (`7f5cc804`); no Base shared source was edited.
- No cluster or database was used. Provider continuation is proven with a client-go fake reactor that honours `limit`/`continue`.

## Behaviour

- **Workload 单类型**：`GET /business/k8s/workloads` binds `limit`/`continue`; the frontend requests 100 per page and appends another page while a token remains.
- **混合类型**：the backend cannot compose three provider cursors, so it intentionally clears the token and the UI labels the loaded count as page-sized, never as the full total.
- **Pod/ConfigMap/Secret**：pod rows inside a workload and cluster-detail ConfigMap/Secret tabs use the same cursor, with duplicate-safe append and a per-resource "load more" action.
- **受限用户空页**：a filtered page with a live token shows an explicit empty-page hint plus the load-more action, so the cursor is not lost just because visibility filtering emptied the page.
- **游标/页码重置**：Workload scope/namespace/kind changes restart from the first page. Alert rules/events reset to page one on filter change; the reset is now derived from the filter signature instead of a `setState` in an effect. Business-scope environment lists and cluster-detail lists restart on scope changes.
- **业务域环境、告警规则、告警事件**：environment list and alert rule/event tables already use server-side page/pageSize with totals.

## Changes

- Added the five pagination labels to runtime locales and v12 bundles: `business.k8s.cluster.loadMore`, `business.k8s.cluster.loadMoreFailed`, `business.k8s.workload.loadMore`, `business.k8s.workload.loadMoreFailed`, `business.k8s.workload.emptyPageHint` (en-US/zh-CN; fr/ja/ko keep their existing partial k8s set and fall back to English).
- Removed the `setState`-in-effect page reset in `AlertCenter`; pages are derived from the active filter signature, fixing a new `react-hooks/set-state-in-effect` error.
- Added `TestListDeploymentsPaginatesBeyondFirstPage` to lock the 100-item page + continuation token behavior.

## Verification

| Check                                                              | Result                                          |
| ------------------------------------------------------------------ | ----------------------------------------------- |
| `go test ./modules/business/k8s/workload/ ./modules/business/k8s/` | pass (0.203s / 0.091s)                          |
| `go build ./...`, `go vet ./modules/business/k8s/...`              | pass                                            |
| `tsc -b`                                                           | pass                                            |
| eslint on changed files                                            | 0 errors; 1 pre-existing warning in AlertCenter |
| i18n hardcode / generated scope                                    | pass                                            |
| locale JSON parse                                                  | pass                                            |

## Gaps

- No browser journey with a real >100-object cluster or a restricted-role empty-page sample in this session; the provider cursor is proven at the backend unit level only.
- Mixed-kind Workload view remains intentionally bounded to the first page; a single-kind selection is the supported path beyond it.
- Namespace listing has no cursor contract (explicitly out of scope).
- No independent L2 review; maintainer visual/functional acceptance open.
