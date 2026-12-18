---
title: Pantheon Ops 清库重建、固定部署初始化目录与 115 全链路验收
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-18
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md
---

# Task Packet: 2026-12-18-ops-fresh-db-acceptance-115

## Goal

清理 `pantheon-ops` 默认本地数据库并从空库重新启动前后端，把安装部署（Deploy）常见软件组件与任务模板固化为单独维护、启动幂等的初始化数据；使用 115 真机执行从 CMDB 到监控的完整验收流程并保留验收数据；把验收固化为可重复执行的 Playwright E2E 脚本，修复验收暴露的可见 i18n 键问题，并留存渲染证据与独立评审。

## Primary Layer

business/*

## Dependency Layers

- `platform`: local backend/frontend runtime, MySQL/Redis, shared migration and contract infrastructure.
- `business/*`: Deploy seed catalog, CMDB, BizScope, Service Catalog, FileDist, K8s, Observability, acceptance spec and i18n fixes.

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: ui-runtime
- Delivery Tier: L2
- Priority: P1
- Coverage Dimensions:
  - behaviour
  - maintainability
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md`

## Baseline

- Ops main: `f85805304f049669c8f53e7bba8d7233d889894e`
- Foundation: `pantheon-base-v0.26.2` / `be15c0750a9b67f95ffe5a4588104abbfd7c285b`
- VERSION: `0.26.2`

## Scope

### In

- 备份旧本地 `pantheon_ops` 数据到忽略目录，停止服务后重建空库；后端以版本化迁移（`PANTHEON_AUTO_MIGRATE=false`）从空库启动，前端重启并保持可访问。
- 将默认 Deploy 组件/任务模板目录存放在独立 JSON 文件 `backend/modules/business/deploy/default_catalog_seed.json`，启动时幂等写入 7 个固定组件包与 8 个任务模板（含免组件依赖的“Linux 主机基础巡检”编排模板），已存在记录不覆盖。
- 新增 `frontend/tests/smoke/business/acceptance/ops-acceptance-115.spec.ts`、`frontend/playwright.acceptance.config.ts` 及 `npm run test:smoke:business:acceptance-115`：覆盖健康检查/登录、种子目录校验、115 真机 CMDB 真实 SSH 采集/错误指纹拒绝/主机指纹自动固定、CMDB 主机分组与标签管理（标签 CRUD/选项、主机关联、按标签过滤、分组 CRUD 与成员匹配）、BizScope 主机绑定（可用主机/解绑/重新绑定/列表/详情计数）、环境管理（创建/停用/启用/选项过滤/删除临时环境）、加密凭据采集、服务目录应用/服务/VM 实例、种子巡检模板 SSH 任务、文件分发上传/下载、115 k3s 集群注册/同步/命名空间/Deployment/Service/ConfigMap/Ingress、Prometheus 数据源/查询/监控目标/告警规则。
- 保留本次验收数据（host/label/group/scope/environment/credential/application/service/instance/task/file/cluster/namespace 资源/datasource/target/alertRule）供人工查看，并归档 22 张 1440 桌面渲染截图（目标地址与敏感值在截图前掩码）。
- 后续验收补充修复：工作区切换（系统管理/运维控制台）同步过滤侧栏菜单与命令面板；K8s Service 列表在未指定命名空间时按可读绑定命名空间逐个查询，避免 impersonated namespace-scoped RBAC 下的 403；验收脚本覆盖 CMDB 分组/标签、BizScope 主机绑定/环境管理、工作区菜单切换与 K8s 工作负载/服务/Ingress 页面；空库验收捕获到“环境定义存在时服务实例环境必须使用已定义环境编码”，验收数据使用 `prod` 环境编码与 `prod` 类型，临时环境创建/删除闭环通过。
- 修复验收发现的两个可见 i18n 问题：Deploy 模板标签 `jdk_systemd`/`prometheus_systemd` 缺少 5 语言翻译与生成 fallback；告警中心空态 key 缺少 `business.` 前缀。同步 Deploy 固定模板默认版本为仓库预置资产版本。
- 记录任务包、实施证据、命令清单、总结与独立只读评审。

### Out

- 创建 GitHub Organization、迁移仓库、启用 Merge Queue、推送/发布 release 或创建/合并 PR（本地提交按维护者明确要求执行）。
- 将密码、Token、SSH 私钥、kubeconfig 内容、目标地址或数据库备份写入仓库/证据。
- 删除或修改 115 上无关数据与既有服务；不执行会改动 115 既有 Nginx/Redis/Prometheus 的真实安装任务（本次执行的种子任务是只读巡检）。
- 为仓库未附带的 MySQL 二进制包伪造可运行资产；MySQL 种子组件保持停用并明确需上传离线包。

## Expected Files

### Create

- `backend/modules/business/deploy/default_catalog_seed.json`
- `backend/modules/business/deploy/deploy_default_seed.go`
- `backend/modules/business/deploy/deploy_default_seed_test.go`
- `frontend/playwright.acceptance.config.ts`
- `frontend/tests/smoke/business/acceptance/ops-acceptance-115.spec.ts`
- `.harness/tasks/2026-12-18-ops-fresh-db-acceptance-115/manifest.json`
- `docs/harness/tasks/2026-12-18-ops-fresh-db-acceptance-115.task.md`
- `.harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/acceptance-summary.json`
- `.harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/acceptance-run.log`
- `.harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/ui/*.png`
- `.harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/summary.md`
- `.harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/commands.json`
- `.harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/review.md`

### Modify

- `backend/modules/business/deploy/deploy.go`
- `backend/modules/business/k8s/service/service.go`
- `backend/modules/business/k8s/service/mutation_contract_test.go`
- `docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.en.md`
- `frontend/package.json`
- `frontend/tests/smoke/README.md`
- `frontend/src/modules/business/deploy/catalog.ts`
- `frontend/src/modules/business/deploy/locales/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.json`
- `frontend/src/i18n/resources/business/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.ts`
- `frontend/src/modules/business/observability/AlertCenterPanels.tsx`
- `frontend/src/core/layout/AppLayout.tsx`（共享壳层菜单过滤；同一修复已落到 sibling `pantheon-base` 工作树，正式 foundation release 同步显式延期）
- `frontend/src/core/layout/useLayoutMenu.tsx`（共享壳层菜单过滤；同上）
- `frontend/src/core/workspace/registry.ts`（共享工作区菜单前缀过滤 helper；同上）
- `frontend/tests/unit/core/layout/useLayoutMenu.test.tsx`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `foundation-release.lock.json`
- `backend/modules/system/**`
- `backend/modules/business/deploy/migrations/**`
- 除上述 3 个共享壳层工作区菜单过滤文件外，其他 `frontend/src/core/**` / `pantheon-base/**` 仅在 sibling `pantheon-base` 工作树中修复并验证，不直接复制其他共享文件到 Ops

## Implementation Notes

- 最小复杂度：复用现有 `contracts.FuncModule` 启动时序与固定模板安全校验，新增单个嵌入 JSON 和幂等 seed 函数；验收脚本复用现有 Playwright API/auth/live-env helper 与 `run-smoke-suite.mjs` 入口。
- 种子文件放在模块目录直接文件而非新子目录：`cleanup-generated-modules.mjs` 会把 `backend/modules/business` 下未跟踪的新子目录当作生成产物清理，直接文件在提交前后均安全。
- 验收保留数据而非清理；`run-smoke-suite.mjs` 仅清理生成模块注册表与既有 fixture scope，不会清理本任务数据。
- 验收脚本对重复执行做了集群/命名空间/应用/服务/数据源等幂等处理；如要得到单份干净演示数据，清库重启后执行一次即可。
- 空库首次启动使用版本化迁移，`/api/v1/health` 的 `database/migrations/redis` 均为 `ok`。

## Verification Plan

- 清库与重建：`node .tmp/reset-db.cjs`（本地忽略脚本）→ `go build` → 启动后端并等待 `/api/v1/health` 200 → 前端 `127.0.0.1:5173` 可访问。
- `cd frontend && npm run test:smoke:business:acceptance-115`（runner 自动启动 5174 Vite，Playwright acceptance spec 1/1 PASS）。
- 后端定向测试：`go test -count=1 ./modules/business/deploy -run 'TestSeedDefaultCatalog|TestSeedDeploy|TestFixedTemplate|TestDeployPackageFixedTemplateRoundTrip|TestDeployTemplateTaskSSHExecutorRunsScriptStepsWithChecks'`；`go test ./modules/business/k8s/service -count=1`（含命名空间级 Service 列表回归测试）。
- 前端静态门禁：目标文件 ESLint、`type-check`、`check:i18n-hardcode`、`check:i18n-generated-scope`、`audit:i18n-locales`、`check:smoke-coverage-contract`、`check:smoke-web-base`；`npx vitest run tests/unit/core/layout/useLayoutMenu.test.tsx`（含 3 条工作区菜单过滤测试）。
- Base 工作树：同一共享壳层菜单过滤修复在 `../pantheon-base` 通过目标文件 ESLint、`useLayoutMenu` Vitest 12/12 与 `npm run type-check`；正式 foundation release 同步显式延期。
- Ops 契约扫描：`check:business-overlay`、`check:business-boundaries`、`check:shared-drift`（显式记录 3 个共享壳层菜单过滤文件待 foundation release 同步）。
- Harness 门禁：`check:structure`、`check:encoding`、`check:docs-frontmatter`、`check:task-packet`、`check-evidence`、`check-review --strict`、method consumption。

## Evidence Required

- `.harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/acceptance-summary.json`
- `.harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/acceptance-run.log`
- `.harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/ui/*.png`
- `.harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/summary.md`
- `.harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/commands.json`
- `.harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/review.md`

## Human Gates

- 维护者指令：清理 pantheon-ops 默认数据库并重启前后端；以新库 + 115 真机跑通从 CMDB 到监控的验收，保留数据供视觉确认；把安装部署常见组件与任务模板固化为单独维护的初始化数据；把验收固化为可重复脚本。

## Acceptance Criteria

- [x] A1 旧默认库已备份并重建为空库，版本化迁移成功，`/api/v1/health` database/migrations/redis 全部 `ok`，前后端已重启。
- [x] A2 独立 JSON 目录在后端启动时幂等写入 7 个 Deploy 组件包与 8 个任务模板；重复启动/重跑不重复、不覆盖人工修改。
- [x] A3 `npm run test:smoke:business:acceptance-115` 1/1 PASS，覆盖 CMDB 主机分组/标签、BizScope 主机绑定/环境管理、真实采集到监控全链路、工作区菜单切换与 K8s 工作负载/服务/Ingress 页面，且不依赖临时 Python 脚本。
- [x] A4 验收数据保留（每条流程 1 份记录）并归档 22 张桌面渲染截图，目标地址/敏感值已掩码。
- [x] A5 验收暴露的原始 i18n key 已修复，5 语言生成 fallback 同步，前端 lint/type-check/i18n/smoke 契约检查通过。
- [x] A6 任务包、总结、命令证据与独立只读评审完成，证据无敏感信息泄漏，前后端仍运行供人工确认。
- [x] A7 工作区切换（系统管理↔运维控制台）侧栏/命令面板菜单随首页联动切换；K8s Service 未指定命名空间时按可读绑定命名空间查询不再 403；共享壳层修复在 sibling Base 工作树落地并显式登记 foundation release 同步延期。

## Linkage

- Task ID: `2026-12-18-ops-fresh-db-acceptance-115`
- Task Manifest: `.harness/tasks/2026-12-18-ops-fresh-db-acceptance-115/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/`
- Review File: `.harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/review.md`
- Plan References: `docs/PROJECT_INHERITANCE.md`, `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`, `docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md`

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX refreshed
