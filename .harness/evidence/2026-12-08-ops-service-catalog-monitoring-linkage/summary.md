# Summary: 2026-12-08-ops-service-catalog-monitoring-linkage

## Scope & Implementation Overview

承接 `2026-12-07-ops-deploy-operator-workbench` Follow-up #1：保留服务目录左侧栏三条三级子菜单路由（`/business/service-catalog/applications`、`/services`、`/instances`）不变，移除 `ServiceCatalog.tsx` 页内重复的 `<Tabs>` 导航，并以同一服务实例为真实运行对象完成「部署结果 → 服务实例详情抽屉 → 监控目标状态/指标查询工作台」第二轮联动闭环，完整覆盖无关联目标、无监控数据（未纳管/探活待就绪）与无监控权限（零越权请求）三类负向边界。

## Key Changes

- **服务目录页内导航去重与 URL 状态双向同步（`frontend/src/modules/business/service/ServiceCatalog.tsx`）**：
  - 移除主内容区重复的 `<Tabs>` 切换栏（`main [role="tablist"]` 数量为 `0`），由当前路由直接渲染唯一列表面板。
  - 打通应用→服务（`?applicationId=`）、服务→实例（`?serviceId=`）行内下钻、「返回应用列表 / 返回服务列表」上级回跳、侧栏直接切换与 `SearchToolbar`「清空筛选」的 URL 参数双向同步；实例列表新增受 `business:observability:metric_source:view` 门控的「查看监控」行操作。
- **服务实例监控观测区块与三类负向边界（`frontend/src/modules/business/service/ServiceInstanceDetails.tsx`）**：
  - 消除残余内联 `style={{ width: '100%' }}`（改用 `ops-full-width`），增加冷深链打开实例抽屉时的 `getService` 服务名称回退读取。
  - 新增 `<InstanceMonitoringSection>` 完整处理四类运行态与三类负向边界：
    1. **无关联目标 / 关联主机失效（Unbound）**：显示 `monitoringUnbound` 引导且不发起监控目标请求；
    2. **无监控查看权限（Forbidden）**：缺少 `business:observability:metric_source:view` 时显示 `monitoringNoPermission`，隐藏未授权跳转，且对 `/business/observability/targets` 发起 **0 次请求**；
    3. **VM 已绑定目标（已纳管 `up` / 探活未就绪 vs 未纳管无监控数据）**：展示目标端点、探活状态与最近探活时间，支持行内「立即探活」或未纳管时「一键纳入监控采集」，并提供带实例标识的「查看实例监控指标」与「查看监控目标状态」深链；
    4. **K8s 已绑定工作负载目标**：提供按 `namespace` 与 `workload` 前缀预填的指标与日志检索深链。
- **监控中心同实例深链落点（`frontend/src/modules/business/observability/observabilityDeepLink.ts`、`MonitoringCenter.tsx`）**：
  - 向后兼容扩展 `parseMetricsDeepLink` 支持 `namespace`/`workload`（`up{namespace="...",pod=~"..."}`）、`hostId`、`targetKeyword` 与 `serviceId`/`serviceInstanceId`/`serviceName`。
  - `MonitoringCenter.tsx` 支持按实例 `hostId` 与关键字精确过滤采集目标（无目标时展示 `instanceTargetEmpty`），并在顶部展示当前关联服务实例上下文提示条及「返回服务实例」「显示全部目标」快捷操作（通过 `useInRouterContext()` 保持无 Router 单测零改动兼容）。
- **5 语言资源、单测、烟测与 115 真机验收**：
  - 同步更新 `observability/locales/*.json`、`v12locales/*.json` 与生成的 `i18n/resources/business/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.ts`（5,796 键全绿）。
  - 单测 `observability-deeplink.test.ts`（3/3）、`service-instance-monitoring.test.tsx`（5/5）、`metrics-query-state.test.tsx`（13/13）全部通过；Playwright 烟测 `ServiceCatalog.nav.spec.ts`（3/3）、`service-pages.spec.ts`（19/19）、`observability-filedist-pages.spec.ts`（4/4）共 **26/26 全部通过**。
  - 115 真机端到端浏览器验收（隔离库 `pantheon_ops_live115_20261208` + 真实 SSH 部署 + `115.190.***.143:9090/metrics` 探活 `up` + 真实 Prometheus 数据源查询）：10 张 `1440×900` / `390×844` 明暗截图（`0px` 横向溢出、`0` 裸 i18n 键、`0` 控制台/页面报错），无监控权限角色对 `/api/v1/business/observability/targets` 请求数实测为 `0`。

## Residual Risks & Explicit Gaps

- 共享侧栏中可路由父菜单（`服务目录`、`业务域`）的鼠标/键盘展开与单子项焦点修复已按 `Base-first` 规则落入 `pantheon-base`（`2026-12-08-base-sidebar-submenu-expansion-and-focus`），待 `pantheon-base-v0.21.0` Foundation Release 发布后同步至 `pantheon-ops`。
- 任务保持 `in-progress`，等待维护者最终视觉与功能验收（Touchpoint ③）。

## Closeout (2026-12-15)

- Disposition: `completed`.
- Basis: 服务目录去重、部署实例到监控联动已完成单测、真机 115 验收和独立评审；历史记录的 Base 侧栏修复已随 v0.21.0+ 消费，维护者确认接受。
- Evidence: historical implementation, verification, and review artifacts above remain preserved; this closeout only updates task lifecycle disposition.
