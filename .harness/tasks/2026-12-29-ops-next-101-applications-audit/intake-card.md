# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: `../pantheon-base/**`, `backend/modules/system/**`, `backend/modules/business/k8s/service/**`, 已发布迁移文件

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 对 Service/服务目录身份、代码目录、模块治理 ID、集成 ID、导航与兼容边界做全仓审计，形成 NEXT-102 onward 的可执行迁移矩阵。
- Out of Scope: 不修改产品代码、API、数据库、权限、菜单或 i18n。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `rg`、既有任务书 `docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md`、父任务队列与 Harness checker。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A（只读审计）。
- Negative / Boundary Cases: 记录旧权限码、旧 API 路径、旧表名与旧菜单 ID 必须保留。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（只做审计，不改 UI）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 盘点 `frontend/src/i18n/resources/business/*.ts`、`frontend/src/modules/business/v12locales/*.json` 与后端 seed。
- Verification Command: `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-29-ops-next-101-applications-audit/intake-card.md --profile pantheon`
- Open Questions: none
