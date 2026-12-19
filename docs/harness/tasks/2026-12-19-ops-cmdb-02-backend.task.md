---
title: CMDB-02 后端与数据层主机资产管理补全
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-19
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
---

# Task Packet: 2026-12-19-ops-cmdb-02-backend

## Goal

基于 CMDB-01 确认的 P1 缺口，以最小后端改动补齐 Host 查询过滤与白名单排序、字段权威校验与乐观锁、CSV 预览/校验/导入导出一致性、审计元数据与 preview 权限绑定，并以真实 MySQL 测试和 CGO -race 验证租户/DataScope 不扩张。

## Primary Layer

business/*

## Dependency Layers

- `platform`：Base 共享 Tenant/DataScope/权限路由/impexp/common/错误封装（不修改 Base）。
- `business/*`：CMDB Host/Group/Label 后端与既有能力契约（BizScope/Service 引用读取器）。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: none
- Delivery Tier: L2
- Coverage Dimensions:
  - behaviour
  - maintainability
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`

## Baseline

- Ops main: `440ea0c099c8966cd0fac3e63bd36a79cafeae31`
- Foundation: `pantheon-base-v0.26.3` / `f6ed744cf7ea2a067e894e6f1c6a5f0a96229498`

## Scope

### In

- `HostListQuery` 扩展 lifecycleState/connectivityState/sourceType/groupId/sortBy/sortOrder；`applyHostListFilters` 统一关键字转义、标签/分组/连接/来源/租户/DataScope 过滤；`applyHostListOrder` 白名单排序列与 asc/desc 校验；`resolveGroupMemberIDs` 服务端动态分组过滤。
- Host 创建/更新字段规范化与校验（hostname/IP/OS/端口/资源/标签/长度）；`Update` 支持 `expectedStateVersion` compare-and-swap 并递增 `state_version`。
- Host 导入 `Preview` 与 `Import` 共用 `prepareHostImport`，逐行 IP/端口/长度/标签/资源校验；导入同步 lifecycle/connectivity、递增版本；`Export` 复用列表过滤/排序。
- Host/Group/Label Handler 为 CRUD 补 `SetAuditMetadata`；新增 `POST /hosts/import/preview` 绑定既有 `business:cmdb:host:import`；`impexp.ErrTooManyRows` 映射 `import.error.too_many_rows`。

### Out

- 修改 Base/新增数据库迁移/新增权限点/重写既有 Host/Group/Label 架构。
- 凭据基础设施迁移、采集运行模型、批量标签调整 API、WebShell/远程命令。

## Expected Files

### Create

- `backend/modules/business/cmdb/host/host_validation.go`
- `backend/modules/business/cmdb/host/host_phase1_search_test.go`

### Modify

- `backend/modules/business/cmdb/host/host_dto.go`
- `backend/modules/business/cmdb/host/host_service.go`
- `backend/modules/business/cmdb/host/host_import_export.go`
- `backend/modules/business/cmdb/host/host_handler.go`
- `backend/modules/business/cmdb/permission_routes.go`
- `backend/modules/business/cmdb/permission_routes_test.go`
- `backend/modules/business/cmdb/group/group_handler.go`
- `backend/modules/business/cmdb/label/label_handler.go`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/deploy/**`、`filedist/**`、`k8s/**`、`observability/**`
- `backend/pkg/database/migrations/**`

## Implementation Notes

- 未新增 migration：复用现有 `source_type/default_credential_ref_id/state_version` 字段，保持 API/数据库兼容。
- `business:cmdb:host:import` 权限原绑定 template/import，现额外绑定 `/import/preview`；22 个 CMDB 权限键总数不变，`permission_route_actions_test.go` 与 `permission_routes_test.go` 覆盖静态路由边界。
- 错误 key 复用既有 `cmdbhost.*` 与 `common.param_invalid`，未重命名历史 key（D-13）。
- 导入更新不覆盖 manual 来源；预览不写库；错误行按行号/字段返回。
- `resolveGroupMemberIDs` 在后端按租户/DataScope 读取候选 Host 标签匹配动态组条件，不扩大可见范围。

## Verification Plan

- `cd backend && go test -count=1 ./modules/business/cmdb/...`
- `cd backend && $env:PATH='D:\\msys64\\mingw64\\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 ./modules/business/cmdb/...`
- 重点用例：`TestHostListFiltersAndWhitelistedSorting`、`TestHostListGroupFilterUsesDynamicGroupConditions`、`TestHostListFiltersStayInsideTenantAndDataScope`、`TestHostCreateUpdateValidationAndOptimisticLock`、`TestHostImportPreviewAndValidation`、`TestHostPermissionRoutesKeepListAndCSVActionsSeparate`、`TestCMDBRegisteredActionsDoNotGrantOtherEndpoints`。

## Acceptance Criteria

- A1 过滤/分页/排序均服务端生效，非法排序字段返回 `common.param_invalid`，LIKE 通配符被转义，跨租户/跨业务域/跨租户分组过滤不泄露。
- A2 非法 IP/端口/长度/资源/重复标签被拒绝；`expectedStateVersion` 过期返回 `cmdbhost.state.stale`，常规更新递增版本。
- A3 CSV 预览返回 total/create/update/failed/errors 且不落库；Import 校验一致、导入状态语义正确；Export 与列表过滤一致；超限文件映射 too_many_rows。
- A4 preview 路由归入 `business:cmdb:host:import`，22 个 CMDB 权限键边界通过；Host/Group/Label CRUD 审计元数据完整。
- A5 真实 MySQL 四包测试与 CGO `-race` 通过。

## Linkage

- Task ID: `2026-12-19-ops-cmdb-02-backend`
- Task Manifest: `.harness/tasks/2026-12-19-ops-cmdb-02-backend/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-19-ops-cmdb-02-backend/`
- Review File: `.harness/evidence/2026-12-19-ops-cmdb-02-backend/review.md`
- Plan References: `.harness/tasks/2026-12-19-ops-cmdb-phase1/plan.md`

## Evidence Required

- `commands.json`：go test 与 race 命令、cwd、通过状态。
- `summary.md`：后端改动清单、验证结果、未覆盖项（真机 115 采集沿用既有 evidence）。
- `review.md`：独立只读评审记录与 machine-readable block。

## Human Gates

- 任务书授权 CMDB-02 后端范围内实施；未授权修改 Base 或新增迁移。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX refreshed
