# Pantheon Ops 11 月 29 日业务审查整改计划

- 目标仓库为 `pantheon-ops`，交付范围为业务域。基线 `26b5f0986199e76bd3c7ae1342c222072db6697c`，消费 Base `pantheon-base-v0.19.1` / `7f5cc804b86394724d42a60dbbb559b610fa2279`。实施前核对最新候选与 [foundation lock](../../../foundation-release.lock.json)。
- 本计划承接 11 月 29 日综合业务审查的 UX-01 至 UX-16，以及 11 月 30 日对照评估已确认的修订；补充 CMDB 资产生命周期、部署大页面拆分和异步任务状态表现三个包，覆盖原计划未分配的审计项。上一轮父计划与完成记录继续作为历史来源。任务从[执行队列](./EXECUTION_QUEUE.md)和[任务索引](../../TASK_INDEX.md)进入。
- 每个 manifest 管理状态、基线、依赖、范围与验收。标准 Markdown task packet 放在仓库约定的 `docs/harness/tasks/`，新包初始为 `planned`，启动后按该包证据路径记录。

## 决策与边界

| 原审查范围         | 此轮处理                                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 部署               | UX-04 首先处理秘密参数的存储与回读边界；UX-05 拒绝无效 JSON，保留 T13A 已验证的 DAG 语义；UX-02 与 UX-03 优先完成执行流程，UX-01 可独立排期。 |
| 文件分发           | UX-06 保持 admin/all 并完善批量指纹复核和失败重试。UX-07 待产品确认受限角色范围后单独评审。                                                   |
| Velero             | UX-08 优先复用真实 MinIO 基线和客户端完成核心流程。计划编辑的 CRD 同步为独立包；BSL 集群归属和管理以产品决策为启动条件。                      |
| ArgoCD             | UX-09 区分本地登记与 provider 操作，真实 provider 验收有独立包。生产 webhook 沿用 T12 合同。                                                  |
| 可观测、K8s 与实例 | UX-11/12 处理高价值编辑与分页，四类 provider 各自举证；UX-10/14 推进发布与实际实例深链。UX-13 处理环境定义与创建一致性。                      |
| 治理与发布         | UX-15 核对现有注册、菜单与权限消费者；UX-16 迭代验收矩阵。Sonar、发布候选的安装/升级/回滚、Base F1/F2 与独立复核各自留证。                    |
| CMDB、性能与状态   | 新增 CMDB 资产生命周期、部署大页面拆分和异步任务状态表现三个包；CMDB 来源范围按产品决策，远端终止是否纳入发布仍按实际需求决定。               |

## 补充包

- CMDB-01/02：登记 [CMDB 资产生命周期与邻接关系](../2026-11-30-ops-cmdb-asset-lifecycle/manifest.json)，确认资产来源范围后启动，不做外部发现 provider 或全屏拓扑。
- PERF-04：登记 [部署大页面组件拆分](../2026-11-30-ops-business-page-decomposition/manifest.json)，在部署核心包完成后只做结构拆分，不改 API、状态、DOM 或视觉合同。
- 5.2 状态词汇：登记 [异步任务状态词汇与部分结果展示](../2026-11-30-ops-async-task-status-presentation/manifest.json)，在 UX-03/06/10 完成后统一状态语义和部分结果计数。
- K8S-06 并入 UX-10：页面和文档只把 Helm 表述为登记/快照，不提供 Chart 生命周期操作。
- 远端进程终止不在 UX-03/Release 内；若发布范围纳入，另立 deploy 远程执行任务包，由 Release 矩阵记录决策。
- Base F1/F2 的上游修复归 Base；Ops 只在 Release 矩阵记录归属和状态。

## 验收规则

- 状态以 manifest 为准。候选 SHA、代码、CI、单测/浏览器、真实运行、独立评审与维护者验收按实际覆盖记录。
- 沿用 T13B 的局部浏览器 smoke、T19 的历史环境证据、#236 的远端未知状态保护。真实 SSH 按目标候选复验；远端进程终止机制是否纳入发布由实际需求决定。
- 缺少外部授权、provider 或环境的验证按包记录。受限角色与跨租户操作在隔离环境验收，测试秘密使用合成值。平台层、系统域变更回 Base 并通过正式发行重建消费。
- 涉及权限、API、i18n、审计、数据或继承边界时按 L2 交付。完成前按包记录相应测试、浏览器证据及评审。
- 发布范围确定后，由同一候选验收包核对已启用能力、安装回滚和治理读数。未启用能力与残余缺口在验收矩阵注明。

## 已有证据入口

- [上一轮审查计划](../2026-11-27-ops-business-audit-replan/EXECUTION_QUEUE.md)
- [T13B 浏览器 smoke](../2026-11-27-ops-deploy-orchestration-workflow/STATUS.md)
- [T19 真实环境证据](../2026-11-25-ops-residual-live-acceptance/STATUS.md)
- [T17 安装回滚及上游缺口](../2026-11-20-ops-review-delivery-and-closeout/STATUS.md)
- [部署远端边界](../2026-11-29-ops-deploy-remote-command-boundary/STATUS.md)
- [SonarCloud 扫描日志（11/30 恢复，run 46364520486）](https://github.com/duanxldragon/pantheon-ops/actions/runs/46364520486)
- [SonarCloud 旧失败日志（11/29，run 46258885466）](https://github.com/duanxldragon/pantheon-ops/actions/runs/46258885466/job/141333745754)

新增包的范围、引用与验收保存在各 manifest 和 task packet。历史证据继续适用于其记录的 SHA 与环境。
