# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: pantheon-base, foundation-release.lock.json, backend/modules/system, 已发布迁移文件

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 收口残余路线图基线（PR #323 合并与 main CI/Sonar 全绿确认），补齐 AlertCenter F7 结构化资源/分组/关闭的 1440/390 Light/Dark 真实浏览器截图与 409 关闭冲突断言证据。
- Out of Scope: 不修改 F7 业务逻辑、权限码、菜单、数据库迁移或 i18n key；不处理 NEXT-002 干净候选指纹与 NEXT-303 外部上线 Gate。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 既有 AlertCenter 页面与详情抽屉、Playwright 浏览器会话初始化（复用 .tmp/capture-f7-shots.mjs 方式）、gh CLI CI 状态查询、既有 .harness/evidence/2026-12-29-ops-residual-closeout/ 证据目录。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 既有告警查看/处置权限不变。
- Negative / Boundary Cases: 已关闭告警再次处置返回 409 observability.alert_event_closed 并展示中文错误提示；受限角色 403 矩阵已由 residual-closeout 既有 270 页面/32 API 证据覆盖。

## 5. UI 六态与交互锚点

- UI States & Prototype: 覆盖告警列表、详情抽屉、关闭终态与 409 冲突错误 toast；1440 与 390 宽度、Light 与 Dark 模式 0 页面横向溢出。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 复用既有五语言 key，不新增 key。
- Verification Command: node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-29-ops-next-001-baseline-closeout/intake-card.md --profile pantheon && node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-29-ops-next-001-baseline-closeout.task.md
- Open Questions: none
