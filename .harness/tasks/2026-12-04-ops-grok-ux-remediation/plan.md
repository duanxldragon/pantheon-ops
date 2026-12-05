# Ops 全局审查与 Grok UX 整合整改开发计划（含 P0 止血、方案 B 与真实执行能力）

## 依据与当前基线

- 合并整合两份审查输入，**统一收口在同一批父任务 `2026-12-04-ops-grok-ux-remediation` 下，不另起第二批父任务**：
  1. [Grok 审查报告](../../../docs/reviews/pantheon-ops-grok审查文档.md) 第六章 UX-01 至 UX-17；
  2. 2026-12-04 全局源码与用户视角深审结论（覆盖 P0 安全/跨租户/注入/阻断级硬伤、采用 Base+Ops 协同“方案 B”去表单化、以及补齐空壳模块真实执行能力）。
- 维护者已明确拍板：
  1. **P0 安全与硬伤止血**置顶为 Batch 0，在所有体验改造前清零；
  2. **选择方案 B**：`pantheon-base` 侧排期补齐轻量图表原语（`<ChartBox>`）、懒加载 CodeMirror 6 代码/YAML/Diff 编辑器、Dashboard 业务优先与自定义 `render` 插槽、业务模块 `RegisterShutdownHook` 等最小扩展点并发布正式 Foundation Release，Ops 通过 overlay 重建消费；
  3. **补齐真实执行能力**：对 `k8s/helm`、`k8s/install`、`k8s/ingress&storage`、`observability/MonitoringTarget`、`filedist` S3/OSS/MinIO 对象存储补齐真实可执行闭环。
- 制定任务时 Ops `main` 为 `5f9edf3dd4830183b8d5298be59aaee918939f5d`，当前锁定 [Base v0.19.1](../../../foundation-release.lock.json)。[11 月 30 日整改](../2026-11-30-ops-business-audit-remediation/plan.md) 和 [12 月 4 日最终验收](../../evidence/2026-12-03-ops-live-acceptance/summary.md) 提供回归基线。

## 跨仓 Base 前置排期（方案 B 依赖，不重构 Base）

以下两项登记在 `pantheon-base` 仓库，完成后发布官方 Foundation Release 供 Ops Batch 2 消费：

| Base 任务 | 优先级 | 核心范围 | 下游解锁的 Ops 子任务 |
| --- | --- | --- | --- |
| `pantheon-base:2026-12-04-base-security-and-tenant-hardening` | P1 | Lowcode 补 `PlatformCapabilityMiddleware`、登录日志/会话清理补租户隔离、用户单条/批量补 DataScope、4 处 `system_setting` 限 `tenant_id=0`、拆 `/healthz`/`/readyz` 修 K8s 探针、修会话筛选 bug 与维护任务 Redis 分布式锁 | Batch 2 整体基线安全 |
| `pantheon-base:2026-12-04-base-ops-workbench-extensions` | P1 | 后端 `RegisterShutdownHook` + `DashboardSectionProvider`；前端 Dashboard 业务优先与自定义 `render` 插槽、默认首页/首签去硬编码 + 刷新页签、`<ChartBox>`（`echarts/core` 按需）、懒加载 CodeMirror 6（YAML/JSON/行级 Diff）、补齐 `TaskLogViewer`/`ExecutionStepRail`/`ConditionBuilder`/`TimeRangeFilter` 生产底线、命令面板键盘选择与注册口 | `base-plan-b-consumption` → `k8s-context` / `ops-home` / `metrics-and-time` / `argocd-detail` |

> 注：`pantheon-base` 自身作为通用后台管理系统的其余能力补齐（MFA 自助管理/恢复码、密码过期强制改密、站内信/公告/邮件、文件中心、异步导入导出、API Key、Cron 调度等）已单独登记为 `pantheon-base:2026-12-04-base-general-admin-backlog`（P2 / deferred），往后排，不阻塞本批 Ops 交付。

## 审查项与 12 个 Ops 子任务映射

| 批次 | 责任任务 | 优先级 | 覆盖编号与核心交付 | 前置依赖 |
| --- | --- | --- | --- | --- |
| **Batch 0（最优先止血）** | [P0 安全与硬伤止血](../2026-12-04-ops-p0-security-and-blockers/manifest.json) | **P0** | `AUDIT-P0-01..12`：`filedist` 跨租户/默认存储/受限下载 500/Authorizer 接线；`deploy` 命令注入/CSV 不可变与原子性/rollback 路由；`k8s` release 租户闭包/namespace 误删绑定/rbac 租户隔离/ingress panic/DeletePV；`obs` Slack/钉钉/飞书通知修复与 Loki GET/端口白名单；`opsinit` 幂等隔离；ArgoCD hex 密钥兼容；前端 CMDB/Deploy 详情页解锁、私钥 `SecretTextArea`、6 模板 SSH 放开、6 处导入导出权限、K8s 首页 Widget 与 kubeconfig 编辑 | 无（立即开工） |
| **Batch 1（Ops 独立推进，与 Base 方案 B 并行）** | [业务域](../2026-12-04-ops-grok-ux-bizscope/manifest.json) | P1 | `UX-01/02` + Environment/Import DataScope、删域孤儿环境校验、搜索与分页绑定抽屉 | Batch 0 |
| **Batch 1** | [服务目录与 CMDB](../2026-12-04-ops-grok-ux-service-catalog/manifest.json) | P1 | `UX-03/15` + VM 主机名/IP 与 `healthMessage`、子路由权限与 `HasActiveHostReferences` 租户上下文、CMDB 左树右表真联动、CMDB 主机指纹沉淀与凭据库复用采集 | Batch 0 |
| **Batch 1** | [文件分发](../2026-12-04-ops-grok-ux-filedist/manifest.json) | P1 | `UX-04/12` + 复用 `deploy/credential`、自动带出 CMDB 已信任指纹与 `known_hosts` 批量粘贴、上传反馈、详情 KPI 与失败筛选 | Batch 0 |
| **Batch 1** | [部署编排与执行](../2026-12-04-ops-grok-ux-deploy/manifest.json) | P1 | `UX-06/16` + 宽屏模板编排替代手写 JSON、详情首屏收敛、多主机指纹解析、修复 Export 10 行截断与子表 `tenant_id=0` | Batch 0 |
| **Batch 1** | [告警处置与评估器](../2026-12-04-ops-grok-ux-alerting/manifest.json) | P1 | `UX-09` + 事件表 `value`/labels 与排障深链、评估器多时间序列/阈值/防抖误发修复、webhook `url`/`headers` 加密脱敏 | Batch 0 |
| **Batch 2（跨仓消费门禁）** | [消费 Base 方案 B 发行](../2026-12-04-ops-base-plan-b-consumption/manifest.json) | P1 | `PLAN-B-BASE-SYNC`：`fetch:base-release` + `rebuild:from-base` 消费 Base 方案 B 正式 release，接线 `RegisterShutdownHook`，更新 `PROJECT_INHERITANCE.md` 模块清单并建立业务共享上下文 Store | Batch 0 + Base 方案 B Release |
| **Batch 3（消费方案 B 原语去表单化）** | [Kubernetes 上下文与详情](../2026-12-04-ops-grok-ux-k8s-context/manifest.json) | P1 | `UX-05/11` + 粘性 Cluster+NS 切换条、Workload 按名搜索、复用增强 `TaskLogViewer`（多容器/`--previous`/暂停）与 CodeMirror YAML、ConfigMap/Secret 更新、全量 Handler 错误码分类与 Velero BSL/分页修复 | Batch 0 + Batch 2 |
| **Batch 3** | [运维首页](../2026-12-04-ops-grok-ux-ops-home/manifest.json) | P1 | `UX-10/14/17` + 消费 Base Dashboard 业务优先与自定义 `render` 插槽（Firing 告警/K8s/Deploy/FileDist/ArgoCD 态势）及命令面板业务注册 | Batch 0 + `filedist` + `alerting` + Batch 2 |
| **Batch 3** | [监控趋势、日志与链路](../2026-12-04-ops-grok-ux-metrics-and-time/manifest.json) | P1 | `UX-08/13` + `query_range` 真实趋势（`<ChartBox>`）、LogExplorer 真直方图与行展开高亮、TraceExplorer Service/TraceID 检索与 Span 瀑布流、6 步排障一键钻取 | Batch 0 + Batch 2 |
| **Batch 3** | [Argo CD 详情与同步](../2026-12-04-ops-grok-ux-argocd-detail/manifest.json) | P1 | `UX-07` + 应用详情、ResourceTree、消费 Base 行级 Diff 做 Manifest 对比、Sync 进度轮询、History 行内一键回滚、权限拆分、Repo/App 真 API 与 Webhook 挂载 | Batch 0 + Batch 2 |
| **Batch 4（空壳补齐真实执行能力）** | [补齐真实执行能力](../2026-12-04-ops-real-executors-k8s-and-obs/manifest.json) | P1 | `REAL-EXEC-*`：`k8s/helm` 真实安装升级回滚、`k8s/install` 路由修复与真实执行、`k8s/ingress` & `storage` 真实集群写操作、`MonitoringTarget` 真实 `http_sd` 与探测、`filedist` S3/OSS/MinIO 对象存储与原子 rename/SHA-256 校验及业务 `metrics` 租户维度修复 | Batch 0 + `filedist` + `k8s-context` + `metrics-and-time` |
| **Batch 5（父任务收口）** | [父任务集成验收](./manifest.json) | P0 | 同一候选全量安全反例、17 项 UX + 12 项 P0 + 5 项真实执行器验收矩阵、Windows CGO `-race`、`test:smoke:all` 与维护者终验 | Batch 0–4 全部收口 |

## 层级与实施边界

- **业务域（`pantheon-ops`）**：拥有全部 `business/*` 模块、业务菜单、路由、聚合读模型、专属 API、业务迁移与验收。所有 P0 安全修复、Batch 1/3/4 改造均严守业务边界，不本地覆写 Base 快照。
- **平台层与系统域（`pantheon-base`）**：拥有壳体、Dashboard 框架、共享图表/编辑器原语、后台生命周期 `ShutdownHook` 及系统域安全治理。方案 B 改动先在 `pantheon-base` 落地并发布不可变 Foundation Release，Ops 通过 Batch 2 正规重建消费。
- 每个含实质 UI 改动的子包按 `impeccable` 和 [Ops DESIGN](../../../DESIGN.md) 校验，留存 1440×900、390px 与暗色渲染证据。

## 同候选验收

1. **安全与隔离回归**：全部 P0 跨租户/注入/权限/幂等修复具备真实 MySQL 与反例回归测试。
2. **导航、关系与去表单化工作流**：验证 6 步 SRE 排障链路（Alert → Monitoring 折线图 → Log 直方图/展开 → Trace 瀑布流 → K8s Workload/多容器日志/YAML → ArgoCD Diff/资源树/行内回滚）、业务域→服务目录→CMDB→Deploy/FileDist 凭据指纹闭环。
3. **真实执行能力**：在获授权隔离 K8s/MinIO/Prometheus/ArgoCD/SSH 环境验证 Helm、Ingress/PVC 写操作、`http_sd`、S3 分发与原子 rename。
4. **工程与证据**：最终候选执行 `npm run --prefix frontend test:smoke:all`、前端 lint/type-check/build、overlay 与共享漂移校验、Windows MinGW+CGO 完整 `go test -race ./...`，汇总至父任务 `acceptance-matrix.md` 并提交维护者终验。
