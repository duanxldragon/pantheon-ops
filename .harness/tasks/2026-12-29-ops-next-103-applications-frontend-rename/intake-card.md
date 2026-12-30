# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: `../pantheon-base/**`, `backend/modules/business/k8s/service/**`, `business:service:*`, `/business/service`, 数据库表名

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 将前端业务模块目录与导出身份从 Service 迁移为 Applications，更新 Overlay 注册，保留旧页面路径与权限合同。
- Out of Scope: 模块治理 ID、集成 ID、菜单目录 M 节点、后端 API group、权限 key、i18n key 批量迁移。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `defineModule`、现有 ServiceCatalog 页面、Overlay registry、前端 smoke/unit tests。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 保留 `business:service:list/view/create/update/delete`。
- Negative / Boundary Cases: 旧 `/business/service-catalog/**` 路径继续可访问，页面权限不足时维持既有 forbidden 行为。

## 5. UI 六态与交互锚点

- UI States & Prototype: 这是 operational admin/data table 表面；本切片仅改模块身份和注册路径，不改变现有 loading/empty/error/forbidden/submitting/success 视觉结构。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 保持 `business.service` namespace 与旧文案 key；新增 Applications 文案由 NEXT-104/105 处理。
- Verification Command: `npm run check:business-overlay`、`npm run test:business-ui-contract`、`npm run check:ui-quality-gate`
- Open Questions: none
