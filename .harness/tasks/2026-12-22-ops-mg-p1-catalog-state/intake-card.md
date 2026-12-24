# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/**; foundation-release.lock.json; docs/reviews/pantheon-ops-module-governance-taskbook.md（只读输入）; 已发布迁移文件; 历史归档 evidence; 未跟踪用户任务书 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 新增 Ops-owned 模块治理包 `backend/modules/business/modulegovernance`：编译期 Module Catalog（8 个用户可见模块 + 6 个内部支撑）、desired/runtime 状态模型、依赖校验器（必需依赖/未知模块/不可停用/循环依赖/互斥/可选集成前置）、13 个模块集成配置模型、迁移 `000061` 双副本与 overlay 登记，以及治理 API 的权限/审计/requestlimits 接线。
- Out of Scope: 实现设置入口 UI、组合根改造或模块业务解耦（由后续子任务承接）；运行时热卸载 Go 模块；反射式任意包加载；停用即删表/删数据/删源码；把模块启停写入 Base system/dynamicmodule 或复制 Base System Settings CRUD；修改 pantheon-base 或 foundation-release.lock.json。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 现有 `business-overlay.json` 与 overlay generator、Base `permissionroutes`/`auditpolicy.RegisterMetadataOnly`/`requestlimits`/`common`/`rbacbind`、`tenant` 与 `TenantScopedBusinessGroup`、`shared/tenantcontext`、Harness 门禁；不新增框架或依赖。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 新增 `business:module-governance:view`（列表）、`business:module-governance:module:update`（修改期望状态）、`business:module-governance:integration:update`（修改集成）、`business:module-governance:diagnose:view`（诊断）；API 独立动作授权，缺权限返回 403 `permission.denied`。
- Negative / Boundary Cases: 未知模块 404；内部支撑模块不可停用 403；必需依赖缺失 400（禁用 Service 而 Deploy 仍启用）；必需集成不可关闭 403；集成前置模块未启用 403；非法状态 400；未认证请求 403；不修改产品业务行为。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（本任务为后端治理模型与 API，UI 由 P1-6 承接）

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 后端 seed zh-CN/en-US 菜单/权限/错误 key（`module.go`）；迁移 `000061_ops_module_governance` 双副本 + `business-overlay.json businessMigrations`；overlay `businessPaths` 登记 `backend/modules/business/modulegovernance`。
- Verification Command: `cd backend && go test -count=1 ./modules/business/modulegovernance/...`；`go test -race`；`go build ./...`；`node scripts/business-overlay/check-business-overlay.mjs`；`npm run test:business-overlay`；`check-task-packet`/`check-evidence`/`check-review`
- Open Questions: none
