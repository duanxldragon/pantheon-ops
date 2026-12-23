# 2026-12-22-ops-mg-p1-catalog-state 总结

## 交付

- `backend/modules/business/modulegovernance/`：
  - `catalog.go`：14 条编译期 Module Catalog（8 个用户可见可启停模块 + 6 个内部支撑 `CanDisable=false`/`Visible=false`），`ValidateCatalog`、`FindModule`、`VisibleCatalog`。
  - `state.go`：`DesiredState`/`RuntimeState` 分离、`SanitizeErrorMessage` 脱敏限长。
  - `validator.go`：`ValidateActivation`（未知模块、不可停用、必需依赖、互斥、循环依赖）、`TopologicalOrder`、`ValidateIntegration`、`EnabledSet`。
  - `integration.go`：13 个集成描述（含任务书示例 5 个 + P0 证据补充 8 个），`deploy.service.state` 为 `Required=true`。
  - `service.go`：`ModuleStateRecord`/`IntegrationRecord` 持久化、`ListModules`（合并 catalog+desired+runtime+restart_required+dependency_status）、`SetDesiredState`（保存前依赖校验 + config_version 递增）、`ListIntegrations`、`SetIntegrationEnabled`（必需集成不可关闭、前置模块校验）、`IntegrationEnabled`。
  - `handler.go`/`routes.go`/`module.go`：5 条治理路由、4 个权限绑定、metadata-only Audit、requestlimits（64 KiB/10s）、菜单/权限/双语 seed、`InitModule`。
  - `migrations/000061_ops_module_governance.{up,down}.sql` + `backend/pkg/database/migrations/` 副本；down 不删业务数据。
  - `catalog_test.go`/`service_test.go`/`handler_test.go`。
- 接线：`opsinit/opsinit.go` 在 `QueryWorkspaceReady` 后调用 `modulegovernance.InitModule(r, db)`；`business-overlay.json` 增加 `backend/modules/business/modulegovernance` 路径、`components` 补充 Phase 4 缺失的 3 个 CMDB 键、迁移 000061 双副本登记。

## 关键结论

1. 模块 ID 统一为 `business.<module>`（8 个），内部支撑不进用户 Catalog；默认全部启用。
2. 必需依赖：`business.deploy` → `business.service`、`business.cmdb`；可选依赖按 P0 矩阵配置。
3. 保存与启动双校验；错误 key 稳定；配置版本递增；重启生效语义由 `restart_required` 表达。
4. 集成与启停分离；13 个集成；`deploy.service.state` 为必需集成。

## 验证

- `cd backend && go test -count=1 ./modules/business/modulegovernance/... ./modules/business/opsinit/...` PASS（见 commands.json）。
- `cd backend && go build ./...` 见 commands.json。
- 前端与 overlay 门禁见 commands.json。

## 残留

- `check-business-overlay` / `test:business-overlay` / CGO `-race` 需在分类器恢复后复跑并更新 commands.json。
- 设置入口 UI 由 `2026-12-22-ops-mg-p1-settings-entry` 承接。
