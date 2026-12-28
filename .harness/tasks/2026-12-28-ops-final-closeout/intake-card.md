# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L1
- Do Not Touch: 已合并 PR 外的产品代码、../pantheon-base/**、已发布迁移文件、历史归档 evidence

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 最终收尾——CMDB-006/007/014 真机链路复验、FLOW-013 负向补证、WinRM 搁置记录、S0/S1/ARCH/RC1/BASE-M 收口文档与最终报告、总任务完成与分支清理。
- Out of Scope: 新功能开发、生产环境写入、重写 Base 共享实现。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `.tmp/s2-recording-e2e.mjs`、`.tmp/s2-sftp-e2e.mjs`、`.tmp/flow-f6-e2e.mjs` 隔离后端与真实 115 环境脚本；既有 S3/S5/S6/S8 证据与 runbook 索引。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 管理员执行真机验收与清理；权限/租户边界由 S5 证据引用。
- Negative / Boundary Cases: SFTP 路径穿越拒绝；非法/不可达/过期 kubeconfig；ArgoCD 不可达与无效 token 的认证调用拒绝；WinRM 本地服务未启用按授权搁置。

## 5. UI 六态与交互锚点

- UI States & Prototype: 本任务不新增 UI；#319 深链改动渲染证据以单测/type-check/lint/build 及既有组件结构为准，视觉人工验收归最终验收。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不改 i18n/权限/迁移；证据与报告脱敏。
- Verification Command: 真机脚本 + Sonar API 查询 + harness strict checks
- Open Questions: none（维护者已授权代理全量收尾）
