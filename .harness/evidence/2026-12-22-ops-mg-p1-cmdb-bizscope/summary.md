# 2026-12-22-ops-mg-p1-cmdb-bizscope 总结

## 已交付

- 后端：
  - `cmdb/host/host_service.go`、`host_import_export.go`、`cmdb/capability.go`、`cmdb/target_selection.go`：新增集成 gate（`SetIntegrationEnabledChecker`），集成关闭或 BizScope reader 缺失时统一返回 `business.module_governance.integration_disabled`；核心 CRUD/查询/无业务域导入/Agent 上报路径保持不依赖 BizScope；历史 `business_scope_id` 保留只读。
  - `opsinit` 注入 CMDB 集成 gate（同时校验 `cmdb.bizscope.ownership` 开关与 `business.bizscope` 模块启用）。
  - 测试：`cmdb/host/cmdb_bizscope_decoupling_test.go`（场景 2/3/4：核心可用、历史保留、gate 阻断、租户隔离）；`cmdb/capability_test.go`（Bind/Unbind/目标选择 integration_disabled）。
- 前端：
  - `cmdb/host/integration.ts` + 单测：解析 `business.bizscope` 模块与 `cmdb.bizscope.ownership` 集成状态，无权限/失败回退默认启用。
  - `CmdbHostList.tsx`：集成关闭时隐藏业务域筛选、显示集成关闭提示、向表单传递 `ownershipEnabled`。
  - `CmdbHostForm.tsx`：集成关闭时隐藏业务域选择，编辑时只读展示历史业务域名称。
  - `CmdbHostDetail.tsx`：集成关闭时历史业务域显示为纯文本（无跳转），显示提示。
  - 五语言 locale 与 `frontend/src/i18n/resources/business/*.ts` fallback 新增 `business.cmdb.host.bizscopeIntegrationDisabled`。
- 迁移：无需新增迁移（字段已可空/默认 0，不删除历史数据）。

## 已验证

- 后端 cmdb/cmdb-host/modulegovernance/opsinit 测试 PASS。
- 前端 type-check 与集成映射 vitest PASS。

## 显式 gap

- 真实后端 Playwright smoke、1440/390 截图、CGO `-race`、`verify:slice`、独立只读 Reviewer 未执行（分类器间歇不可用）。
