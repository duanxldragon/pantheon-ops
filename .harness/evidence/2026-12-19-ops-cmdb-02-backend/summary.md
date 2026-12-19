# 2026-12-19-ops-cmdb-02-backend 实施总结

## 结果

在不新增迁移、不重写既有 Host/Group/Label 架构、不修改 Base 的前提下，完成后端 P1 缺口修复并通过真实 MySQL 测试与 CGO `-race`。

## 改动摘要

- `host_dto.go`：`HostListQuery` 增加 `lifecycleState/connectivityState/sourceType/groupId/sortBy/sortOrder`；`UpdateHostRequest` 增加 `expectedStateVersion`；新增 `HostImportPreview` 与错误 DTO。
- `host_validation.go`（新增）：hostname/IP/OS/端口/资源/长度/标签校验与请求规范化（IP 用 `netip.ParseAddr`，端口 1–65535，重复标签拒绝）。
- `host_service.go`：共享 `applyHostListFilters`（LIKE 转义、标签/分组/连接/来源/生命周期/租户/DataScope）、`applyHostListOrder` 白名单排序、`resolveGroupMemberIDs` 动态分组过滤；`Create/Update` 校验；`Update` 支持 `expectedStateVersion` CAS 并递增 `state_version`。
- `host_import_export.go`：`Preview`/`Import` 共用 `prepareHostImport`，逐行 IP/端口/长度/标签/资源校验；导入同步 lifecycle/connectivity、递增版本；`Export` 复用列表过滤/排序；`impor` 更新保留 manual 来源。
- `host_handler.go`：新增 `POST /hosts/import/preview`；`impexp.ErrTooManyRows` 映射 `import.error.too_many_rows`；Host CRUD 审计元数据。
- `permission_routes.go`/`_test.go`：preview 绑定既有 `business:cmdb:host:import`，22 个权限键与静态路由边界不变。
- `group_handler.go`/`label_handler.go`：CRUD 补 `SetAuditMetadata`。
- `host_phase1_search_test.go`（新增）：过滤/排序/分组/跨租户 DataScope/字段校验/乐观锁/预览不落库/导入校验/导出过滤。

## 验证结果

- `go test -count=1 ./modules/business/cmdb/...`：cmdb / cmdb-group / cmdb-host / cmdb-label 全部 PASS。
- `CGO_ENABLED=1 go test -race -count=1 ./modules/business/cmdb/...`：四包全部 PASS（MinGW64）。
- 权限测试 `TestHostPermissionRoutesKeepListAndCSVActionsSeparate`、`TestCMDBRegisteredActionsDoNotGrantOtherEndpoints` PASS。
- 独立只读评审首轮提出 P2 修正项后已关闭：预览 `failed` 改为错误行去重计数；CSV 导入 OS 统一小写；SSH 拨号地址使用 `net.JoinHostPort` 支持 IPv6；导出错误经 `FailWithError` 保留 `common.param_invalid`；以上改动后重跑普通测试与 `-race` 全过。

## 已知限制

- 未新增 migration（复用既有字段）。
- 未重复真机 115 SSH 采集；采集/指纹链路未改写，沿用既有 evidence。
- 未运行全仓库 `go test ./...`。
