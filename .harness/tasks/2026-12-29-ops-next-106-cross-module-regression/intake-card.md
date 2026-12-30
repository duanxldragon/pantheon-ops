# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: `../pantheon-base/**`, `backend/modules/business/k8s/service/**`, `business:service:*`, new business tables

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 用编译期 capability/Reader 契约测试和既有边界 checker 固化跨模块装配方向。
- Out of Scope: 业务行为扩展、数据库迁移、API/权限/i18n 改动、Base 修改。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `backend/modules/business/capability/**` contracts、`check-business-module-boundaries.mjs`、`check-boundaries.mjs`、现有 module-governance checker。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 不新增权限；沿用现有 Reader 的 DataScope/tenant context contracts。
- Negative / Boundary Cases: capability DTO 不得暴露 GORM；CMDB/BizScope/Deploy/K8s 不得直接读取彼此私表；跨模块 reader 为空时保持现有 fail-closed 行为。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（只增加后端契约回归测试与静态边界门禁）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不改 i18n；验证既有导航/overlay 合同不被架构回归改动破坏。
- Verification Command: `go test ./modules/business`, `npm run check:business-boundaries`, `npm run check:boundaries -- --strict`, `npm run test:module-governance`
- Open Questions: none
