# OPS-UX-OVERHAUL 执行队列

先打开基线包，完成同候选环境、角色和路由分工。五个模块审查可按同一基线分别采证，写各自证据目录，汇总包统一更新审查文件。审查计划与业务上线验收可分别推进，依赖真实 provider 的个别旅程沿用原验收包与现有授权。

2026-12-03 收口顺序为基线、模块功能回归、范围与证据复核，最后统一采集并检查视觉终态。Argo CD 和 Velero 新设计进入后续批次，已有 provider 记录按当时的候选和环境引用。

| 阶段 | 任务                                                                          | 依赖                    | 交付与进入下一阶段的条件                                           |
| ---- | ----------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------ |
| A0   | [UX-00-AUDIT-BASELINE](../2026-12-02-ops-ux-audit-baseline/manifest.json)     | 起点                    | 可复现候选、路由种子清单、角色/夹具/视口矩阵、历史证据和环境限制。 |
| A1   | [UX-00-AUDIT-SHELL](../2026-12-02-ops-ux-audit-shell/manifest.json)           | A0                      | 首页、壳体、普通用户 IAM、任务与审计页面及跨模块状态的证据。       |
| A1   | [UX-00-AUDIT-RESOURCES](../2026-12-02-ops-ux-audit-resources/manifest.json)   | A0                      | CMDB、业务域与服务归属，资源详情与正反向关联旅程。                 |
| A1   | [UX-00-AUDIT-DEPLOY](../2026-12-02-ops-ux-audit-deploy/manifest.json)         | A0                      | 安装部署及文件分发的配置、预览、执行、定位、恢复证据。             |
| A1   | [UX-00-AUDIT-K8S](../2026-12-02-ops-ux-audit-k8s/manifest.json)               | A0                      | 集群与资源层级、日志与事件、发布、备份恢复及 Argo CD。             |
| A1   | [UX-00-AUDIT-OBS](../2026-12-02-ops-ux-audit-obs/manifest.json)               | A0                      | 监控、告警、日志和追踪入口，provider 可用性和异常定位证据。        |
| A2   | [UX-00-AUDIT-SYNTHESIS](../2026-12-02-ops-ux-audit-synthesis/manifest.json)   | A1 全部                 | 六项审查交付、逐条证据和问题 ID、覆盖率、独立复核和缺口。          |
| D0   | [UX-00-DESIGN-AND-SCOPE](../2026-12-02-ops-ux-design-and-scope/manifest.json) | A2                      | 页面地图、业务组件复用和设计合同、问题到任务映射、维护者确认批次。 |
| I    | [深链恢复](../2026-12-02-ops-ux-stale-detail/manifest.json)                   | D0 及各实现包前置条件   | 处理 001–003，验收细节见实现任务。                                 |
| V    | [UX-06-FINAL-ACCEPTANCE](../2026-12-02-ops-ux-final-acceptance/manifest.json) | D0 及确认批次全部实现包 | 同候选回归、独立审查、维护者最终视觉和操作验收。                   |

## 审查后选取的优化候选

下表用来分派本轮确认的新问题。上一轮已交付的页面和任务提供回归基线，当前候选的补充证据归本轮审查。设计阶段将纳入的实现包加入父 manifest 的 `childTasks` 与最终验收包的 `dependencies`，同步此表和任务索引。问题 ID、实施顺序和验收焦点以同候选审查为准。

| 候选工作包                      | 启动依据与独立验收主题                                                                                                                    | 已有实现与参考                                                                                                                                                                                                                        |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 全局容器和导航                  | 共性证据指向对象/主操作位置或深链上下文。检查标题、当前菜单、面包屑、角色菜单和视口下主操作。共享壳层转 Base。                            | [Ops DESIGN](../../../DESIGN.md)、[Base 页面规格快照](../../../docs/designs/FRONTEND_UI_SPEC.md)                                                                                                                                      |
| 业务组件、状态和窄屏            | 同类问题跨页重复，按表格/筛选、反馈/危险确认或窄屏布局切分。验收键盘、触摸、稳定布局、语义色和支持主题。                                  | [已有组件规范](../../../docs/designs/FRONTEND_COMPONENT_PLAN.md)、[较早的 UX-12](../2026-11-30-ops-ux-12-business-pagination/manifest.json)、[异步状态包](../2026-11-30-ops-async-task-status-presentation/manifest.json)             |
| CMDB 目录、详情与资源关系       | 按目录/详情或关系旅程切分。使用已建模的真实关系和仅有权查看的深链，分别呈现未知、空、权限不足。以审查验证的现有实体为限。                 | [CMDB 生命周期](../2026-11-30-ops-cmdb-asset-lifecycle/manifest.json)                                                                                                                                                                 |
| 业务域、服务与资源归属          | 从域、应用和服务到实例、资源、任务的正反向定位存在缺口时，集中验收上下文保持和受限角色可见性。                                            | [UX-13 实例环境](../2026-11-30-ops-ux-13-instance-environment/manifest.json)、[UX-14 运行态深链](../2026-11-30-ops-ux-14-instance-runtime-links/manifest.json)                                                                        |
| 部署模板编辑与依赖呈现          | 若发现顺序、依赖、条件或失败策略不可理解，先验证现有分层图和编辑行为，再决定可独立验收的编辑/呈现补丁。                                   | [UX-01 DAG](../2026-11-30-ops-ux-01-deploy-dag-editor/manifest.json)、[UX-05 模板校验](../2026-11-30-ops-ux-05-deploy-template-validation/manifest.json)                                                                              |
| 部署创建、目标/参数、预检与确认 | 以现有向导旅程为宿主。仅在目标选择、Schema 参数或预检/预览有独立缺陷时拆包。验收回退保留、权限、秘密脱敏、过期/失效票据、快照和重复提交。 | [UX-02 向导](../2026-11-30-ops-ux-02-deploy-wizard/manifest.json)、[UX-04 秘密参数](../2026-11-30-ops-ux-04-deploy-secrets/manifest.json)                                                                                             |
| 部署工作台与恢复                | 若失败定位或恢复仍有缺口，可分别交付目标/步骤/attempt/日志定位和合法恢复入口，保留原任务关联与状态语义。                                  | [UX-03 执行工作台](../2026-11-30-ops-ux-03-deploy-workbench/manifest.json)                                                                                                                                                            |
| 文件分发旅程                    | 仅针对已证实的来源、作用域、预览确认、状态反馈和恢复缺口，覆盖部门/本人数据范围。                                                         | [UX-06 工作流](../2026-11-30-ops-ux-06-filedist-workflow/manifest.json)、[UX-07 受限角色](../2026-11-30-ops-ux-07-filedist-restricted-scope/manifest.json)                                                                            |
| K8s 资源导航与排查              | 按集群概览/层级、工作负载/Pod、事件/日志的缺陷选包。保留集群和 Namespace 上下文，用真实对象状态支持排查。                                 | [K8s 模块设计](../../../docs/designs/BUSINESS_K8S_MODULE_DESIGN.md)                                                                                                                                                                   |
| 发布、备份恢复、Argo CD         | 各自使用 preview、rollout、备份/恢复或 Application 工作台的现有流程，验收确认和结果反馈。外部 provider 证据归已有包。                     | [UX-10 发布工作台](../2026-11-30-ops-ux-10-k8s-release-workbench/manifest.json)、[UX-08 Velero](../2026-11-30-ops-ux-08-velero-core-ui/manifest.json)、[Argo CD provider](../2026-11-30-ops-argocd-provider-acceptance/manifest.json) |
| 监控、告警和异常定位            | 以启用时的已实现模块为限，按监控概览、告警调查、日志/追踪定位裁剪。当前样本不足时记录数据限制。                                           | [UX-11 观测编辑](../2026-11-30-ops-ux-11-observability-editing/manifest.json)、[OBS provider](../2026-11-30-ops-observability-provider-acceptance/manifest.json)                                                                      |
| 任务、时间线和审计追溯          | 从发起人、类型、目标、时间和结果定位到详情和审计。Ops 复用业务入口/深链，共享任务与审计页面转 Base。                                      | [异步状态包](../2026-11-30-ops-async-task-status-presentation/manifest.json)、[UX-16 能力矩阵](../2026-11-30-ops-ux-16-capability-matrix/manifest.json)                                                                               |

共享设计与主题合同先确定。依赖 Base 改动的包等待正式版本和重建证据，其他 Ops 业务包可按各自依赖继续。最小后端依赖单独登记，说明现有 API 无法提供哪个用户必需事实、数据 owner、向后兼容和测试要求。当前发布验收继续由 [Release 同候选验收](../2026-11-30-ops-release-candidate-acceptance/manifest.json) 承接。
