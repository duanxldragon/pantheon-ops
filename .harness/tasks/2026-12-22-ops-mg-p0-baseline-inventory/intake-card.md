# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/business/** 与 frontend/src/modules/business/** 业务实现（只读审查）; backend/modules/system/**; foundation-release.lock.json; docs/reviews/pantheon-ops-module-governance-taskbook.md（只读输入）; 历史归档 evidence; 未跟踪用户任务书 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 任务书 P0-1 仓库与 Foundation 基线报告 + P0-2 从代码取证的 backend/frontend 模块资产清单（区分用户可启停候选与内部支撑目录），只读盘点不改业务代码。
- Out of Scope: 修改任何业务代码、迁移、overlay 生成文件或 Base 文件；用 Base main 代替 foundation-release.lock.json 锁定基线；把目录名直接等同于可启停模块；在 P0-2 得出最终依赖/启停结论（留给 P0-3、P0-4/P0-5 与 ADR）。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 只读取证现有 `business-overlay.json`、`.business-overlay-report.json`、`foundation-release.lock.json`、`docs/PROJECT_INHERITANCE.md`、`scripts/business-overlay/` 检查脚本与 Harness `check-task-packet`/`check-evidence`/`check-review`/`render-task-index` 门禁；不新增脚本或框架。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A（只读盘点任务，无新增路由/权限）
- Negative / Boundary Cases: 不修改产品代码；不把 Base main 当兼容基线；不把内部支撑目录（credential/secrets/metrics/capability/shared/opsinit）列为用户可启停模块；未执行门禁如实记为 not-run 并说明原因。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（只读盘点任务）

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: N/A（只读盘点任务，不新增文案/菜单/权限）
- Verification Command: `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-22-ops-mg-p0-baseline-inventory.task.md`；`node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-22-ops-mg-p0-baseline-inventory/commands.json`；`node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-22-ops-mg-p0-baseline-inventory/review.md`；`node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --check`
- Open Questions: none
