# Task Packet: 2026-12-04-ops-grok-ux-metrics-and-time

监控趋势与观测查询时间

## Goal

从监控趋势进入高级查询、日志或链路时保留业务上下文和一致的时间范围。

## Primary Layer

business/*

## Dependency Layers

`business/observability`。平台层与系统域的共享行为按正式 Base release 消费。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `DESIGN.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_OBSERVABILITY_MODULE_DESIGN.md`

## Scope

### In

- 监控中心默认落在指标查询/趋势视角而非抓取目标表，后端补齐 Prometheus/VictoriaMetrics `query_range`（带步长/时间窗/点数预算与取消）及 Label/Series 发现接口；前端消费 Base 方案 B `<ChartBox>` 渲染真实多序列时序折线图并保留高级即时查询、对象与数据源台账。
- 日志与链路全面去表单化：统一接入 Base 增强 `TimeRangeFilter`（本地时区与偏移标注，保留 UTC 链接兼容）；`LogExplorer` 用 `<ChartBox>` 渲染真实时间直方图柱状图，日志表支持行展开 JSON 美化、级别色标、关键词高亮与点击 Label 加入筛选；`TraceExplorer` 补齐按 Service/TraceID/耗时/错误检索并渲染 Span 瀑布流甘特图（替换原始 `<pre>JSON</pre>`）；打通 Alert → Monitoring → Log → Trace → K8s Workload → ArgoCD 带参一键钻取。

### Out

- 在 Ops 侧私自引入前端第三方图表库（统一消费 Base 方案 B release）、为缺数填造趋势、`MonitoringTarget` 真实采集联动（归属 `2026-12-04-ops-real-executors-k8s-and-obs`）。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-grok-ux-metrics-and-time/summary.md`
- `.harness/evidence/2026-12-04-ops-grok-ux-metrics-and-time/commands.json`
- `.harness/evidence/2026-12-04-ops-grok-ux-metrics-and-time/review.md`

### Modify

- `frontend/src/modules/business/observability/MonitoringCenter.tsx`
- `frontend/src/modules/business/observability/LogExplorer.tsx`
- `frontend/src/modules/business/observability/TraceExplorer.tsx`
- `frontend/src/modules/business/observability/api.ts`
- `backend/modules/business/observability/datasource_service.go`
- 按任务范围同步该业务模块的 seed、权限、locale、测试与验收文档。

### Do Not Touch

- Base 锁定快照的共享产品源码（变更由 Base 承接）
- 已发布迁移、历史验收凭证及生产配置

## Implementation Notes

- 覆盖 Grok 报告 UX-08、UX-13。以 [开发计划](../2026-12-04-ops-grok-ux-remediation/plan.md)的基线和共同验收为准，开工先核对现有能力与候选差异。
- 先按 `impeccable` 与 Ops DESIGN 核过操作路径、状态和页面结构，收口用浏览器渲染复验。

### Source References

- `docs/reviews/pantheon-ops-grok审查文档.md`
- `frontend/src/modules/business/observability/MonitoringCenter.tsx`
- `frontend/src/modules/business/observability/LogExplorer.tsx`
- `frontend/src/modules/business/observability/TraceExplorer.tsx`
- `frontend/src/modules/business/observability/api.ts`
- `backend/modules/business/observability/datasource_service.go`
- `.harness/evidence/2026-11-30-ops-observability-provider-acceptance/summary.md`

## Verification Plan

- 后端运行 `go test ./modules/business/observability/...`；前端运行 `npm run test:smoke:business:observability`；补时区转换单测、范围查询合同和实际 provider 回执。

### Acceptance Criteria

- 隔离 Prometheus 和 VictoriaMetrics 用样本返回多时间点，趋势支持图例、单位、明确的缺值及键盘可读数据视图；未知、超时、空数据、权限拒绝均可辨认。
- 瞬时查询仍返回表格；时间切换和并发请求不会用上一查询的数据覆盖当前结果，越界范围由服务端一致处理。
- UTC、UTC+08:00、带夏令时地区的样本在日志/链路输入、结果、刷新和分享链接中指向相同瞬时值；无权上下文不读取目标数据。

## Linkage

- Task ID: 2026-12-04-ops-grok-ux-metrics-and-time
- Task Manifest: .harness/tasks/2026-12-04-ops-grok-ux-metrics-and-time/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-grok-ux-metrics-and-time/
- Review File: .harness/evidence/2026-12-04-ops-grok-ux-metrics-and-time/review.md

## Evidence Required

- 在任务证据目录保存候选 SHA、命令与退出码、受权角色与状态检查、截图和适用 provider 回执。
- 检查 1440×900、390px、受影响暗色状态和键盘焦点；独立评审按 L2 留回执或显式缺口。

## Human Gates

- 随父计划完成维护者最终视觉与功能验收；质量门禁异常按仓库契约处理。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
