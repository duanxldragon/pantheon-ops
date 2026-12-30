# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: `../pantheon-base/**`, `backend/modules/business/k8s/service/**`, API/permission/table contracts

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 将 OpsInit dashboard 的五类聚合读取改为 owner-module 受控只读 capability。
- Out of Scope: 新 API、权限码、数据库迁移、跨仓库 Base 修改、产品 UI。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 现有 owner module service、`tenant.Scoper`、OpsInit composition root、dashboard contracts、business boundary checker。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 保持现有 dashboard section contract 和访问链路不变。
- Negative / Boundary Cases: owner capability 缺失或查询失败时保持 dashboard fail-open 的既有零计数兼容；多租户请求必须由 owner module 继承 tenant context，不能在 OpsInit 拼接表名或租户 SQL。

## 5. UI 六态与交互锚点

- UI States & Prototype: 不触碰 UI；仅替换后端聚合读取路径，无视觉交付。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: Dashboard section and item contracts remain unchanged; i18n, permissions, and API keys remain unchanged.
- Verification Command: `go test ./modules/business/opsinit ./modules/business/k8s ./modules/business/deploy ./modules/business/filedist ./modules/business/cicd/argocd`、`npm run check:business-boundaries`、`npm run check:boundaries -- --strict`
- Open Questions: none
