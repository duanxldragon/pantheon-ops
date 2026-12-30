# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: `../pantheon-base/**`, `backend/modules/business/k8s/service/**`, `business:service:*`, `/business/service`, `biz_*` 表名

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 增加由 `business.navigation` 持有的系统菜单 M 目录，并把 CMDB/Kubernetes、Applications/Deploy/ArgoCD 组织到资源管理和应用交付目录下。
- Out of Scope: 新业务能力、模块治理目录注册、权限 key/API group/业务表重命名、视觉主题改造。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `system_menu` 现有 upsert 语义、`rbacbind.EnsureRoleMenu`、既有模块菜单行和系统菜单树祖先补全逻辑。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 子页面和动作权限保持原值；目录仅作为可见祖先，不替代页面授权。
- Negative / Boundary Cases: 无可见子项时目录 `is_visible=0`；重复 seed 不新增目录、不改变既有 menu ID/role-menu 绑定；旧应用路径继续可访问。

## 5. UI 六态与交互锚点

- UI States & Prototype: 导航树仅做结构调整；空目录隐藏、受限角色保留可见子项祖先、加载/错误态沿用既有菜单树组件。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 新增目录标题的 zh-CN/en-US/ja-JP/ko-KR/fr-FR 数据库 i18n；既有模块标题不改。
- Verification Command: `go test ./modules/business/navigation`, `go test ./modules/business/...`, `npm run check:ui-quality-gate`, `npm run check:business-overlay`
- Open Questions: none
