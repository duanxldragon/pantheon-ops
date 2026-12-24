# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/business/** 与 frontend/src/modules/business/** 业务实现（只读审查）; backend/modules/system/**; foundation-release.lock.json; docs/reviews/pantheon-ops-module-governance-taskbook.md（只读输入）; 历史归档 evidence; 未跟踪用户任务书 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 任务书 P0-4 CMDB/BizScope 解耦边界、P0-5 K8s/CMDB 解耦边界、P0-7 前后端模块注册一致性、P0-8 配置能力与设置入口边界四份只读审查报告，回答任务书全部设计问题并给出代码证据与阻断条件。
- Out of Scope: 实施任何解耦、迁移、设置入口或前端改造；修改 Base 或新增 Base 专属能力；仅凭目录名或任务书示例推断结论。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 只读取证现有 `capability` 契约、CMDB host model/service/import-export、k8s InitK8sModule/install/sync、前端 ModuleConfig/overlay registry/modules.ts/useLayoutMenu、Base `business_runtime_settings.go`/`system/config/setting` 与 Harness 门禁；不新增脚本。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A（只读审查任务，无新增路由/权限）
- Negative / Boundary Cases: 关闭业务域过滤不得扩大 DataScope 可见范围（会扩大则阻断）；不得把 BizScope 未启用解释为所有数据可见；不得修改产品代码；前端隐藏不构成安全控制。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（只读审查任务，仅分析前端注册与可见性机制）

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: N/A（只读审查任务）
- Verification Command: `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-22-ops-mg-p0-decoupling-boundaries.task.md`；`node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-22-ops-mg-p0-decoupling-boundaries/commands.json`；`node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-22-ops-mg-p0-decoupling-boundaries/review.md`；`node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --check`
- Open Questions: none
