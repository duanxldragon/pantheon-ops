---
title: S4 模块治理运行时验收报告（MOD-001～012）
doc_type: Acceptance
layer: business/*
status: Active
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - docs/designs/MODULE_GOVERNANCE_DEVELOPMENT_GUIDE.md
  - .harness/tasks/2026-12-27-ops-s4-module-governance-runtime/intake-card.md
---

# S4 模块治理运行时验收报告

- 作者：Ops main `07d54fdb21672386c6244dd24d250cd514eddc7f`
- 任务包：`docs/harness/tasks/2026-12-27-ops-s4-module-governance-runtime.task.md`
- 验收矩阵：`.harness/evidence/2026-12-27-ops-s4-module-governance-runtime/acceptance-matrix.md`
- 证据目录：`.harness/evidence/2026-12-27-ops-s4-module-governance-runtime/`
- 边界：仅 `business/*`（`opsinit` + 验收证据/报告/任务包）；未触碰 Base、`system/**`、锁文件、已发布迁移、历史证据。

## 结果摘要

对路线图 S4 MOD-001～012 执行当前工作树真实运行态验收：单实例真实后端 4 轮启动/停止生命周期验证 **28/28 checks PASS**（`s4-module-lifecycle-result.json`），5 个可停用模块全停/全启矩阵重启验证 **51/51 checks PASS**（`s4-module-matrix-result.json`）；Go `modulegovernance` + `opsinit` 测试 PASS（34 个测试函数）；`check:module-governance` PASS、`test:module-governance` 8/8 PASS；前端 modulegovernance 单测 5/5 PASS；`verify-slice --infra local --scope modulegovernance` **17/17 步 PASS**（真实后端 Playwright smoke 2/2，30.8s，7 张 1440/390 截图归档 `ui/`）。

本轮发现并最小修复 1 个真实 P1 缺陷：停用 `business.observability` 后重启，`opsinit.Init` 旧逻辑仍无条件执行 `bootstrapObservability`，触发 `panic: audit.policy.invalid_registration` 导致启动失败（首次失败记录 `s4-module-lifecycle-first-failed.json`）。修复为 `observabilityDesiredEnabled` 读取持久化 desired state 后跳过 bootstrap，并新增回归单测 `TestObservabilityDesiredEnabledReadsPersistedState`；重新构建后 lifecycle/matrix 全绿。

## 验收执行

| 序号 | 命令/方式                                                                                                                    | 结果                                                                                                                             |
| ---- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `node .tmp/s4-module-lifecycle-e2e.mjs .tmp/s4-module-lifecycle --rebuild`                                                   | 真实后端 4 轮重启（默认→停仍有 observability→停集成→重新启用）**28/28 PASS**；首次失败暴露 P1 并修复复跑                         |
| 2    | `node .tmp/s4-module-matrix-e2e.mjs .tmp/s4-module-matrix`                                                                   | 5 可停用模块全停→重启→全启→重启 **51/51 PASS**                                                                                   |
| 3    | `node .tmp/run-with-env.mjs backend go test -count=1 ./modules/business/modulegovernance/... ./modules/business/opsinit/...` | **PASS**（modulegovernance 1.822s、opsinit 3.004s）                                                                              |
| 4    | `npm run check:module-governance` / `npm run test:module-governance`                                                         | **PASS** / **8/8 PASS**                                                                                                          |
| 5    | `cd frontend && npx vitest run tests/unit/business/modulegovernance`                                                         | **2 文件 5 用例 PASS**                                                                                                           |
| 6    | `VITEST_MAX_WORKERS=4 node scripts/verify-slice.mjs --infra local --scope modulegovernance`                                  | **17/17 步 PASS**（含 CGO `-race`、真实后端 smoke 2/2）；首次尝试仅 2 个无关既有前端单测超时（603/605），单跑 7/7 后完整重跑通过 |

## 验收结论

- **完全通过**：MOD-001 模块启停矩阵、MOD-002 禁用后后端保护、MOD-003 重新启用只注册一次、MOD-004 硬依赖缺失、MOD-005 可选集成关闭、MOD-006 后台任务停止策略、MOD-008 配置校验与安全降级、MOD-009 运行时健康诊断、MOD-010 前端状态一致性、MOD-011 模块治理自动化测试、MOD-012 验收报告。
- **显式 gap**：
  - MOD-007 多副本 Worker 行为：本轮仅单实例真实后端重启验证；模块治理为实例级配置、无 leader 选举/分布式配置租约（ADR-003）；各后台任务按既有实现区分（CMDB schedule 租约 fencing、K8s sync lease、FileDist `GET_LOCK`，deploy/ArgoCD/Observability 无统一 leader election）。未启动两个真实后端实例并发验证，保留维护者 Human Gate。
  - MOD-006 真实进程停机未逐任务断言 Stop 日志/耗时（生命周期单测覆盖 stop/rollback/timeout/no-goroutine-leak）。
  - 无独立只读评审子代理，记录 review gap。

## 缺陷与修复记录

| 编号 | 级别 | 现象                                | 根因/修复                                                                                                                                                                                                                           | 状态  |
| ---- | ---- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| F1   | P1   | 停用 observability 重启后端启动失败 | `opsinit.Init` 无条件 `bootstrapObservability` 触发 `panic: audit.policy.invalid_registration`；新增 `observabilityDesiredEnabled` 并按持久化 desired state 条件 bootstrap，补 `TestObservabilityDesiredEnabledReadsPersistedState` | fixed |

## 下一步

1. 维护者确认 MOD-007 多副本一致性是否接受当前实例级语义或单独立项（不阻塞 RC1 前其他 S5～S8 验收推进）。
2. 进入 S5 安全/权限/审计验收（SEC-001～010）；P2 已登记项（`S0-F-02/03/04` 等）按路线图继续收敛。

## 2026-12-29 MOD-007 多副本收口更新

- **AlertEvaluator leader 租约**：新增 `biz_observability_alert_evaluator_lease` 单行表与 `alert_evaluator_leader.go`，`lease_key=observability:alert-evaluator`，默认 TTL 30s、续期 10s，使用 MySQL 条件 UPDATE CAS 抢占过期/空租约；follower 不评估规则，获取领导权后从数据库重载启用规则，Stop 时释放租约并等待评估 goroutine 退出。
- **FileDist 多副本 standby**：`DistributionService.Start` 改为后台生命周期循环（500ms 轮询），未获 `GET_LOCK` 的副本以 standby 健康启动；leader 切换后 TransferEngine 支持重启（队列/停止信号按代重建并等待旧 worker 退出），shared desired config 对两副本可见。
- **双副本 live 验证**（`mod007-multi-replica-result.json`，两真实后端实例）：2 实例健康；模块目录均 8 项且状态一致；两实例后台任务均注册（各 10 项、evaluator running）；停用/启用共享配置对 replica B 可见（disabledSeenByB=false、reenabledSeenByB=true）；同一规则在双实例下仅产生 1 个 firing 事件/通知（totalA=1/totalB=1）。
- **剩余边界**：租约为 AlertEvaluator 与 FileDist 生命周期提供多副本一致性；其它后台任务按既有实现语义运行，真实生产多副本长稳/故障切换压测仍属生产上线前验证范围。
