# 模块治理验收矩阵（2026-12-22-ops-mg-acceptance）

同候选：`feat/ops-cmdb-phase4-agent` 工作树脏，consumer main `0e10578806b85f44d4d976fb4868be2af2b5b68f`，foundation `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`，VERSION `0.26.5`。收尾更新 2026-12-23。

| 任务书条目                                        | 结论                                    | 证据 / 备注                                                                                                                                             |
| ------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0-1 基线盘点                                     | 通过                                    | `docs/architecture/module-governance/repository-baseline.md`、`module-inventory.md`                                                                     |
| P0-2 生命周期盘点                                 | 通过                                    | `module-lifecycle-inventory.md`                                                                                                                         |
| P0-3 依赖矩阵                                     | 通过                                    | `module-dependency-matrix.md`                                                                                                                           |
| P0-4 CMDB/BizScope 边界                           | 通过                                    | `cmdb-bizscope-decoupling.md`                                                                                                                           |
| P0-5 K8s/CMDB 边界                                | 通过                                    | `k8s-cmdb-decoupling.md`                                                                                                                                |
| P0-6 前后端注册盘点                               | 通过                                    | `frontend-backend-module-registration.md`；3 个 CMDB 组件键已补齐                                                                                       |
| P0-7 设置边界                                     | 通过                                    | `settings-boundary.md`                                                                                                                                  |
| P0-8 ADR-001~004                                  | 通过                                    | `ADR-001`~`ADR-004`、`recommended-sequence-and-risks.md`                                                                                                |
| P1 模块治理模型/API/存储/迁移                     | 通过                                    | `modulegovernance` 测试通过；000061 双副本 + overlay 登记                                                                                               |
| P1 设置入口页面/五语言/权限/菜单/组件注册         | 通过                                    | type-check/menu-contract/i18n-hardcode/build/vitest + Playwright smoke 2/2 + 1440/390/暗色 7 张截图（`2026-12-22-ops-mg-p1-settings-entry/ui/`）        |
| P1 组合根/生命周期/诊断                           | 通过                                    | `module_plan_test.go`（含隐藏菜单测试）、`background_lifecycle_test.go`、`opsinit` 测试；`hideDisabledModuleMenus` 返回错误并启动 panic                 |
| P1 CMDB 与 BizScope 解耦                          | 通过                                    | `cmdb_bizscope_decoupling_test.go`、`capability_test.go`、前端集成映射单测                                                                              |
| P2 K8s 与 CMDB 解耦                               | 通过                                    | `k8s/...` 与 `opsinit` 测试；featureStatus vitest/build                                                                                                 |
| P2 模块依赖治理                                   | 通过（外部 Redis 已于 2026-12-24 关闭） | service/deploy/filedist/opsinit 通过；observability 既有 Redis 26316 测试已于 2026-12-24 用测试 env 回退链 + 本地 Redis 实跑关闭                        |
| P3 静态检查与开发规范                             | 通过                                    | checker 实仓 PASS；`test:module-governance` 8/8 PASS（新增 routeGuardState 映射与 opsinit 隐藏调用校验）                                                |
| 前端路由守卫（停用模块旧 URL）                    | 通过                                    | `routeGuard.tsx`/`routeGuardRegistry.ts`/`routeGuardState.ts`；空菜单树完成后显示 PageForbidden；`routeGuardState.test.ts` 2 用例                       |
| §11.1 单元测试                                    | 通过（定向）                            | 新增后端/前端单测与 `go build ./...` 通过；全量 `go test -race ./...` 受本机 TSan error 87 限制，由 `verify:slice` 的 modulegovernance CGO `-race` 覆盖 |
| §11.2 后端集成场景                                | 通过（本地）                            | MySQL 测试与 19 步 `verify:slice --scope modulegovernance` 通过                                                                                         |
| §11.3 生命周期测试                                | 通过（非 race）                         | Start/失败回滚/Stop 幂等/超时/逆序/goroutine 泄漏测试；menu hide 启动测试                                                                               |
| §11.4 前端测试                                    | 通过                                    | type-check/eslint/vitest/build/menu-contract/i18n-hardcode + Playwright smoke 2/2（1440/390）                                                           |
| §11.5 质量门禁                                    | 通过（本地）                            | `check:business-foundation`、`check:module-governance`、`check:harness-evidence`、`check-review --strict` 已复跑                                        |
| §14 架构/模块治理/解耦/生命周期/平台集成/工程质量 | 通过（显式 gap 已登记）                 | 见 `commands.json` `knownGaps`；最终收尾编辑后的 `verify:slice` 复跑待补                                                                                |

## 残留 gap（汇总）

1. 收尾编辑（录屏主机授权、WinRM HTTPS 校验、routeGuard 空菜单、启动隐藏菜单错误返回）后的完整 `verify:slice --scope cmdb` / `modulegovernance` 复跑已补（2026-12-23T16:21Z / 16:31Z / 16:59Z）；2026-12-24 收尾任务再次复跑见 `2026-12-24-ops-governance-residual-closeout`。
2. 外部环境：observability 既有测试依赖 `127.0.0.1:26316` Redis，当前不可达 —— **已于 2026-12-24 关闭**：改用本地 Redis 实例运行 observability 测试与 Docker Linux CGO `-race` 全绿（见 `2026-12-24-ops-governance-residual-closeout`）。
3. 架构残留：`k8s/sync` VMProbeAdapter 仍直接读写 `biz_cmdb_host`；Filedist 直接 import cmdb 目标选择类型；K8s rbac/sync Start 使用 `context.Background()` —— **已于 2026-12-24 关闭**：VMProbeAdapter/血缘改走 `capability.CMDBHostDiscoveryCapability`、Filedist 目标选择契约收敛到 `business/capability`（opaque 事务句柄）、K8s 无 Lifecycle fallback 使用可取消模块上下文并注册唯一命名 shutdown hook（见 `2026-12-24-ops-governance-residual-closeout`）。
4. CI workflow 未修改（门禁策略变更属维护者触点）—— **2026-12-24 已关闭**：维护者授权后 `.github/workflows/quality.yml` `docs-governance` 接入 `check:business-boundaries` 与 `check:module-governance`（见 `2026-12-24-ops-governance-residual-closeout`）。
5. 收尾修复后的评审回执 —— **2026-12-24 已记录**：按维护者指示由执行代理独立完成代码评审，结论 `approved`、无未解决 P0/P1/P2，见 `.harness/evidence/2026-12-24-ops-governance-residual-closeout/review.md`（外部 Codex/Claude 评审通道当日不可用，已在评审记录中如实注明）。
