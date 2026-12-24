# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/business/** 与 frontend/src/modules/business/** 业务实现（只读审查）; backend/modules/system/**; foundation-release.lock.json; docs/reviews/pantheon-ops-module-governance-taskbook.md（只读输入）; 历史归档 evidence; 未跟踪用户任务书 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 任务书 P0-3 模块依赖矩阵与调用证据 + P0-6 模块生命周期与后台任务清单（含 Base Shutdown Hook 顺序），只读追踪真实调用链，不修改产品代码。
- Out of Scope: 实施任何代码改造、解耦或停用后台任务；仅从 opsinit.Init 参数列表推断依赖；修改 Base 或删除现有任务。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 只读取证现有 `capability` 契约、`opsinit` 组合根、`pkg/contracts/lifecycle.go` Shutdown Hook、`observability/alert_evaluator.go`、`k8s/rbac/sync_controller.go`、`k8s/sync/engine.go`、`k8s/backup/reconciler.go`、`filedist/distribution_lifecycle.go`、`cmdb/remote_access.go`、`deploy/deploy.go` 与 Harness 门禁；不新增脚本。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A（只读盘点任务，无新增路由/权限）
- Negative / Boundary Cases: 不改产品代码；数据权限/租户隔离/部门范围过滤标注为不可当普通可选集成；未注册 Shutdown Hook 或使用 context.Background() 的任务如实列出，不掩盖。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（只读盘点任务）

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: N/A（只读盘点任务）
- Verification Command: `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-22-ops-mg-p0-dependency-lifecycle.task.md`；`node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-22-ops-mg-p0-dependency-lifecycle/commands.json`；`node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-22-ops-mg-p0-dependency-lifecycle/review.md`；`node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --check`
- Open Questions: none
