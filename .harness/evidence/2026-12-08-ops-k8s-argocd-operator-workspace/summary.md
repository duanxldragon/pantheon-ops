# Summary: 2026-12-08-ops-k8s-argocd-operator-workspace

## Scope & Implementation Overview

承接 `2026-12-07-ops-deploy-operator-workbench` Follow-up #3 与 `2026-12-07-ops-golden-path-closure` K8s/Argo CD 深化收口：围绕①开发者「指定命名空间内定位工作负载异常」（对标 KubeSphere 项目视角）、②集群管理员「切换集群、确认权限与资源范围」（对标 Rancher 集群视角）以及③Argo CD 应用同步状态、Manifest Diff 感知与发布结果反馈三条真实运维链路完成走查优化、单元与烟测回归及 115 真机 k3s / Argo CD 端到端浏览器验收。

## Key Changes

- **开发者路径——指定命名空间工作负载异常快速定位（`WorkloadList.tsx`、`WorkloadDetailDrawer.tsx`）**：
  - 在 `GovernanceSummaryBar` 新增「异常待排障」实时计数（准确排除有意缩容至 `0/0` 的 `scaled_down` 工作负载），在 `SearchToolbar` 增加运行状态下拉与「仅看异常 (N)」一键过滤（同时支持 `?status=abnormal` 深链水合与清空重置）。
  - 列表副本列对 `readyReplicas < replicas` 渲染非颜色文案+语义色标签（`ready/desired · 副本缺口`）；操作列保持 `Pods` 与 `事件` 内联直达，并对异常行前置内联「异常排障」入口。
  - `WorkloadDetailDrawer.tsx` 概览页前置「工作负载异常诊断摘要」区域（聚合副本就绪度、异常/重启 Pod 数、Warning 事件数及首条告警详情），提供「查看告警事件」「查看异常 Pod 日志」一键排障动作，且日志面板默认自动选中异常/崩溃重启 Pod（而非首个健康副本）；启用 `<Tabs destroyOnHide>` 保持非激活面板零残留 DOM 干扰。
- **管理员路径——切换集群、确认权限与资源范围（`K8sContextBar.tsx`、`ClusterList.tsx`、`K8sAccessPage.tsx`、`K8sRbacConsole.tsx`、`K8sOidcWorkbench.tsx`）**：
  - 修复 `K8sContextBar` 对父组件内联回调引用变化导致重复拉取 `/business/k8s/clusters` 的循环隐患（改用稳定 `useRef` 回调桥接）；在集群切换栏直观展示当前集群健康状态徽标、业务域归属标签与可访问命名空间范围数量，并通过 `useInRouterContext()` 安全提供权限门控的「资源范围」（集群详情）与「权限核对」（`/business/k8s/access?clusterId=`）快捷入口。
  - `ClusterList.tsx` 补充行级「工作负载」「权限核对」快捷跳转，并清理残余内联 `style={{ width: '100%' }}`。
  - `K8sAccessPage`、`K8sRbacConsole` 与 `K8sOidcWorkbench` 支持 `?clusterId=` 与 `?tab=rbac|oidc` URL 深链双向水合（无 Router 单测零改动兼容），并在 RBAC 控制台顶部新增「当前集群权限与资源范围核对」摘要条（汇总当前集群范围、生效授权数、租户命名空间边界数、漂移/失败待处理数及跨页快捷跳转），同步清理 `K8sOidcWorkbench` 两处内联宽度样式。
- **Argo CD 发布与同步结果反馈闭环（`ArgoCDList.tsx`、`ArgoCDAppDetailDrawer.tsx`）**：
  - `ArgoCDList.tsx` 汇总栏新增「配置待同步（OutOfSync）」与「健康降级/异常」指标，搜索栏新增「仅看未同步/异常 (N)」快筛，并将历史记录弹窗 `style={{ width: 760 }}` 收敛为平台标准 `size="lg"`。
  - `ArgoCDAppDetailDrawer.tsx` 打开概览时主动加载 Manifest Diff 与发布历史，渲染「GitOps 发布与同步结果反馈」横幅，清晰区分 `Synced & Healthy`、`OutOfSync`（直接呈现差异资源项数与一键「查看配置差异」）、`Running/Progressing` 与 `Failed/Degraded`（聚合 `operationMessage` / `lastError` / 最近失败历史信息），并提供一键「定位命名空间工作负载」跳转回 K8s 工作负载工作区。
- **5 语言资源、单测、烟测与 115 真机验收**：
  - 补齐 `business.k8s.workload.status.{degraded,not_ready,failed}` 及全部新增 K8s/Argo CD 词条至 5 语言源码 JSON 与生成 fallback（5,796 键全绿）。
  - 单测 `workload-anomaly-triage.test.tsx`（1/1）、`k8s-context-and-rbac-sync.test.tsx`（6/6）、`argocd-detail.test.tsx`（2/2）全部通过；Playwright `k8s-pages.spec.ts` **20/20 全部通过**。
  - 115 真机 k3s（`v1.37.2+k3s1`）与 Argo CD（`v3.1.7` + 集群内 Gitea `accept/accept-repo.git`）端到端浏览器验收：12 张 `1440×900` / `390×844` 明暗截图全部 `0px` 溢出、`0` 裸 i18n 键、`0` 控制台/页面错误，临时受管命名空间 `pantheon-accept`、Argo CD 应用与隔离库在 `finally` 中 100% 清理完毕。

## Residual Risks & Explicit Gaps

- 任务保持 `in-progress`，等待维护者最终双视角（开发者 / 集群管理员）视觉与功能验收（Touchpoint ③）。

## Closeout (2026-12-15)

- Disposition: `completed`.
- Basis: K8s 工作负载异常定位、集群权限核对与 Argo CD 发布反馈已完成单测、真机 115 验收和独立评审；维护者通过 2026-12-15 收口指令确认接受。
- Evidence: historical implementation, verification, and review artifacts above remain preserved; this closeout only updates task lifecycle disposition.
