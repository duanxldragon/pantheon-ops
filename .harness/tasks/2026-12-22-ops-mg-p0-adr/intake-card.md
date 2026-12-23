# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/business/** 与 frontend/src/modules/business/** 业务实现（只读决策）; backend/modules/system/**; foundation-release.lock.json; docs/reviews/pantheon-ops-module-governance-taskbook.md（只读输入）; 历史归档 evidence; 未跟踪用户任务书 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 任务书 P0-9 ADR-001 模块启停、ADR-002 模块集成、ADR-003 组合根、ADR-004 设置与作用域，以及推荐实施顺序与风险清单，作为 P1 代码改造的唯一准入依据。
- Out of Scope: 开始任何 P1 代码改造、迁移或权限变更；在缺少 P0 代码证据时拍板；修改任务书原文或 Base 文件。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: P0-1~P0-8 报告与代码证据、任务书 §2/§10/§12/§13 硬约束、现有 capability 契约与 Base 契约；不引入新框架或新依赖。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A（决策文档任务，无新增路由/权限；ADR 中定义治理权限候选 key 供 P1-7 落地）
- Negative / Boundary Cases: 不得复用 Base system/dynamicmodule 做 Ops 业务启停；不得把停用实现为删表/删数据/删源码；不得把 BizScope 未启用解释为所有数据可见；敏感信息不进 Catalog/普通设置。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（决策文档任务；ADR-001/002/004 定义后续设置入口交互要求）

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: N/A（决策文档任务；ADR 记录后续 P1 需同步的权限/菜单/错误 key/i18n 范围）
- Verification Command: `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-22-ops-mg-p0-adr.task.md`；`node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-22-ops-mg-p0-adr/commands.json`；`node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-22-ops-mg-p0-adr/review.md`；`node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --check`
- Open Questions: none
