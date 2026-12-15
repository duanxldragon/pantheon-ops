---
title: "清零 pantheon-ops 全部 605 个历史 SonarCloud Code Smells 并保持门禁全绿"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-12-15
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md
  - docs/standards/FRONTEND-UI-DESIGN-STANDARD.md
---

# Task Packet: 2026-12-09-ops-sonarcloud-605-smells-zero

## Goal

在 `pantheon-ops` 已锁定 `pantheon-base-v0.21.1`（`f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150`）并清零主干唯一阻塞漏洞 `gosecurity:S3649`（PR #257 `5863ec59`，SonarCloud Quality Gate `OK`，`VULNERABILITY = 0`、`BUG = 0`、`Security Hotspots = 0`）的基础上，通过真实代码重构彻底消除主干剩余全部 **605 个历史 SonarCloud `CODE_SMELL`**（后端 Go 346 项 + 前端/测试 TS/React/CSS 259 项，分布在 `pantheon-ops` 自有的 225 个文件，底座共享文件占 `0` 项），保持业务行为、API/DTO、权限契约与 UI 视觉交互不变，最终使 `duanxldragon_pantheon-ops` 主干在 SonarCloud 上达到 **Quality Gate `OK` 且未决 Issue 总数 = `0`**。

## Primary Layer

business/*

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base` (`pantheon-base-v0.21.1` @ `f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150`)
- Downstream Consumers: `none`
- Sync Expectation: `not-required`
- Release Requirement: `none`

## Dependency Layers

- `business/{deploy,k8s,observability,filedist,service,cmdb,bizscope,cicd,opsinit,shared}`（仅在 `pantheon-ops` 独占业务域源码与测试文件内做等价可维护性/无障碍重构，不触碰任何 `pantheon-base` 共享文件）

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - maintainability
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `DESIGN.md`
- `docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md`
- `docs/standards/FRONTEND-UI-DESIGN-STANDARD.md`
- `scripts/check-gorm-sql-literal.mjs`

## Scope

### In

- **后端业务域 Go 346 项异味清零（156 个文件）**：拆解 `go:S3776` 超限函数（复杂度均降至 `<= 15`）；将 `go:S1192` 重复字面量提取为包级 `const`（严格兼容 `check:gorm-sql-literal` 的包级常量要求并保留已有 GORM 参数绑定注释）；合并 `go:S8209` 连续同类型参数；引入参数结构体消除 `go:S107`（`>7` 参数）；移除非测试结构体中的 `context.Context` 字段消除 `go:S8242`；补齐 `go:S1186` 空函数说明与 `go:S8193` 标准错误断言。
- **前端业务域与测试 TS/React/CSS 259 项异味清零（74 个文件）**：拆解 `typescript:S3776` 复杂组件、Hook 与纯函数；消除全部 `typescript:S3358` 嵌套三元表达式与 `typescript:S4624` 嵌套模板字符串；为全部组件 Props 补齐 `Readonly<...>`（`typescript:S6759`）；将非语义交互节点（`<div role="button">` / `role="status"` 等）重构为原生 `<button type="button">` / `<output>` 配合模块局部 CSS 零内联重置（消除 `typescript:S6819`、`S6848`、`S1082`、`S6842`）；统一 `Number.parseInt/Number.isNaN/Number.isFinite`（`typescript:S7773`）、`String.prototype.replaceAll`（`typescript:S7781`）、显式 `catch` 处理（`typescript:S2486`）、可选链（`typescript:S6582`）、状态等待替代 `waitForTimeout`（`typescript:S2925`），以及清理重复 CSS 选择器（`css:S4666`）与废弃 `word-break: break-word`（`css:S1874` → `overflow-wrap: anywhere`）。
- **门禁、测试与 SonarCloud 清零闭环**：通过全量本地静态门禁、31 个业务 Go 包隔离库单测、75 个文件（529 用例）Vitest 单测、15 道 `prebuild` 门禁 + Vite 生产构建、真实后端隔离栈 Playwright 烟测与独立 L2 审查，并在 PR 及合入 `main` 后通过 SonarCloud API 确认未决 Issue = `0`。

### Out

- `pantheon-base` 共享路径（`platform/*`、`system/*`、`auth/*`，包括登录页 `frontend/src/modules/auth/login/*` 保持 `0` diff）。
- `sonar-project.properties` 扫描排除范围调整、数据库迁移、API/DTO 或权限码变更。

## Expected Files

### Create

- `frontend/src/modules/business/cicd/argocd/ArgoCDResourceFlowGraph.css`
- `docs/harness/tasks/2026-12-09-ops-sonarcloud-605-smells-zero.task.md`
- `.harness/tasks/2026-12-09-ops-sonarcloud-605-smells-zero/manifest.json`
- `.harness/evidence/2026-12-09-ops-sonarcloud-605-smells-zero/summary.md`
- `.harness/evidence/2026-12-09-ops-sonarcloud-605-smells-zero/commands.json`
- `.harness/evidence/2026-12-09-ops-sonarcloud-605-smells-zero/review.md`
- `.harness/evidence/2026-12-09-ops-sonarcloud-605-smells-zero/pr-body.md`

### Modify

- `backend/modules/business/bizscope/bizscope_import_export.go`
- `backend/modules/business/bizscope/bizscope_service.go`
- `backend/modules/business/bizscope/environment_service.go`
- `backend/modules/business/bizscope/module.go`
- `backend/modules/business/bizscope/permission_routes.go`
- `backend/modules/business/cicd/argocd/argocd_client.go`
- `backend/modules/business/cicd/argocd/argocd_deepening_test.go`
- `backend/modules/business/cicd/argocd/argocd_deepening.go`
- `backend/modules/business/cicd/argocd/argocd_reconciler.go`
- `backend/modules/business/cicd/argocd/argocd_service.go`
- `backend/modules/business/cicd/argocd/argocd_sync_lifecycle_test.go`
- `backend/modules/business/cicd/argocd/argocd_webhook_security_test.go`
- `backend/modules/business/cicd/seed.go`
- `backend/modules/business/cmdb/capability.go`
- `backend/modules/business/cmdb/group/group_service_test.go`
- `backend/modules/business/cmdb/host/host_import_export.go`
- `backend/modules/business/cmdb/host/host_service.go`
- `backend/modules/business/cmdb/host/p1_isolation_collect_test.go`
- `backend/modules/business/cmdb/permission_route_actions_test.go`
- `backend/modules/business/cmdb/permission_routes_test.go`
- `backend/modules/business/cmdb/permission_routes.go`
- `backend/modules/business/cmdb/seeds_test.go`
- `backend/modules/business/cmdb/target_selection.go`
- `backend/modules/business/deploy/attempt_ownership_test.go`
- `backend/modules/business/deploy/attempt_ownership.go`
- `backend/modules/business/deploy/cicd_webhook_migration_test.go`
- `backend/modules/business/deploy/deploy_autopin_test.go`
- `backend/modules/business/deploy/deploy_credential.go`
- `backend/modules/business/deploy/deploy_fixed_assets.go`
- `backend/modules/business/deploy/deploy_fixed_safety_test.go`
- `backend/modules/business/deploy/deploy_fixed_templates.go`
- `backend/modules/business/deploy/deploy_handler.go`
- `backend/modules/business/deploy/deploy_helpers.go`
- `backend/modules/business/deploy/deploy_import_export.go`
- `backend/modules/business/deploy/deploy_live_acceptance_test.go`
- `backend/modules/business/deploy/deploy_rollback.go`
- `backend/modules/business/deploy/deploy_seed_test.go`
- `backend/modules/business/deploy/deploy_service.go`
- `backend/modules/business/deploy/deploy_ssh_transport_test.go`
- `backend/modules/business/deploy/deploy_template_service.go`
- `backend/modules/business/deploy/deploy_tenant_isolation_test.go`
- `backend/modules/business/deploy/log_attempt_migration_test.go`
- `backend/modules/business/deploy/log_download.go`
- `backend/modules/business/deploy/permission_route_actions_test.go`
- `backend/modules/business/deploy/permission_routes.go`
- `backend/modules/business/deploy/read_scope_test.go`
- `backend/modules/business/deploy/remote_state_test.go`
- `backend/modules/business/deploy/remote_state.go`
- `backend/modules/business/deploy/resume_scope_revocation_test.go`
- `backend/modules/business/deploy/retire_lifecycle_test.go`
- `backend/modules/business/deploy/service_link_admission_test.go`
- `backend/modules/business/deploy/service_link_control_test.go`
- `backend/modules/business/deploy/service_link_http_test.go`
- `backend/modules/business/deploy/service_retire_admission_test.go`
- `backend/modules/business/deploy/service_transaction_test.go`
- `backend/modules/business/deploy/target_selection.go`
- `backend/modules/business/deploy/task_command_test.go`
- `backend/modules/business/deploy/task_command.go`
- `backend/modules/business/deploy/task_preview_test.go`
- `backend/modules/business/deploy/task_preview.go`
- `backend/modules/business/deploy/task_service_filter_test.go`
- `backend/modules/business/deploy/task_write_scope_test.go`
- `backend/modules/business/deploy/workbench_test.go`
- `backend/modules/business/deploy/worker_handoff_test.go`
- `backend/modules/business/deploy/worker_queue_recovery_test.go`
- `backend/modules/business/filedist/data_scope_test.go`
- `backend/modules/business/filedist/data_scope.go`
- `backend/modules/business/filedist/distribution_lifecycle_test.go`
- `backend/modules/business/filedist/distribution_lifecycle.go`
- `backend/modules/business/filedist/distribution_service_test.go`
- `backend/modules/business/filedist/distribution_service.go`
- `backend/modules/business/filedist/filedist_handler.go`
- `backend/modules/business/filedist/permission_routes_test.go`
- `backend/modules/business/filedist/permission_routes.go`
- `backend/modules/business/filedist/queue_capacity_test.go`
- `backend/modules/business/filedist/s3_sftp_test.go`
- `backend/modules/business/filedist/seed.go`
- `backend/modules/business/filedist/sftp_client.go`
- `backend/modules/business/filedist/storage_service.go`
- `backend/modules/business/filedist/target_selection.go`
- `backend/modules/business/filedist/transfer_claim_failure_test.go`
- `backend/modules/business/filedist/transfer_engine.go`
- `backend/modules/business/k8s/capability_error_test.go`
- `backend/modules/business/k8s/configmap/configmap.go`
- `backend/modules/business/k8s/helm/helm_cli_other.go`
- `backend/modules/business/k8s/helm/helm_executor_test.go`
- `backend/modules/business/k8s/helm/helm_executor.go`
- `backend/modules/business/k8s/helm/helm_test.go`
- `backend/modules/business/k8s/ingress/ingress_crud.go`
- `backend/modules/business/k8s/ingress/ingress.go`
- `backend/modules/business/k8s/install/install_executor.go`
- `backend/modules/business/k8s/k8s_seed.go`
- `backend/modules/business/k8s/namespace/namespace_service.go`
- `backend/modules/business/k8s/permission_routes_test.go`
- `backend/modules/business/k8s/permission_routes.go`
- `backend/modules/business/k8s/pkg/client_factory.go`
- `backend/modules/business/k8s/pkg/oidc_federation.go`
- `backend/modules/business/k8s/rbac/grant_service.go`
- `backend/modules/business/k8s/rbac/handler.go`
- `backend/modules/business/k8s/rbac/rbac_architecture_test.go`
- `backend/modules/business/k8s/rbac/rbac.go`
- `backend/modules/business/k8s/rbac/sync_controller.go`
- `backend/modules/business/k8s/rbac/templates.go`
- `backend/modules/business/k8s/secret/secret.go`
- `backend/modules/business/k8s/service/handler.go`
- `backend/modules/business/k8s/service/mutation_admission_lock_test.go`
- `backend/modules/business/k8s/service/mutation_contract_test.go`
- `backend/modules/business/k8s/service/service.go`
- `backend/modules/business/k8s/storage/storage.go`
- `backend/modules/business/k8s/sync/engine.go`
- `backend/modules/business/k8s/sync/k8s_discovery.go`
- `backend/modules/business/k8s/sync/lease.go`
- `backend/modules/business/k8s/sync/lineage.go`
- `backend/modules/business/k8s/sync/ownership.go`
- `backend/modules/business/k8s/sync/sync_center_test.go`
- `backend/modules/business/k8s/workload/workload_handler.go`
- `backend/modules/business/k8s/workload/workload_service.go`
- `backend/modules/business/k8s/workload/workload_yaml.go`
- `backend/modules/business/observability/alert_evaluator_chain_test.go`
- `backend/modules/business/observability/alert_evaluator.go`
- `backend/modules/business/observability/alert_rule_service.go`
- `backend/modules/business/observability/audit_policy.go`
- `backend/modules/business/observability/dashboard_summary.go`
- `backend/modules/business/observability/datasource_explore.go`
- `backend/modules/business/observability/datasource_live_acceptance_test.go`
- `backend/modules/business/observability/datasource_service.go`
- `backend/modules/business/observability/migration_recovery.go`
- `backend/modules/business/observability/notification_network_test.go`
- `backend/modules/business/observability/notification_service.go`
- `backend/modules/business/observability/p0_security_regression_test.go`
- `backend/modules/business/observability/query_expression.go`
- `backend/modules/business/observability/query_workspace_handler_test.go`
- `backend/modules/business/observability/query_workspace_handler.go`
- `backend/modules/business/observability/query_workspace_lifecycle_test.go`
- `backend/modules/business/observability/query_workspace_maintenance.go`
- `backend/modules/business/observability/query_workspace_owner_lifecycle_extended_test.go`
- `backend/modules/business/observability/query_workspace_service.go`
- `backend/modules/business/observability/schema_readiness.go`
- `backend/modules/business/observability/seed.go`
- `backend/modules/business/observability/target_probe.go`
- `backend/modules/business/observability/tenant_isolation_test.go`
- `backend/modules/business/opsinit/cmdb_credential_adapter.go`
- `backend/modules/business/opsinit/dashboard_provider.go`
- `backend/modules/business/opsinit/extension_lifecycle.go`
- `backend/modules/business/opsinit/idempotency_middleware_test.go`
- `backend/modules/business/opsinit/idempotency_middleware.go`
- `backend/modules/business/opsinit/opsinit.go`
- `backend/modules/business/service/catalog_review_test.go`
- `backend/modules/business/service/permission_routes.go`
- `backend/modules/business/service/retire_admission_test.go`
- `backend/modules/business/service/seed_migrate_test.go`
- `backend/modules/business/service/seed.go`
- `backend/modules/business/service/service.go`
- `backend/modules/business/service/state_transaction_test.go`
- `backend/modules/business/shared/transaction/transaction_test.go`
- `backend/modules/business/shared/transaction/transaction.go`
- `frontend/src/modules/business/bizscope/BizScopeDetail.tsx`
- `frontend/src/modules/business/bizscope/BizScopeList.tsx`
- `frontend/src/modules/business/bizscope/EnvironmentForm.tsx`
- `frontend/src/modules/business/cicd/argocd/ArgoCDAppDetailDrawer.tsx`
- `frontend/src/modules/business/cicd/argocd/ArgoCDList.tsx`
- `frontend/src/modules/business/cicd/argocd/ArgoCDResourceFlowGraph.tsx`
- `frontend/src/modules/business/cmdb/group/CmdbGroupList.tsx`
- `frontend/src/modules/business/cmdb/host/CmdbHostDetail.tsx`
- `frontend/src/modules/business/deploy/deploy.css`
- `frontend/src/modules/business/deploy/package/DeployPackageList.tsx`
- `frontend/src/modules/business/deploy/task/DeployExecutionWorkbench.tsx`
- `frontend/src/modules/business/deploy/task/DeployLogDownload.tsx`
- `frontend/src/modules/business/deploy/task/DeployTargetSelector.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskDetailPanels.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskList.tsx`
- `frontend/src/modules/business/deploy/task/deployTaskListHelpers.ts`
- `frontend/src/modules/business/deploy/task/DeployTaskPreview.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskWorkbenchModal.tsx`
- `frontend/src/modules/business/deploy/task/deployWorkbenchState.ts`
- `frontend/src/modules/business/deploy/task/useDeployTaskRouteIntents.ts`
- `frontend/src/modules/business/deploy/task/useDeployTaskSnapshot.ts`
- `frontend/src/modules/business/deploy/template/DeployTemplateList.tsx`
- `frontend/src/modules/business/deploy/template/deployTemplateListForm.tsx`
- `frontend/src/modules/business/deploy/template/TemplateDagCanvas.tsx`
- `frontend/src/modules/business/filedist/api.ts`
- `frontend/src/modules/business/filedist/DistributionTaskList.tsx`
- `frontend/src/modules/business/filedist/filedist.css`
- `frontend/src/modules/business/filedist/FiledistDetail.tsx`
- `frontend/src/modules/business/filedist/FileLibraryPage.tsx`
- `frontend/src/modules/business/filedist/fingerprintReview.ts`
- `frontend/src/modules/business/filedist/taskState.ts`
- `frontend/src/modules/business/k8s/api.ts`
- `frontend/src/modules/business/k8s/cluster/ClusterDetail.tsx`
- `frontend/src/modules/business/k8s/components/K8sContextBar.tsx`
- `frontend/src/modules/business/k8s/ingress/IngressList.tsx`
- `frontend/src/modules/business/k8s/rbac/K8sOidcWorkbench.tsx`
- `frontend/src/modules/business/k8s/rbac/K8sRbacConsole.tsx`
- `frontend/src/modules/business/k8s/release/ReleaseList.tsx`
- `frontend/src/modules/business/k8s/service/serviceDraft.ts`
- `frontend/src/modules/business/k8s/service/ServiceEditor.tsx`
- `frontend/src/modules/business/k8s/service/ServiceList.tsx`
- `frontend/src/modules/business/k8s/sync/K8sSyncCenter.tsx`
- `frontend/src/modules/business/k8s/workload/PodLogViewer.tsx`
- `frontend/src/modules/business/k8s/workload/WorkloadDetailDrawer.tsx`
- `frontend/src/modules/business/observability/AlertCenter.tsx`
- `frontend/src/modules/business/observability/alertCenterColumns.tsx`
- `frontend/src/modules/business/observability/AlertCenterPanels.tsx`
- `frontend/src/modules/business/observability/api.ts`
- `frontend/src/modules/business/observability/LogExplorer.tsx`
- `frontend/src/modules/business/observability/LogResultPanels.tsx`
- `frontend/src/modules/business/observability/logResults.ts`
- `frontend/src/modules/business/observability/MonitoringCenter.tsx`
- `frontend/src/modules/business/observability/observabilityDeepLink.ts`
- `frontend/src/modules/business/observability/QueryWorkspaceHistory.tsx`
- `frontend/src/modules/business/observability/queryWorkspaceState.ts`
- `frontend/src/modules/business/observability/TraceExplorer.tsx`
- `frontend/src/modules/business/observability/TraceWaterfall.tsx`
- `frontend/src/modules/business/observability/traceWaterfallUtils.ts`
- `frontend/src/modules/business/service/ServiceCatalog.tsx`
- `frontend/src/modules/business/service/ServiceCatalogModals.tsx`
- `frontend/src/modules/business/service/ServiceInstanceDetails.tsx`
- `frontend/src/modules/business/shared/BusinessDetailError.tsx`
- `frontend/src/modules/business/shared/dashboardWidgets.ts`
- `frontend/src/modules/business/shared/OperationalLogPanel.tsx`
- `frontend/src/modules/business/shared/ops-shared.css`
- `frontend/src/modules/business/shared/opsCommandPalette.ts`
- `frontend/src/modules/business/shared/opsContextStore.ts`
- `frontend/src/modules/business/shared/OpsHomeWidgets.tsx`
- `frontend/src/modules/business/shared/targetSelector.ts`
- `frontend/tests/smoke/business/service/ServiceCatalog.nav.spec.ts`
- `frontend/tests/unit/business/shared/shared-ui-primitives.test.tsx`
- `tests/scripts/ci-workflow-dispatch.test.mjs`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `frontend/src/modules/auth/login/*`
- `sonar-project.properties`

## Implementation Notes

- 将 605 个未决 `CODE_SMELL` 按模块切分为 8 个严格无文件交集的分片（`B1..B4` 后端分片 + `F1..F4` 前端/测试分片），全部采用结构性重构完成，零新增 `// NOSONAR` 或 `eslint-disable` 可维护性压制，仓库重复率从 `1.3%` 进一步下降至 `0.83%`。
- 所有 GORM `Where/Order/Select/Table` 提取的重复 SQL 片段一律声明为包级 `const`（非 `var`），满足 `scripts/check-gorm-sql-literal.mjs` 静态门禁；新增局部样式文件 `frontend/src/modules/business/cicd/argocd/ArgoCDResourceFlowGraph.css` 归属 `frontend/src/modules/business` 业务 Overlay 路径，`!important` 计数保持 `0 / 0`，`check:business-ui-contract` 140 个文件 `0` 阻塞项。

## Verification Plan

- 运行 `gofmt`、`go vet ./...`、`golangci-lint run --timeout=10m --new-from-rev=main ./modules/business/...` 与 31 个业务域 Go 包隔离 MySQL/Redis 单元测试。
- 运行 `npm run check:shared-drift`、`npm run check:gorm-sql-literal`、`npm run check:business-boundaries`、`npm run check:business-overlay`、`npm run check:business-ui-contract`、`npm run check:duplication`、`npm run check:encoding` 与全套 L2 Harness 严格检查。
- 运行 `frontend` 的 `type-check`、`lint`、75 文件 Vitest 单测、15 道 `prebuild` + `vite build` 及真实后端隔离栈 Playwright 业务烟测，并在 PR 与 `main` 分支验证 SonarCloud Quality Gate `OK` 且未决问题数为 `0`。

### Acceptance Criteria

- A1 全部 605 个历史 SonarCloud Code Smells 通过真实代码重构清零，未修改 `sonar-project.properties` 且未新增 `// NOSONAR` 或 `eslint-disable` 压制可维护性异味。
- A2 `check:shared-drift` 901 个共享文件 0 意外漂移，`go vet ./...`、`golangci-lint`（`0 issues`）、31 个业务 Go 包隔离库单测、`check:gorm-sql-literal`、`check:duplication`（`0.83%`）、`check:business-ui-contract`、75 文件 529 用例 Vitest 单测与 15 项 `prebuild` + Vite 构建全部通过。
- A3 真实后端隔离栈 Playwright 业务烟测与独立 L2 代码评审通过，合入 `main` 后 SonarCloud Quality Gate 为 `OK` 且主干未决 Issue 总数为 `0`。

## Linkage

- Task ID: `2026-12-09-ops-sonarcloud-605-smells-zero`
- Task Manifest: `.harness/tasks/2026-12-09-ops-sonarcloud-605-smells-zero/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: none
- Evidence Directory: `.harness/evidence/2026-12-09-ops-sonarcloud-605-smells-zero/`
- Review File: `.harness/evidence/2026-12-09-ops-sonarcloud-605-smells-zero/review.md`

## Evidence Required

- `summary.md` 与 `commands.json` 记录静态门禁、隔离库 Go 单测、Vitest 全量单测、15 项 prebuild 构建及隔离真后端 Playwright 业务烟测回执。
- `review.md` 记录独立只读子代理 L2 评审结论。

## Human Gates

- 维护者最终视觉与功能验收。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
