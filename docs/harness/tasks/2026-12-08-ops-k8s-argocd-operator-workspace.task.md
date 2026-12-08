---
title: "K8s 独立工作区（异常定位与集群权限核对）及 Argo CD 发布反馈优化"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-12-08
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_K8S_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ARGOCD_MODULE_DESIGN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-12-08-ops-k8s-argocd-operator-workspace

## Goal

承接 `2026-12-07-ops-deploy-operator-workbench` Follow-up #3 与 `2026-12-07-ops-golden-path-closure` K8s/Argo CD 深化收口：以开发者「指定命名空间内定位工作负载异常」（对标 KubeSphere 项目视角）和管理员「切换集群、确认权限与资源范围」（对标 Rancher 集群视角）两条真实运维路径走查并优化 `business/k8s` 工作台，同时补齐 `business/cicd/argocd` 应用同步状态、Manifest Diff 差异感知与发布结果反馈闭环。

## Primary Layer

business/*

## Dependency Layers

Ops 业务域拥有 `business/k8s`（集群、上下文切换栏、工作负载与详情抽屉、RBAC/OIDC 访问控制台）与 `business/cicd/argocd`（GitOps 应用列表与详情抽屉）的页面交互和深链联动。平台层壳层、标准列表/抽屉组件、系统域权限（`business:k8s:cluster:*`、`business:k8s:workload:*`、`business:k8s:rbac:*`、`business:k8s:oidc:*`、`business:cicd:argocd:*`）及国际化基础设施按锁定 Base 合同消费。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `DESIGN.md`
- `docs/designs/BUSINESS_K8S_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_ARGOCD_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`
- `docs/standards/FRONTEND-UI-DESIGN-STANDARD.md`

## Scope

### In

- **开发者路径（指定命名空间内定位工作负载异常）**：在 `WorkloadList.tsx` 增加异常工作负载汇总指标、状态筛选与「仅看异常」一键过滤（支持 `?status=abnormal` 深链）、副本缺口非颜色+语义标签标记、以及「异常排障」与内联 `Pods` / `事件` 快捷入口；在 `WorkloadDetailDrawer.tsx` 概览面板前置「异常诊断摘要」（聚合 Warning 事件与非 Running / 重启 Pod）并默认自动选中异常 Pod 以便一键打开实时日志。
- **管理员路径（切换集群、确认权限与资源范围）**：在 `K8sContextBar.tsx` 切换集群时直观展示当前集群健康状态、业务域归属、可访问命名空间范围数量，并提供权限门控的「资源范围」（集群详情）与「权限核对」（集群访问控制）一键跳转；在 `ClusterList.tsx` 补充行级「工作负载」「权限核对」快捷入口并清理内联样式；在 `K8sAccessPage.tsx`、`K8sRbacConsole.tsx`、`K8sOidcWorkbench.tsx` 支持 `?clusterId=` 与 `?tab=` 上下文深链水合及当前集群有效授权/租户边界/未确认漂移核对摘要。
- **Argo CD 发布结果反馈优化**：在 `ArgoCDList.tsx` 增加未同步（`OutOfSync`）与健康降级应用汇总指标及异常快筛（并清理历史弹窗内联样式）；在 `ArgoCDAppDetailDrawer.tsx` 概览页增加「发布与同步结果反馈」横幅，主动感知 Manifest Diff 差异资源数并提供一键查看配置差异、最近同步修订/错误原因反馈以及一键跳转目标命名空间 K8s 工作负载排障。
- 同步更新 5 语言业务资源（`zh-CN`、`en-US`、`ja-JP`、`ko-KR`、`fr-FR` 源码 JSON 与生成 fallback）、单元测试、K8s/Argo CD 浏览器烟测与 115 真机端到端验收。

### Out

- 服务目录去重与部署实例监控二轮联动（已由第一阶段 `2026-12-08-ops-service-catalog-monitoring-linkage` 独立承接）。
- 共享侧栏父菜单展开与高亮机制（已由第二阶段 `pantheon-base` `2026-12-08-base-sidebar-submenu-expansion-and-focus` 独立承接）。
- `foundation-release.lock.json`、Base 共享源码、系统域权限模型与已发布数据库迁移。

## Expected Files

### Create

- `docs/harness/tasks/2026-12-08-ops-k8s-argocd-operator-workspace.task.md`
- `.harness/tasks/2026-12-08-ops-k8s-argocd-operator-workspace/manifest.json`
- `frontend/tests/unit/business/k8s/workload-anomaly-triage.test.tsx`
- `.harness/evidence/2026-12-08-ops-k8s-argocd-operator-workspace/summary.md`
- `.harness/evidence/2026-12-08-ops-k8s-argocd-operator-workspace/commands.json`
- `.harness/evidence/2026-12-08-ops-k8s-argocd-operator-workspace/review.md`

### Modify

- `frontend/src/modules/business/k8s/workload/WorkloadList.tsx`
- `frontend/src/modules/business/k8s/workload/WorkloadDetailDrawer.tsx`
- `frontend/src/modules/business/k8s/components/K8sContextBar.tsx`
- `frontend/src/modules/business/k8s/cluster/ClusterList.tsx`
- `frontend/src/modules/business/k8s/rbac/K8sAccessPage.tsx`
- `frontend/src/modules/business/k8s/rbac/K8sRbacConsole.tsx`
- `frontend/src/modules/business/k8s/rbac/K8sOidcWorkbench.tsx`
- `frontend/src/modules/business/cicd/argocd/ArgoCDList.tsx`
- `frontend/src/modules/business/cicd/argocd/ArgoCDAppDetailDrawer.tsx`
- `frontend/src/modules/business/k8s/locales/zh-CN.json`
- `frontend/src/modules/business/k8s/locales/en-US.json`
- `frontend/src/modules/business/k8s/locales/ja-JP.json`
- `frontend/src/modules/business/k8s/locales/ko-KR.json`
- `frontend/src/modules/business/k8s/locales/fr-FR.json`
- `frontend/src/modules/business/v12locales/zh-CN.json`
- `frontend/src/modules/business/v12locales/en-US.json`
- `frontend/src/modules/business/v12locales/ja-JP.json`
- `frontend/src/modules/business/v12locales/ko-KR.json`
- `frontend/src/modules/business/v12locales/fr-FR.json`
- `frontend/src/i18n/resources/business/zh-CN.ts`
- `frontend/src/i18n/resources/business/en-US.ts`
- `frontend/src/i18n/resources/business/ja-JP.ts`
- `frontend/src/i18n/resources/business/ko-KR.ts`
- `frontend/src/i18n/resources/business/fr-FR.ts`
- `frontend/tests/unit/business/k8s/k8s-context-and-rbac-sync.test.tsx`
- `frontend/tests/unit/business/cicd/argocd-detail.test.tsx`
- `frontend/tests/smoke/business/k8s/k8s-pages.spec.ts`

### Do Not Touch

- `foundation-release.lock.json`、Base 共享源码、系统域权限模型、已发布迁移与生产环境。

## Implementation Notes

- Minimal Complexity Rung：完全复用既有 `/business/k8s/*`（clusters、namespaces、workloads、pods、events、logs、rbac grants/tenant-grants/drifts、oidc）与 `/business/cicd/argocd/*`（applications、sync-status、diff、resource-tree、history）接口及 `ops-shared.css` 语义样式，不新增后端表或冗余端点，且消除 `ClusterList.tsx` 与 `ArgoCDList.tsx` 中的残余内联样式。
- `K8sContextBar` 与 `K8sRbacConsole` 通过 `useInRouterContext()` 隔离路由跳转子组件，确保不带 `<MemoryRouter>` 的既有组件单测零改动兼容，同时在真实路由下支持跨页集群上下文深链传递。

## Verification Plan

- Ops 根目录运行 `npm run check:task-packet`、`npm run check:docs-frontmatter`、`npm run check:ui-quality-gate`、`npm run check:business-ui-contract`、`npm run check:business-overlay`、`npm run check:shared-drift`。
- `frontend` 运行 `npm run type-check`、`npm run lint`、`npm run build`、`npm run audit:i18n-locales`、`npm run test:unit`、`npm run test:smoke:business:k8s`。
- 115 真机 k3s 与 Argo CD 端到端浏览器实测：走查①开发者在指定命名空间内筛选异常工作负载、查看 Warning 事件与异常 Pod 日志；②管理员切换集群、确认业务域与命名空间范围并跳转核对集群 RBAC 授权/漂移；③Argo CD 应用查看同步/健康状态、Manifest Diff 差异与发布反馈并跳回 K8s 工作负载，采集 `1440×900` 与 `390×844` 明暗主题截图。

### Acceptance Criteria

- A1 开发者在 K8s 工作负载页可按命名空间与异常状态一键筛选未就绪/副本缺口工作负载，打开详情抽屉即展示 Warning 事件与异常 Pod 诊断摘要，且日志页默认选中异常 Pod。
- A2 管理员在集群切换栏或集群列表可直观查看集群状态、业务域归属与命名空间范围，一键跳转至集群资源范围详情或预选该集群的 RBAC/OIDC 权限核对页（`?clusterId=`），准确呈现有效授权、租户边界与漂移统计；无权限角色不暴露未授权入口。
- A3 Argo CD 应用列表展示未同步与异常汇总并支持快筛；应用详情概览页清晰区分已同步健康、配置漂移待同步（含差异资源数与一键看 Diff）、同步进行中、同步/健康失败（含具体错误反馈），并支持一键定位目标命名空间 K8s 工作负载。
- A4 5 语言本地化审计、单测、K8s 烟测、UI 契约门禁及桌面/窄屏明暗真机渲染证据全部通过。

## Linkage

- Task ID: `2026-12-08-ops-k8s-argocd-operator-workspace`
- Task Manifest: `.harness/tasks/2026-12-08-ops-k8s-argocd-operator-workspace/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: none
- Evidence Directory: `.harness/evidence/2026-12-08-ops-k8s-argocd-operator-workspace/`
- Review File: `.harness/evidence/2026-12-08-ops-k8s-argocd-operator-workspace/review.md`

## Evidence Required

- `summary.md` 记录开发者异常定位、管理员集群权限核对与 Argo CD 发布反馈优化的候选验证结果及残余缺口；`commands.json` 记录验证命令与浏览器真机证据。
- `review.md` 记录独立评审结论，重点核查权限门控、深链上下文一致性、非颜色状态可读性与零越权/零内联样式合规性。

## Human Gates

- 维护者最终视觉与功能验收：按开发者与集群管理员双视角核验 K8s 工作台与 Argo CD 发布反馈体验。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
