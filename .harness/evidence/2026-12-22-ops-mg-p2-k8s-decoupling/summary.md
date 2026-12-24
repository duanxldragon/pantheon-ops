# 2026-12-22-ops-mg-p2-k8s-decoupling 总结

## 已交付

- `k8s/k8s.go`：新增 `Options{IntegrationEnabled}` 与 `InitK8sModuleWithOptions`；`InitK8sModule` 兼容转发；`hostService` 可为 nil，核心模块照常装配。
- `k8s/install/install.go`：`SetIntegrationEnabledChecker`；`Create` 在 `hostService == nil` 或 `k8s.cmdb.remote_install` 关闭时返回 403 `business.module_governance.integration_disabled`，不再跳过校验。
- `k8s/sync/infra_adapters.go` + `engine.go`：VM 发现适配器受 `k8s.cmdb.vm_discovery` 门控，关闭时 `Discover` 返回 `integration_disabled`；`SyncEngine.SetIntegrationEnabledChecker` 注入。
- `k8s/cluster/cluster_service.go`：BizScope 归属 gate（`k8s.bizscope.scope`），关闭或 reader 缺失返回 `integration_disabled`。
- `opsinit` 注入 K8s 集成 gate（同时考虑 CMDB/BizScope 模块启用状态）。
- 前端 `k8s/featureStatus.ts` + 单测 + `InstallPanel` 子功能状态标签与 remoteInstall 不可用时禁用新建按钮；五语言 locale/fallback 新增 `business.k8s.feature.*`。

## 已验证

- 后端 `k8s/...` 与 `opsinit` 测试 PASS。
- 前端 type-check、eslint（改动文件）、`featureStatus` vitest 与 `npm run build` PASS。

## 显式 gap

- Playwright smoke、1440/390 截图、CGO `-race`（本机 TSan error 87）、`verify:slice`、独立只读 Reviewer 未执行（Agent 调用被分类器拒绝）。
- `VMProbeAdapter` 仍直接访问 `biz_cmdb_host`（集成关闭 fail-closed），capability 化待后续。
