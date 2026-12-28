# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、.pr-body-sonar2.md、共享契约语义改动（需 Base-first）、安全模式 baseline 擅自重录

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S5 SEC-010 安全复核与风险接受：汇总 SEC-001～009 实测证据，复跑边界/安全模式/权限合同/审计覆盖门禁并建立风险登记册与维护者正式签认事项。
- Out of Scope: 修改产品代码/baseline/权限码/共享契约；代替维护者最终风险签署；重做 SEC-001～009 已交付细节；S6-S8。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: SEC-001～009 证据与日志；`check:boundaries`、`check:security-patterns`、`check:harness-permission-contract`、`check-audit-coverage`（workspace 根或 --root ..）；`.tmp/run-with-env.mjs` 按变量名注入凭据。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 仅复核既有权限合同与角色/DataScope 证据，不新增权限码。
- Negative / Boundary Cases: 安全门禁失败必须如实登记不伪绿；未审 baseline 不擅自重录；P0/P1 未关闭不得声明接受；外部环境/浏览器/双实例/独立评审 gap 显式保留；不得提交本地生成二进制或凭据。

## 5. UI 六态与交互锚点

- UI States & Prototype: 安全复核与风险接受，不改前端组件/视觉；不新增截图证据。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增/修改 i18n key；沿用既有 canonical 错误/审计语义。
- Verification Command: `npm run check:boundaries`、`npm run check:security-patterns`（记录 FAILED 29 fresh findings）、`npm run check:harness-permission-contract`、`node scripts/harness/check-audit-coverage.mjs --root .. --strict`。
- Open Questions: none
