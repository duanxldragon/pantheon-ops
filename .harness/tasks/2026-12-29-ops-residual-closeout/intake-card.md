# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: `../pantheon-base/**`、`backend/modules/system/**`、历史归档 evidence、仓库外生产环境

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 残余项收口——FLOW-013/F6 全量异常场景与 ArgoCD TestConnection 认证端点修复、F7 告警结构化资源/分组/close（含迁移 000062 与前端）、MOD-007 多副本 leader 租约与 FileDist standby、RC1-R08 本地隔离演练（binlog PITR/密钥恢复/合成容量与 HTTP 基线）、全角色浏览器 403 矩阵，以及 RC1/路线图收口文档与候选事实更新。
- Out of Scope: 修改 Base 共享实现、真实生产/预发硬件规模压测、WinRM 真机验收（已按授权搁置）、人工签署替签、`.env.local` 或凭据落盘。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `.tmp/flow-f6-full-e2e.mjs`、`.tmp/f7-alert-live.mjs`、`.tmp/mod007-multi-replica-e2e.mjs`、`.tmp/role-matrix-browser.mjs`、`.tmp/rc1-r08-drill.mjs`、`.tmp/s8-candidate-facts.mjs`；既有 AlertCenter/observability 服务与迁移链 helper。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 管理员执行变更与验收；只读/操作/访客角色按既有权健进行页面与 API 403 反例校验。
- Negative / Boundary Cases: 无效 ArgoCD token 连接测试拒绝；closed 告警事件后续 ack/silence/resolve 409 `observability.alert_event_closed`；关闭幂等；跨租户资源校验沿用既有 DataScope；全角色页面 403 矩阵 270 单元格与 32 个 API 403 单元格。

## 5. UI 六态与交互锚点

- UI States & Prototype: 复用既有 AlertCenter 面板/表格与 5 语言 locale/fallback，新增结构化资源、分组与 close 操作/状态；保持加载/空/错误/无权限/部分失败/成功既有态；按 impeccable 约束不新增页面/菜单/权限码，渲染证据由 type-check/lint/vitest/build 与既有浏览器矩阵结果说明（无新增独立视觉截图）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 同步 5 语言 observability locale 与 i18n business resources；新增 close/资源/分组字段；错误 key 已登记错误语义附录（`observability.alert_event_closed` 由业务错误映射覆盖）；权限码/菜单不变。
- Verification Command: `go test` 定向包、CGO `-race ./...`、`npm run lint`、`tsc -b`、`vitest run tests/unit/business/observability`、`npm run build`、5 个验证脚本与 harness strict checks
- Open Questions: none
