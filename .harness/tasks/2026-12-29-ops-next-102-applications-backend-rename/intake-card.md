# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: `../pantheon-base/**`, `backend/modules/system/**`, `backend/modules/business/k8s/service/**`, 已发布迁移文件

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 将后端业务包目录与 Go 导出模块身份从 service 重命名为 applications，保留旧数据库表、权限 key、API group、错误 key 与兼容路由合同。
- Out of Scope: 前端、Overlay、模块/集成 ID、菜单 IA、数据库迁移与 Base 共享代码。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 现有 service Manager/Handler/seed/permission route 实现、已有测试、Go formatter 与 race 测试命令。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 既有 `business:service:list/view/create/update/delete` 不变。
- Negative / Boundary Cases: 非租户管理员的 403、跨租户读写隔离、旧 `/business/service` API 路径保持可用。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（本切片不改 UI）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 仅保留现有后端 seed key，i18n 文案迁移由 NEXT-103/NEXT-104 处理。
- Verification Command: `gofmt -w`、`go test ./modules/business/applications ./modules/business/opsinit ./modules/business/deploy`
- Open Questions: none
