# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: `../pantheon-base/**`, `backend/modules/business/k8s/service/**`, API/permission/table contracts

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 将 BizScope 的 Applications/K8s/Deploy 引用检查改为 owner-module 只读 capability。
- Out of Scope: 新 API、权限码、数据库迁移、跨仓库 Base 修改、产品 UI。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `tenant.Scoper`、现有 module composition root、business boundary checker、module governance contract tests。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 保持现有 BizScope delete 权限和 `business.bizscope.inUse` 合同不变。
- Negative / Boundary Cases: capability 缺失必须 fail-closed；owner 查询必须继承 request tenant context；软删除引用不阻塞删除。

## 5. UI 六态与交互锚点

- UI States & Prototype: 不触碰 UI；无视觉交付。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 仅新增 BizScope fail-closed 错误 key 的中英文 seed，不改变现有权限或 API key。
- Verification Command: `go test ./modules/business/bizscope ./modules/business/applications ./modules/business/k8s ./modules/business/deploy ./modules/business/opsinit ./modules/business`、`npm run check:business-boundaries`、`npm run check:boundaries -- --strict`
- Open Questions: none
