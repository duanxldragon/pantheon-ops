# Plan：2026-12-27-ops-s4-module-governance-runtime

## 目标

按路线图 S4（MOD-001～012）对模块治理运行时进行真实验收，形成验收矩阵、真实证据与显式 gap；发现真实缺陷时最小修复并留证。

## 步骤

1. 盘点现有 modulegovernance/opsinit/前端 RouteGuard 实现与单测、历史模块治理任务证据（2026-12-22～24）。
2. 运行 `node .tmp/s4-module-lifecycle-e2e.mjs`：真实后端多轮重启验证——默认启用、停用 `business.observability` 重启后 diagnostics/plan/menu/API/后台任务一致、直接 API 不可用、核心模块仍可用；停用可选集成 `filedist.cmdb.targets` 重启后 plan 警告与稳定错误；重新启用后恢复且后台任务只注册一次。
3. 运行 modulegovernance/opsinit Go 测试、`check:module-governance`、`test:module-governance`、前端 modulegovernance 单测与 `verify-slice --scope modulegovernance`。
4. 逐项映射 MOD-001～012：通过/显式 gap（多副本 Worker 一致性、后台停止策略、诊断恢复建议、前端状态一致性等）。
5. 如发现真实 P0/P1 缺陷：最小修复 + 回归测试，记录到缺陷清单。
6. 编写验收矩阵、S4 报告、任务包证据/评审；更新 STATUS/TASK_INDEX；运行聚焦校验。

## 验收

- MOD-001～012 全部有结论（真实证据或显式 gap）。
- 未触碰禁止边界；凭据不入日志/证据。
- 任务包/证据/评审通过聚焦校验。
