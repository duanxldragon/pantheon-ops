---
title: Ops 模块治理静态检查设计
doc_type: Design
layer: business/*
status: Active
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/MODULE_GOVERNANCE_DEVELOPMENT_GUIDE.md
---

# Ops 模块治理静态检查设计

任务书 §P3-2。门禁脚本：`scripts/harness/check-module-governance.mjs`（`npm run check:module-governance`），测试：`tests/scripts/check-module-governance.test.mjs`，并纳入 `check:business-foundation` 与 `.github/workflows/quality.yml` `docs-governance` 阻断步骤（含 `check:business-boundaries`）。

## 检查项

| 检查                 | 规则                                                                                                                                        | 失败示例                |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| 业务目录登记 overlay | `backend/modules/business/<dir>` 必须出现在 `business-overlay.json` `businessPaths`                                                         | 新增目录未登记          |
| Base-owned 路径保护  | `businessPaths` 不得包含 `backend/modules/system*` 或 `backend/pkg/*`                                                                       | Ops 覆盖 Base 路径      |
| 迁移配对与登记       | `backend/modules/business/**/*.sql` 必须 `.up.sql`/`.down.sql` 成对且逐条登记在 `businessMigrations`，登记项必须有文件                      | 只有 up / 未登记        |
| 组件注册一致性       | `business-overlay.json` `components` 键同时存在于前端 `businessOverlayComponentRegistry.ts` 与后端 `business_overlay_component_registry.go` | 前端/后端 registry 漂移 |
| Catalog 与目录一致   | `modulegovernance/catalog.go` 中 `business.<name>` ID 唯一、目录存在且已登记 overlay                                                        | 幽灵模块                |
| 后台任务可停止       | 业务模块内定义 `Start(ctx context.Context)` 的文件必须同时定义 `Stop`/`StopBackground`/`Shutdown`                                           | 无 Stop 的永久循环      |

## 与既有门禁的关系

- 不复制 Base 已有 checker；跨模块内部引用/写表规则继续由 `scripts/check-business-module-boundaries.mjs` 与 Base 共享规则承担。
- 本 checker 只覆盖 Ops 专属、零基线的模块治理约束；不引入脆弱白名单。
- 共享通用规则若需扩展，先 Base-first 形成正式 Foundation Release，再在 Ops 消费。
