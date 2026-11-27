# 2026-11-27 业务审查执行队列

执行前读取[计划](./plan.md)和[最新任务索引](../../TASK_INDEX.md)。阶段表达顺序，依赖以各任务 manifest 为准。P0 保留给已知关键交付门禁及经过证实的重大影响。本轮报告未确认具体 P0 安全漏洞。

| 阶段  | 任务                                                                                                                                                               | 本轮交付                                                                                                                                                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | [已有成果交付](../2026-11-27-ops-local-delivery-reconciliation/manifest.json)                                                                                      | T05/T10/T12/T13/T14 按归属接续，识别已合入的重复补丁。T20/T21/T22 各自记录候选证据与 PR。                                                                                     |
| 0     | [T20 服务实例部署入口](../2026-11-25-ops-service-instance-deploy-entry/manifest.json) → [T21 CMDB 关联](../2026-11-25-ops-cmdb-asset-relation-views/manifest.json) | 先核验部署入口与分页，再复验资产关系。                                                                                                                                        |
| 0     | [T22 安装资产与执行器](../2026-11-25-ops-install-assets-executor-consistency/manifest.json)                                                                        | 独立解决干净检出的资产来源和校验。                                                                                                                                            |
| 0 / 3 | [T19 真实环境验收](../2026-11-25-ops-residual-live-acceptance/manifest.json)                                                                                       | 先预检并逐项执行已就绪的验证。同候选证据供 T17 收口。                                                                                                                         |
| 1     | [服务目录导航](../2026-11-27-ops-service-catalog-navigation/manifest.json)                                                                                         | 复现瞬时返回，三个二级菜单决定右侧唯一内容视图。                                                                                                                              |
| 1     | [T13 安装部署编排](../2026-11-20-ops-deploy-template-and-task-experience/manifest.json)                                                                            | [T13A 步骤与参数契约](../2026-11-27-ops-deploy-orchestration-contract/manifest.json) → [T13B 编排页面与操作](../2026-11-27-ops-deploy-orchestration-workflow/manifest.json)。 |
| 1     | [表清点与映射](../2026-11-27-ops-business-table-inventory/manifest.json) → [biz_ 兼容迁移](../2026-11-27-ops-business-table-prefix/manifest.json)                  | 先清点及评审映射，再实施兼容迁移。迁移 DDL 与租户隔离/告警代码协调。                                                                                                          |
| 1–2   | [业务域与环境](../2026-11-27-ops-bizscope-workbench/manifest.json)                                                                                                 | 复用 T21 做关系和入口，服务目录路径稳定后验收跨模块过滤。                                                                                                                     |
| 2     | [T11 实例运行](../2026-11-20-ops-service-deploy-business-closure/manifest.json)                                                                                    | T20 基础上补实际执行终态、运行状态和目标可追溯。                                                                                                                              |
| 2     | [T05 部署凭据](../2026-11-20-ops-deploy-credential-ownership-and-ui/manifest.json) / [T10 文件分发](../2026-11-20-ops-filedist-durable-lifecycle/manifest.json)    | 先核对权限、凭据和 durable 证据，补四步分发和仅失败目标重试。                                                                                                                 |
| 2     | [T14 租户运行态](../2026-11-25-ops-tenant-runtime-enforcement/manifest.json)                                                                                       | 按模块推进，优先 service/bizscope、CMDB、deploy，按实际证据判断影响。                                                                                                         |
| 2     | [可观测与告警](../2026-11-27-ops-observability-workbench/manifest.json)                                                                                            | 先核实名单与实际入口，完成规则、事件、数据源、通知的核心链。                                                                                                                  |
| 2     | [T12 ArgoCD](../2026-11-20-ops-argocd-ownership-and-webhook/manifest.json) / [Velero](../2026-11-27-ops-velero-workflow/manifest.json)                             | 各自以真实 provider 验收状态、失败和授权，不因另一模块未就绪推迟可完成工作。                                                                                                  |
| 3     | [CMDB](../2026-11-27-ops-cmdb-workflow/manifest.json) / [K8s](../2026-11-27-ops-k8s-common-resources/manifest.json)                                                | T21、既有常用资源页面和授权矩阵先复核，补明确的入口及关系。                                                                                                                   |
| 3     | [T17 候选交付与文档](../2026-11-20-ops-review-delivery-and-closeout/manifest.json)                                                                                 | 同一候选的新装、升级、回滚、运行验收以及代码与设计对账。                                                                                                                      |

## 审查覆盖与替代关系

| 审查编号        | 对应任务                                    |
| --------------- | ------------------------------------------- |
| OPS-UX-01 / 10  | T13、T22 交付                               |
| OPS-UX-02       | T10                                         |
| OPS-UX-03       | 服务目录导航、T11、T20 交付                 |
| OPS-UX-04 / 12  | 可观测与告警                                |
| OPS-UX-05 / 06  | T12、Velero                                 |
| OPS-UX-07 / 08  | CMDB、业务域与环境、T21 交付                |
| OPS-UX-09       | K8s 常用资源                                |
| OPS-UX-11       | T05、T10                                    |
| OPS-UX-13       | T17                                         |
| 报告 §5–7 / §10 | 各包跨模块链路、T14、T19 与 T17             |
| 人工问题 1–4    | 服务目录导航、T13、业务域与环境、业务表命名 |

2026-11-20 审查父计划归档。T14 旧总包归档，其 schema 已由 #225 合入，余下按 T14 Phase 2 执行。仍适用的旧任务保留原 ID 与原始证据。
