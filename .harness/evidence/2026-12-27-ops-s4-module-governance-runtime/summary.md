# 2026-12-27-ops-s4-module-governance-runtime 总结

## 范围

路线图 S4 模块治理运行时验收（MOD-001～012）：模块启停矩阵、禁用后后端保护、重新启用、硬依赖缺失、可选集成关闭、后台任务停止策略、多副本 Worker 语义、配置校验与安全降级、运行时健康诊断、前端状态一致性、自动化测试与验收报告。仅触碰 `business/*`（`backend/modules/business/opsinit`、验收证据/报告/任务包）；未触碰 `pantheon-base`、`backend/modules/system/**`、`foundation-release.lock.json`、已发布迁移与历史归档 evidence。

## 实跑结果

- **真实后端生命周期验收**（`node .tmp/s4-module-lifecycle-e2e.mjs .tmp/s4-module-lifecycle --rebuild`）：全新临时库多轮重启（默认 → 停用 observability → 重启 → 停用 `filedist.cmdb.targets` → 重启 → 重新启用 → 重启）**28/28 checks PASS**（`s4-module-lifecycle-result.json`）。
- **5 模块启停矩阵真实后端验收**（`node .tmp/s4-module-matrix-e2e.mjs`）：`business.bizscope/cicd/filedist/k8s/observability` 全停重启后 API 404、菜单/后台任务/计划排除，核心模块可用；全启重启后全部恢复、后台任务仅注册一次 **51/51 checks PASS**（`s4-module-matrix-result.json`）。
- **Go 包测试**：`modulegovernance` + `opsinit` **PASS**（34 个测试函数，含 `TestObservabilityDesiredEnabledReadsPersistedState`、生命周期 Manager 6 项、扩展生命周期 3 项、集成校验与路由权限/审计/限制测试）。
- **模块治理静态门禁与测试**：`check:module-governance` PASS；`test:module-governance` **8/8 PASS**。
- **前端 modulegovernance 单测**：2 文件 5 用例 **PASS**。
- **verify-slice**：`--infra local --scope modulegovernance` **17/17 步 PASS**（含根检查 9 步、type-check/lint/i18n audit/全量单测/build、后端 CGO `-race`、后端构建、真实后端 Playwright smoke **2/2 PASS（30.8s）**，截图 7 张归档 `ui/`）。

## 发现与修复

1. **P1 缺陷（已修复）**：停用 `business.observability` 并重启时，`opsinit.Init` 仍无条件执行 `bootstrapObservability`，触发 `panic: audit.policy.invalid_registration` 导致后端启动失败（首次 lifecycle 运行失败记录保留在 `s4-module-lifecycle-first-failed.json`）。修复：`observabilityDesiredEnabled` 读取持久化 desired state（缺表/缺行默认启用），仅在启用时执行 bootstrap；补充回归单测 `TestObservabilityDesiredEnabledReadsPersistedState`。修复后重新构建并复跑 lifecycle + matrix 全绿。
2. **环境波动（非产品缺陷）**：`verify-slice` 首次 `frontend:test:unit` 因宿主高负载出现 2 个无关既有单测 5000ms 超时（603/605 通过）；单文件复跑 7/7 PASS，`VITEST_MAX_WORKERS=4` 完整重跑 17/17 PASS。

## 显式 gap

- **MOD-007 多副本 Worker 一致性**：本轮仅单实例真实后端重启验证；当前模块治理状态为实例级配置，无 leader 选举/分布式配置租约（`ADR-003` 已记录）；各后台任务语义按其既有实现区分（CMDB schedule 租约 fencing、K8s sync lease、FileDist `GET_LOCK`；deploy/ArgoCD/Observability 无统一 leader election）。未启动两个真实后端实例并发验证，登记为 open P2 gap，并保留 manifest Human Gate（不引入新分布式协调机制）。
- **MOD-006 真实停机逐任务停止断言**：生命周期停止/回滚/超时/防泄漏由单测覆盖，真实后端完成 4 次优雅停止/重启健康检查，但未逐任务断言 Stop 日志与耗时。
- **独立只读评审**：本轮无独立 Reviewer 子代理可用，采用实现代理验收自查并显式记录 review gap；L2 任务保留该 gap 供维护者收口。

## 结论

MOD-001～012 中 11 项完全通过，MOD-007 登记显式 gap；本轮真实缺陷 1 项已最小修复并回归验证，无未解决 P0/P1 产品缺陷。S4 验收通过。
