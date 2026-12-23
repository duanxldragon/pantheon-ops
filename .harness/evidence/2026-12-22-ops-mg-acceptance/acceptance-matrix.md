# 模块治理验收矩阵（2026-12-22-ops-mg-acceptance）

同候选：`feat/ops-cmdb-phase4-agent` 工作树脏，consumer main `0e10578806b85f44d4d976fb4868be2af2b5b68f`，foundation `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`，VERSION `0.26.5`。收尾更新 2026-12-23。

| 任务书条目                                        | 结论                      | 证据 / 备注                                                                                                                                             |
| ------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0-1 基线盘点                                     | 通过                      | `docs/architecture/module-governance/repository-baseline.md`、`module-inventory.md`                                                                     |
| P0-2 生命周期盘点                                 | 通过                      | `module-lifecycle-inventory.md`                                                                                                                         |
| P0-3 依赖矩阵                                     | 通过                      | `module-dependency-matrix.md`                                                                                                                           |
| P0-4 CMDB/BizScope 边界                           | 通过                      | `cmdb-bizscope-decoupling.md`                                                                                                                           |
| P0-5 K8s/CMDB 边界                                | 通过                      | `k8s-cmdb-decoupling.md`                                                                                                                                |
| P0-6 前后端注册盘点                               | 通过                      | `frontend-backend-module-registration.md`；3 个 CMDB 组件键已补齐                                                                                       |
| P0-7 设置边界                                     | 通过                      | `settings-boundary.md`                                                                                                                                  |
| P0-8 ADR-001~004                                  | 通过                      | `ADR-001`~`ADR-004`、`recommended-sequence-and-risks.md`                                                                                                |
| P1 模块治理模型/API/存储/迁移                     | 通过                      | `modulegovernance` 测试通过；000061 双副本 + overlay 登记                                                                                               |
| P1 设置入口页面/五语言/权限/菜单/组件注册         | 通过                      | type-check/menu-contract/i18n-hardcode/build/vitest + Playwright smoke 2/2 + 1440/390/暗色 7 张截图（`2026-12-22-ops-mg-p1-settings-entry/ui/`）        |
| P1 组合根/生命周期/诊断                           | 通过                      | `module_plan_test.go`（含隐藏菜单测试）、`background_lifecycle_test.go`、`opsinit` 测试；`hideDisabledModuleMenus` 返回错误并启动 panic                 |
| P1 CMDB 与 BizScope 解耦                          | 通过                      | `cmdb_bizscope_decoupling_test.go`、`capability_test.go`、前端集成映射单测                                                                              |
| P2 K8s 与 CMDB 解耦                               | 通过                      | `k8s/...` 与 `opsinit` 测试；featureStatus vitest/build                                                                                                 |
| P2 模块依赖治理                                   | 通过（含外部 Redis 失败） | service/deploy/filedist/opsinit 通过；observability 仅既有 Redis 26316 测试失败                                                                         |
| P3 静态检查与开发规范                             | 通过                      | checker 实仓 PASS；`test:module-governance` 8/8 PASS（新增 routeGuardState 映射与 opsinit 隐藏调用校验）                                                |
| 前端路由守卫（停用模块旧 URL）                    | 通过                      | `routeGuard.tsx`/`routeGuardRegistry.ts`/`routeGuardState.ts`；空菜单树完成后显示 PageForbidden；`routeGuardState.test.ts` 2 用例                       |
| §11.1 单元测试                                    | 通过（定向）              | 新增后端/前端单测与 `go build ./...` 通过；全量 `go test -race ./...` 受本机 TSan error 87 限制，由 `verify:slice` 的 modulegovernance CGO `-race` 覆盖 |
| §11.2 后端集成场景                                | 通过（本地）              | MySQL 测试与 19 步 `verify:slice --scope modulegovernance` 通过                                                                                         |
| §11.3 生命周期测试                                | 通过（非 race）           | Start/失败回滚/Stop 幂等/超时/逆序/goroutine 泄漏测试；menu hide 启动测试                                                                               |
| §11.4 前端测试                                    | 通过                      | type-check/eslint/vitest/build/menu-contract/i18n-hardcode + Playwright smoke 2/2（1440/390）                                                           |
| §11.5 质量门禁                                    | 通过（本地）              | `check:business-foundation`、`check:module-governance`、`check:harness-evidence`、`check-review --strict` 已复跑                                        |
| §14 架构/模块治理/解耦/生命周期/平台集成/工程质量 | 通过（显式 gap 已登记）   | 见 `commands.json` `knownGaps`；最终收尾编辑后的 `verify:slice` 复跑待补                                                                                |

## 残留 gap（汇总）

1. 收尾编辑（录屏主机授权、WinRM HTTPS 校验、routeGuard 空菜单、启动隐藏菜单错误返回）后的完整 `verify:slice --scope cmdb` / `modulegovernance` 复跑待补；定向 Go 测试与前端 type-check/单测已重跑通过。
2. 外部环境：observability 既有测试依赖 `127.0.0.1:26316` Redis，当前不可达。
3. 架构残留：`k8s/sync` VMProbeAdapter 仍直接读写 `biz_cmdb_host`（集成关闭 fail-closed）；Filedist 直接 import cmdb 目标选择类型；K8s rbac/sync Start 仍用 `context.Background()`（已有 Stop hook）。
4. CI workflow 未修改（门禁策略变更属维护者触点）。
5. 收尾修复后的独立只读 Reviewer 再评审回执待补（Agent 工具不可用；修复已由新增单测覆盖）。
