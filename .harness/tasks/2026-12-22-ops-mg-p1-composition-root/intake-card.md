# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/**; foundation-release.lock.json; docs/reviews/pantheon-ops-module-governance-taskbook.md（只读输入）; 历史归档 evidence; 未跟踪用户任务书 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 拆分 opsinit 组合根职责，增加配置驱动的 ModulePlan、轻量后台任务生命周期管理器（逆序 Stop、幂等、超时、启动失败回滚）、按 desired/integration 状态门控模块与后台任务，并把装配计划与后台任务状态接入只读诊断 API。
- Out of Scope: 通用 DI/插件容器；运行时热卸载路由或 Go 包；一次性重写所有模块 Handler/Service；修改 Base 或 foundation-release.lock.json。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `contracts.RegisterShutdownHook`、`contracts.RegisterBackendModules`、`modulegovernance` Catalog/Validator/Service、`tenant.Scoped` 与 `database.WithDataScope`、既有 `newCancelableLifecycle`/`startExtensionRuntime` 语义（由 `LifecycleManager` 统一承接）。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 诊断接口仅 `business:module-governance:diagnose:view`；装配计划与任务状态只读，不暴露密钥；诊断 API 不执行任意模块代码。
- Negative / Boundary Cases: 无效 desired state/依赖缺失在启动前 panic 终止，不注册部分业务模块；后台任务 Start 失败逆序清理已启动任务；Stop 重复调用安全；Stop 超时返回稳定错误；禁用模块不启动任务、不注册路由。

## 5. UI 六态与交互锚点

- UI States & Prototype: 本切片不新增页面；诊断数据供既有模块治理设置页展示（loading/empty/error/forbidden/submitting/success 由设置入口任务覆盖）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 新增错误 key `business.module_governance.integration_disabled` 与后台停止超时语义；后端 seed zh-CN/en-US 已同步；菜单/组件键无变化。
- Verification Command: `cd backend && go test -count=1 ./modules/business/opsinit/... ./modules/business/modulegovernance/...`；`npm run check:business-overlay && npm run check:menu-contract`。
- Open Questions: none
