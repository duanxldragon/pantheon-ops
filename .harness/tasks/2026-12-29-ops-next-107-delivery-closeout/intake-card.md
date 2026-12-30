# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: `../pantheon-base/**`, `backend/modules/business/k8s/service/**`, product APIs, permission keys and business tables

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 同步 Applications/导航 IA 文档事实、任务索引和交付证据，复跑静态/类型/业务门禁。
- Out of Scope: 新功能、接口/权限/表名变更、Base 修改、真实生产或浏览器人工验收。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `.harness/TASK_INDEX.md` renderer、task packet/doc frontmatter checker、现有 boundary/overlay/UI contract gates。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 文档必须声明既有 `business:service:*` 与旧 API/菜单兼容合同不变。
- Negative / Boundary Cases: Redis 未启动、浏览器未渲染、真实外部服务不可达不得伪造通过，须在证据中显式登记。

## 5. UI 六态与交互锚点

- UI States & Prototype: 不改 UI 组件；导航结构的视觉截图留给后续维护者验收，当前仅记录严格 UI contract gate。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 文档记录导航目录五语言 seed 与既有模块 i18n namespace 保留。
- Verification Command: `npm run check:docs-frontmatter`, `npm run check:task-packet`, `npm run check:business-overlay`, `npm run check:business-boundaries`, `npm run check:boundaries -- --strict`, `node scripts/run-frontend-typecheck.mjs`
- Open Questions: none
