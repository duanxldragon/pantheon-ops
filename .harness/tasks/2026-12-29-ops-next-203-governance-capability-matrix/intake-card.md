# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: governance / business/*
- Risk Tier: L2
- Do Not Touch: `../pantheon-base/**`, `backend/modules/business/k8s/service/**`, API/permission/table contracts

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 更新 Ops 模块治理当前状态勘误，并新增 capability owner/消费者/租户/错误/兼容矩阵。
- Out of Scope: 代码行为、API、权限码、数据库迁移、跨仓库 Base 修改、UI。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 现有模块治理文档、`business/capability/capability.go`、NEXT-201/NEXT-202 evidence、文档 frontmatter 和 task packet checker。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 文档只记录现有权限/租户合同，不修改权限或路由。
- Negative / Boundary Cases: capability 缺失、租户上下文丢失、错误/取消/幂等语义未登记的接口不得标为稳定合同；历史快照与当前 HEAD 必须区分。

## 5. UI 六态与交互锚点

- UI States & Prototype: 不触碰 UI；无视觉交付。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: Documentation-only contract synchronization; existing i18n, permissions, and API contracts remain unchanged.
- Verification Command: `check-task-packet`（当前任务包）、`check-doc-frontmatter`、`npm run check:business-boundaries`、`npm run check:boundaries -- --strict`、`npm run test:module-governance`
- Open Questions: none
