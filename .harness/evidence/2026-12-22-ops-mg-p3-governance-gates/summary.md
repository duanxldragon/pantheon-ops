# 2026-12-22-ops-mg-p3-governance-gates 总结

## 已交付

- `scripts/harness/check-module-governance.mjs`：检查业务模块目录登记 overlay、禁止 Ops 声明 Base-owned 路径、迁移 up/down 配对与 `businessMigrations` 登记、前后端组件 registry 一致性、Catalog `business.<name>` 与目录/overlay 一致、`Start(ctx context.Context)` 必须同文件提供 `Stop/StopBackground/Shutdown`。
- `tests/scripts/check-module-governance.test.mjs`：六类失败用例 + 干净夹具通过用例。
- `package.json`：新增 `check:module-governance`、`test:module-governance`，并纳入 `check:business-foundation`。
- 文档：`docs/designs/MODULE_GOVERNANCE_DEVELOPMENT_GUIDE.md`（新模块/capability/后台任务/依赖/集成/迁移/前后端注册/Base contract 变更规范）、`docs/reviews/module-governance/MODULE-GOVERNANCE-STATIC-CHECK-DESIGN.md`。
- `business-overlay.json`：登记指南文档、checker 与测试；未修改 CI workflow（门禁策略变更属维护者触点）。

## 已验证

- `npm run check:module-governance` PASS（58 declared paths）。
- `npm run test:module-governance` 6/6 PASS。
- `npm run check:checker-wiring`、`npm run check:business-overlay`、`npm run check:harness-encoding`、`npm run check:boundaries` PASS。
- `npm run check:business-foundation` PASS。

## 显式 gap

- CI workflow 未修改（门禁策略变更属维护者触点）。
- 独立只读 Reviewer 子代理未取得回执（分类器间歇不可用）。
