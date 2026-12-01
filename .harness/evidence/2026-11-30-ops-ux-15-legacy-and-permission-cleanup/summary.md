# UX-15 遗留业务组件和未接线权限键清理 — Summary

## Candidate

- Repository: `pantheon-ops`, baseline `26b5f098` (working tree, uncommitted)
- Foundation lock: `pantheon-base-v0.19.1` (`7f5cc804`); no Base shared source was edited.
- No runtime service was required. Verification is static contract + compile/test only.

## Consumer audit (每项结论)

| 候选                                                              | 结论                                                                                                       | 处置                   |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------- |
| `frontend/src/modules/business/service/ServiceList.tsx`           | 无 import、无路由、无 registry（服务模块路由只指向 `ServiceCatalog`）                                      | 删除                   |
| `frontend/src/modules/business/observability/AlertManagement.tsx` | 无 import、无路由；英文硬编码，能力已被 `AlertCenter`（规则/事件/渠道）与 `MonitoringCenter`（数据源）替代 | 删除                   |
| `business/observability/AlertRuleList`                            | 仅在 overlay、前端 registry、后端 registry 各出现一次；无路由/菜单/动态消费者                              | 删除页面与三处注册     |
| `business/observability/AlertRecordList`                          | 同上；事件列表已由 `AlertCenter` 事件页签承载                                                              | 删除页面与三处注册     |
| `business/observability/MetricSourceList`                         | 同上；监控目标/数据源已由 `MonitoringCenter` 承载                                                          | 删除页面与三处注册     |
| `business:k8s:workload:update`                                    | 仅 seed 行 + 前端权限声明 + i18n 标签；无路由绑定、无 handler、无 UI gating（工作负载改配 API 不存在）     | 从 seed 与前端声明移除 |
| `business:k8s:configmap:update`                                   | 同上（ConfigMap 仅 create/delete 路由）                                                                    | 从 seed 与前端声明移除 |
| `business:k8s:secret:update`                                      | 同上（Secret 仅 create/delete 路由）                                                                       | 从 seed 与前端声明移除 |
| `business:k8s:ingress:create`                                     | 同上（Ingress 仅 sync/delete 路由）                                                                        | 从 seed 与前端声明移除 |
| `business:k8s:storage:create`                                     | 同上（存储仅 sync/delete 路由）                                                                            | 从 seed 与前端声明移除 |

## Changes

- 删除 5 个无消费者页面。
- `business-overlay.json` `components`、`frontend/src/core/router/businessOverlayComponentRegistry.ts`、`backend/modules/system/iam/menu/business_overlay_component_registry.go` 同步移除三个观测旧注册（31 → 28 个组件键）。
- `backend/modules/business/k8s/k8s_seed.go` 移除 5 个未接线 `F` 型权限行；`frontend/src/modules/business/k8s/index.ts` 权限清单同步移除。
- 保留上述 5 个权限的 i18n 标签与常量：已升级库中的历史 menu 行不会渲染成原始 key，升级后仍可读；新库不再生成这些永远无路由可绑定的行。

## Verification

| Check                                                      | Result                                                              |
| ---------------------------------------------------------- | ------------------------------------------------------------------- |
| consumer grep（改动前）                                    | 三个观测页面仅有注册项；两个页面零消费者                            |
| `node scripts/business-overlay/check-business-overlay.mjs` | OK（53 declared paths，重建树一致）                                 |
| `node scripts/check-business-module-boundaries.mjs`        | passed                                                              |
| `node scripts/check-menu-contract.mjs`（frontend）         | passed — 46 menus / 56 routes / 245 permissions / 52 component keys |
| `go build ./...`、`go vet ./modules/business/k8s/...`      | passed                                                              |
| `go test -count=1 ./modules/business/k8s/`                 | ok 0.081s                                                           |
| `node node_modules/typescript/bin/tsc -b`                  | passed                                                              |
| `eslint` 变更文件                                          | 0 findings                                                          |
| 改后 consumer grep                                         | 0 引用                                                              |

## Gaps

- 无独立 L2 评审（findings-first 自评审见 `review.md`）。
- 未连接真实数据库执行 seed 升级样本：升级语义依据 `ensureMenuSeed` 只做 upsert 的现有实现，历史行保留、新库不生成；未在隔离库实测旧库升级后的菜单渲染。
- 历史文档（`docs/reviews/pantheon-ops独立评审与外部报告核实-2026-11-20.md`）仍引用 `AlertManagement.tsx`；按“历史评审原件不改写”约定只在本文记录其已删除。
- 维护者视觉/功能终验开放（本次无 UI 行为变化，仅删除不可达页面）。
