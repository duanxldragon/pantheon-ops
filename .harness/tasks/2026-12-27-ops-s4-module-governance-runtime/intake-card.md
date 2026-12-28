# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、.pr-body-sonar2.md、共享契约语义改动（需 Base-first）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S4 MOD-001～012：模块治理运行时验收（模块启停、后端保护、重新启用、硬依赖缺失、可选集成关闭、后台任务停止策略、多副本一致性、配置校验、运行时健康诊断、前端状态一致性、自动化测试、验收报告）。
- Out of Scope: 运行时热卸载 Go 包/路由；新分布式协调（leader 选举/租约）；微服务拆分；修改 Base 或共享契约默认语义。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `backend/modules/business/modulegovernance`（Catalog/Validator/Service/Handler）、`backend/modules/business/opsinit`（BuildModulePlan/LifecycleManager/hideDisabledModuleMenus/applyRuntimeStates）、`scripts/harness/check-module-governance.mjs`、`frontend/src/modules/business/modulegovernance`（RouteGuard/routeGuardState/ModuleGovernancePage）、`scripts/verify-slice.mjs --scope modulegovernance`。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 诊断接口仅 `business:module-governance:diagnose:view`；启停/集成更新需 `business:module-governance:module:update` / `integration:update`；受限角色无权限返回 403；`authorizeRequest` 拒绝租户作用域会话。
- Negative / Boundary Cases: 停用被依赖模块（`business.service` 被 `business.deploy` 依赖）被拒绝 `dependency_missing`；内部模块停用被拒绝 `module_not_disableable`；未知模块 404；禁用模块直接 API 不可用、菜单不可见；必需集成不可关闭。

## 5. UI 六态与交互锚点

- UI States & Prototype: 既有 `ModuleGovernancePage`（模块管理/模块集成/模块诊断/平台业务配置；loading/empty/error/forbidden/submitting/success 六态）；禁用模块前端旧 URL 由 `RouteGuard` 基于可见菜单树返回 `PageForbidden`；本任务优先复用既有页面与测试，不新增视觉设计。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 若诊断/错误 key 需扩展，同步 5 语言 locale JSON 与 business fallback `frontend/src/i18n/resources/business/*.ts` 及后端 seed；验证 `audit:i18n-locales`。
- Verification Command: `node .tmp/s4-module-lifecycle-e2e.mjs`；`node .tmp/run-with-env.mjs backend go test -count=1 ./modules/business/modulegovernance/... ./modules/business/opsinit/...`；`npm run check:module-governance && npm run test:module-governance`；`node scripts/verify-slice.mjs --infra local --scope modulegovernance`。
- Open Questions: none
