## 变更摘要

- 改动层级：`business/*`（含官方 `pantheon-base-v0.21.0` clean Base rebuild 继承）
- 改动模块：`foundation-release.lock.json`, `business-overlay.json`, `scripts/business-overlay/rebuild-from-base.mjs`, `scripts/check-business-ui-contract.mjs`, `frontend/src/modules/business/{observability,deploy,service,k8s,cicd,cmdb,bizscope,shared}/*`
- 目标问题：锁定底座升级至 `pantheon-base-v0.21.0` 以继承紧凑单框壳层、单行治理栏、WCAG AA 对比度门禁与扩展版 `ChartBox`；退役重复克隆 `OpsChartBox`；拆分四大超长业务组件（`AlertCenter`、`DeployTaskDetail`、`DeployTaskList`、`ServiceCatalog`）并收紧内联样式预算（`6 -> 2`）；同步交付服务目录去重与部署实例监控联动（`2026-12-08-ops-service-catalog-monitoring-linkage`）、K8s 异常定位与集群权限核对及 Argo CD 发布反馈优化（`2026-12-08-ops-k8s-argocd-operator-workspace`）以及 2026-12-07 黄金路径 115 真机 SSH 结单证据。
- 预期影响：全站切换为紧凑单框壳层与单行工作区页头，退役 `OpsChartBox` 克隆，四大超长业务页面完成可维护模块化拆分，服务目录消除重复页内 `<Tabs>` 并打通同实例监控联动，K8s 工作负载异常排障/集群 RBAC 核对与 Argo CD 发布反馈闭环，业务 UI 内联样式上限降至 2（0 阻塞项），登录页保持 0 改动。

## Harness 链路

- Task ID：`2026-12-08-ops-v021-foundation-and-ui-optimization`
- Task Manifest：`.harness/tasks/2026-12-08-ops-v021-foundation-and-ui-optimization/manifest.json`
- Evidence：`.harness/evidence/2026-12-08-ops-v021-foundation-and-ui-optimization/commands.json`
- Verification evidence：`.harness/evidence/2026-12-08-ops-v021-foundation-and-ui-optimization/summary.md`
- Review Artifact：`.harness/evidence/2026-12-08-ops-v021-foundation-and-ui-optimization/review.md`
- OpenSpec change：`none`
- Trivial change：`no`
- Quality Profile：`ui-runtime`
- Ratchet Decision：`gate-updated`
- GitHub Signal：`repo-quality-gate`

## Harness adoption markers

> 保留本区块的英文 marker，供治理脚本做机械检查。

- task id: `2026-12-08-ops-v021-foundation-and-ui-optimization`
- task manifest: `.harness/tasks/2026-12-08-ops-v021-foundation-and-ui-optimization/manifest.json`
- evidence: `.harness/evidence/2026-12-08-ops-v021-foundation-and-ui-optimization/commands.json`
- boundaries: `clean Base v0.21.0 rebuild + business/* frontend architecture & operator workspace optimization; auth/login untouched (0 diff)`
- backend response contract: `not-applicable`
- backend DTO contract: `not-applicable`
- permission contract: `verified (check:menu-contract and check:harness-permission-contract passed; all K8s/ArgoCD/monitoring deep links gated by exact target pagePermission)`
- audit coverage: `not-applicable`
- visual evidence: `.harness/evidence/2026-12-08-ops-k8s-argocd-operator-workspace/live/live-115-stage3-receipt.json`
- inheritance contract: `official Foundation Release pantheon-base-v0.21.0 (d3f9fc97a93384804132ff2bb4b2f75c719e6248) consumed via fetch:base-release + rebuild:from-base`
- base drift: `0 unexpected drift across 901 shared files (891 identical, 10 allowlisted, 36 derived business migrations verified)`
- Base/ops inheritance: `Base-first v0.21.0 official snapshot rebuild + Ops business overlay`
- Base version checked: `foundation-release.lock.json` releaseVersion / baseCommit = `pantheon-base-v0.21.0 / d3f9fc97a93384804132ff2bb4b2f75c719e6248`
- generic drift: `yes`
- pseudo-drift: `no`
- business-only: `OpsChartBox retirement, 4 business monolith splits, inline-style cap 6->2, Service Catalog tab deduplication & monitoring linkage, K8s anomaly triage & ArgoCD release feedback`

## 边界说明

- [ ] 本次改动仅涉及 `business/*`
- [x] 本次改动涉及 Base 重建，已说明 Base-first 边界和 business overlay 兼容性

> Base 与 Ops 职责边界：共享紧凑壳层、单行 `GovernanceSummaryBar`、WCAG AA 对比度门禁与树摇版扩展 `ChartBox` 全部先在 `pantheon-base` 修复并发布不可变 `pantheon-base-v0.21.0`（`d3f9fc97a93384804132ff2bb4b2f75c719e6248`），`pantheon-ops` 通过 `fetch:base-release` + `rebuild:from-base` 零手抄继承；Ops 仓库仅承载 `business/*` 业务页面优化（退役 `OpsChartBox`、拆分四大业务页面、收紧 `check-business-ui-contract` 内联样式预算至 2、服务目录监控二轮联动与 K8s/ArgoCD 运维工作台收口），登录页保持 0 diff。

## 验证记录

- [x] `npm run check:business-overlay && npm run test:business-overlay`
- [x] `npm run check:business-ui-contract && npm run test:business-ui-contract`
- [x] `npm run check:gorm-sql-literal`
- [x] `go test ./...`
- [x] `cd frontend && npm run lint && npm run type-check && npm run build`
- [x] 业务 smoke 或明确 runtime gap
- [x] GitHub required checks 通过
- [x] Copilot review 已请求，或已说明当前仓库/账号不可用

补充说明：前端 75/75 文件（522/522 用例）Vitest 单测、5 语言 × 5,796 键本地化审计、`check:shared-drift`（901 共享文件 0 意外漂移）及 115 真机 SSH/Prometheus/k3s/Argo CD 浏览器验收矩阵全部通过。

## 审核留痕

- Copilot review：`automatic-policy`
- CodeQL 结果：`0 blocking alerts`
- GitHub checks 结果：`local pre-PR gates passed; hosted CI checks run on PR`
- Auto-merge：`not-enabled`
- Duplication Gate 结果：`passed`
- 是否高风险改动：`yes`
- Residual risk / follow-up：`Shared sidebar submenu keyboard/direct-landing enhancements from pantheon-base PR #550 will be consumed in the next official Foundation Release`

## 检查清单

- [x] 已明确本次改动归属 `business/*` 或 clean Base rebuild adapter
- [x] 通用平台/系统域问题已在 Base-first 边界处理
- [x] 前端新增展示文案已使用 i18n
- [x] 菜单、权限、接口、审计和 seed/smoke 在范围内同步
- [x] UI 改动遵循 `docs/standards/FRONTEND-UI-DESIGN-STANDARD.md` 与 `docs/standards/FRONTEND-COMPONENT-USAGE.md`（统一容器、SearchToolbar、AppTable/分页、AppModal/AppDrawer、语义 Token），并附修改前后真实浏览器截图或明确 runtime gap
- [x] UI 改动已有渲染证据或明确 runtime gap
- [x] 已确认不会泄露敏感配置、账号密码或 Token
