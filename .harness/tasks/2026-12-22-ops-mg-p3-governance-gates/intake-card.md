# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/**; foundation-release.lock.json; docs/reviews/pantheon-ops-module-governance-taskbook.md（只读输入）; 历史归档 evidence; 未跟踪用户任务书 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 新增 Ops 专属模块治理静态检查 `scripts/harness/check-module-governance.mjs`（overlay 目录登记、Base-owned 路径保护、迁移 up/down 配对与登记、前后端组件注册一致性、Catalog 与目录一致、后台 Start(ctx) 必须有 Stop/Shutdown）及失败用例测试；新增模块治理开发规范文档与静态检查设计文档；接入 `package.json` 的 `check:module-governance` 与 `check:business-foundation`。
- Out of Scope: 复制 Base 已有 checker 或修改 Base-owned 规则；为通过检查删除既有安全校验或绕过 overlay；修改 pantheon-base 或 foundation-release.lock.json；未获维护者确认前修改 CI 策略。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 既有 `scripts/check-business-module-boundaries.mjs` 与 Base 共享 checker（不重复实现）；`business-overlay.json` 作为注册事实源；Node `node:test` 测试风格与既有 `tests/scripts/*.test.mjs` 约定。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 本切片不新增运行时 API/权限；静态检查只读仓库文件。
- Negative / Boundary Cases: 测试覆盖未登记模块目录、迁移缺 down/未登记、组件 registry 漂移、Catalog 幽灵模块、Base-owned 路径、无 Stop 的后台 Start 六类失败，并覆盖干净夹具通过。

## 5. UI 六态与交互锚点

- UI States & Prototype: 不涉及 UI；无视觉证据需求。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 无新增 i18n key；新文档登记 `business-overlay.json`，checker 与测试登记 repositoryOverlayPaths。
- Verification Command: `npm run check:module-governance && npm run test:module-governance && npm run check:checker-wiring && npm run check:business-overlay && npm run check:harness-encoding`。
- Open Questions: none
