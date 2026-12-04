---
title: pantheon-ops QA 验收问题与准入计划
doc_type: Acceptance
layer: business
status: Draft
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
updated_at: 2026-11-30
---

# pantheon-ops QA 验收问题与准入计划

关联评审：[BUSINESS_ARCHITECTURE_REVIEW.md](./BUSINESS_ARCHITECTURE_REVIEW.md)  
关联测试：[BUSINESS_TEST_PLAN.md](./BUSINESS_TEST_PLAN.md)

本文把架构评审中的风险转成 QA 可以逐条执行、留证和判定的验收问题。任何一条 P0 不通过，不能发布；P1 未通过必须有延期决定、风险 owner 和补偿控制。

## 1. 验收前置条件

- 使用 clean checkout 和固定 base foundation 版本。
- 准备 MySQL 8 空库、升级库、重复迁移库和可恢复备份。
- 准备两个互不可见的部门/业务域、两个用户、一个 active scope 和一个 inactive scope。
- 准备至少一个 Host、一个 ServiceInstance、一个 K8s Cluster、两个 Namespace（一个已绑定、一个未绑定）。
- 准备 fake SSH executor 和 fake K8s API；真实 SSH/K8s 只在隔离环境执行。
- 所有测试请求带 trace id；高风险动作可在审计中按 actor、scope、target、attempt 查询。

## 2. P0 准入问题

| ID             | QA 问题                                                                         | 预期结果                                                     | 证据                                      |
| -------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------- |
| P0-DB-01       | 空数据库执行全部 versioned up migration，应用启动并读写 Release/ServiceInstance | 成功，无 unknown column、无隐式 AutoMigrate                  | migration log、schema snapshot、API smoke |
| P0-DB-02       | 在已有旧版本数据库上升级，再重复执行 migration                                  | 升级幂等，重复执行无破坏、无重复索引/列                      | before/after schema、重复执行日志         |
| P0-DB-03       | 在中途故障后重新执行 migration                                                  | 只完成缺失步骤，不产生半成品和不可恢复状态                   | failure injection、recovery log           |
| P0-DB-04       | 从 clean checkout 重建 backend/frontend 并打包                                  | 版本、migration、菜单、权限、前端组件可复现                  | commit、构建摘要、artifact checksum       |
| P0-AUTH-01     | 用户 A 在 scope A 创建/更新 Cluster，尝试使用 scope B 或 inactive scope         | mutation 前拒绝；数据库无部分写入；审计记录拒绝原因          | HTTP 响应、DB diff、audit event           |
| P0-AUTH-02     | 用户无 DataScope、传空 scope、篡改 department id 访问 Cluster/BizScope          | 默认拒绝，不能把 nil/空值解释为全量可见                      | API matrix、审计                          |
| P0-AUTH-03     | 并发修改 Cluster ownership 和业务域状态                                         | 最终状态符合唯一约束和状态机，无跨域归属                     | 并发测试、锁/冲突日志                     |
| P0-BOUNDARY-01 | 扫描 Deploy/K8s/Service request path 是否直读 CMDB/BizScope 表或 GORM Model     | checker 失败用例可拦截，生产路径无未授权引用                 | checker output、allowlist review          |
| P0-RELEASE-01  | 重复提交相同 idempotency key、重复 Start、重复 callback                         | 只创建/执行一次，返回已有 intent 或冲突，不覆盖历史 Attempt  | API response、任务表、审计                |
| P0-RELEASE-02  | Worker 崩溃、租约超时、进程重启后恢复任务                                       | 任务可接管或进入确定失败态，不永久 running，不重复执行副作用 | lease timeline、Attempt history           |

## 3. P1 准入问题

### 3.1 CMDB 与业务域

| ID         | QA 问题                                                               | 预期结果                                         |
| ---------- | --------------------------------------------------------------------- | ------------------------------------------------ |
| P1-CMDB-01 | 创建 Host、Group、LabelSchema，按 env/biz/region 查询和分页           | 结果只包含当前 DataScope，分页稳定，软删除不回显 |
| P1-CMDB-02 | 修改/删除 Host 时存在 ServiceInstance、Deploy snapshot 或 K8s 引用    | 给出引用冲突或 retire 流程，不静默级联破坏历史   |
| P1-CMDB-03 | 同一资源重复导入、外部 id 冲突、标签 key/value 非法                   | 幂等或明确冲突，错误 key 稳定且可国际化          |
| P1-BIZ-01  | BizScope inactive、跨部门、被删除后创建 ServiceInstance               | mutation 被拒绝，已有引用进入可观测失效状态      |
| P1-BIZ-02  | ServiceInstance 指向 Host A，但请求携带 Host B/其他 Cluster/Namespace | 绑定校验失败，无部分写入                         |
| P1-BIZ-03  | 并发 bind/unbind/delete                                               | 状态机和唯一约束保证单一有效绑定                 |

### 3.2 Deploy 与执行中心

| ID        | QA 问题                                            | 预期结果                                                          |
| --------- | -------------------------------------------------- | ----------------------------------------------------------------- |
| P1-DEP-01 | 创建任务后 HTTP 请求立即返回，远程执行超过请求超时 | API 返回 intent/task id；Worker 异步执行，状态可查询              |
| P1-DEP-02 | 多目标执行中单台失败、其他成功                     | 每个 Attempt 独立记录 stdout/stderr/exit code；任务聚合状态可解释 |
| P1-DEP-03 | 超时、重试、取消和 Worker 重启                     | context 取消通知 executor；重试不覆盖旧 Attempt；最终状态单调收敛 |
| P1-DEP-04 | 部署期间 CMDB 标签/业务归属改变                    | 已启动任务使用原 target snapshot，不漂移到新目标                  |
| P1-DEP-05 | SSH 指纹变化、凭据失效、命令返回非零               | 任务失败且不泄漏凭据；错误可定位、审计可追踪                      |
| P1-DEP-06 | ListTasks、ListTargets、K8s List 处理大数据量      | 服务端分页和索引生效，无全量内存加载和明显超时                    |

### 3.3 Kubernetes

| ID        | QA 问题                                               | 预期结果                                                             |
| --------- | ----------------------------------------------------- | -------------------------------------------------------------------- |
| P1-K8S-01 | 在已绑定 Namespace 发布 Workload/Release              | 通过 scope、权限、resourceVersion 校验，生成完整 rollout observation |
| P1-K8S-02 | 在未绑定或其他业务域 Namespace 写入                   | mutation 前拒绝，K8s 无副作用                                        |
| P1-K8S-03 | 同时从平台和 kubectl 修改对象                         | stale resourceVersion 返回冲突，不覆盖外部更新                       |
| P1-K8S-04 | Secret 创建、读取、日志、审计、错误响应               | 明文永不回显；只显示引用/脱敏摘要；权限按动作分离                    |
| P1-K8S-05 | rollout 超时、Pod 失败、外部对象删除、重复 watch 事件 | Release condition 最终可解释，reconcile 可重试且幂等                 |
| P1-K8S-06 | Cluster credential 轮换、旧版本失效                   | 新任务使用新版本，旧任务按策略结束；审计记录版本                     |

## 4. P2 质量问题

- 是否已定义每个 Service 的 SLI/SLO、责任人和错误预算？
- Metrics、Logs、Trace 的标签是否能从 ServiceInstance/TargetRef 稳定关联？
- 告警是否具备分组、抑制、静默、升级和 Incident 关联？
- GitOps 与平台执行的事实源、冲突策略、回滚责任是否明确？
- 资源退役、凭据轮换、租户迁移、跨区域灾备是否有演练？
- CMDB 关系图、容量、成本和供应链风险是否只引用外部事实而非复制原始数据？

## 5. 验收矩阵

| 类别   | 必测范围                                          | 通过标准                         |
| ------ | ------------------------------------------------- | -------------------------------- |
| 功能   | CMDB/BizScope/Service/Deploy/K8s 主流程           | 正向流程可完成，状态和错误可解释 |
| 授权   | DataScope、scope ownership、细粒度动作            | 越权在 mutation 前拒绝           |
| 数据   | migration、唯一约束、软删除、回滚                 | 空库/升级/重复/故障恢复通过      |
| 可靠性 | 幂等、租约、重试、取消、reconcile                 | 重复和崩溃后不双执行、不永久卡住 |
| 安全   | SSH/kubeconfig/Secret、日志、审计                 | 凭据不落明文，操作可追溯         |
| 性能   | 分页、索引、批量目标、K8s List                    | 达到环境基线，无全量加载         |
| 前端   | permission/menu/i18n、loading/error/empty/confirm | 可访问、可回退、无未注册路由     |
| 运维   | metrics/health/logging、backup/restore            | 关键故障可定位，备份可恢复       |

### 5.1 任务级能力与验收矩阵

候选基线 `26b5f098` + 未提交工作树，Base `pantheon-base-v0.19.1`（`7f5cc804`）。状态以 manifest 为准；planned 行即“未提供 summary”，不得按源码存在推断可交付。证据链接只在同一候选、同一环境内有效。

| 包                      | 能力入口                                   | 权限 / 范围                                                                          | 验证类型                                                                                                                                     | 证据与候选                                                                                                  | 状态 / 开放项                                                                                                                                                                                 |
| ----------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX-04                   | 部署任务表单：固定/自定义模板秘密参数      | `business:deploy:task:create/update`、`business:deploy:credential:list`              | 隔离 MySQL 全量 deploy 套件 1448.217s；浏览器探针；gofmt/vet/tsc/vitest/构建                                                                 | completed；[summary](../../.harness/evidence/2026-11-30-ops-ux-04-deploy-secrets/summary.md)                | 历史/生产存量盘点未做（需授权）；无独立评审；未知密码键白名单待扩；维护者终验开放                                                                                                             |
| UX-05                   | 部署模板编辑表单                           | `business:deploy:template:update`                                                    | deploy 套件 915.425s；浏览器探针 4 图；tsc/vitest/构建                                                                                       | completed；[summary](../../.harness/evidence/2026-11-30-ops-ux-05-deploy-template-validation/summary.md)    | 无独立评审；DAG 画布归 UX-01；模板创建矩阵由套件覆盖                                                                                                                                          |
| UX-13                   | 服务实例创建                               | `business:service:list` + 业务域环境 options 权限                                    | service 45.318s / bizscope 8.319s（含双租户）；浏览器探针 5 图                                                                               | completed；[summary](../../.harness/evidence/2026-11-30-ops-ux-13-instance-environment/summary.md)          | 无独立 L2 评审；K8s namespace 绑定归 UX-14/UX-10；更新路径按设计不重校验                                                                                                                      |
| UX-01                   | 模板 DAG 编辑器                            | `business:deploy:template:list/update`                                               | DAG 单测 4/4；vitest 56 文件/442；构建；浏览器 4 图（分支/环/窄屏/暗色）                                                                     | completed；[summary](../../.harness/evidence/2026-11-30-ops-ux-01-deploy-dag-editor/summary.md)             | 无独立 L2 评审；环错误点名依赖 DFS 起点；未真实创建并执行任务比对预览；键盘遍历未脚本化；浏览器夹具未实机执行；维护者终验开放                                                                 |
| UX-02                   | 部署向导与预览确认                         | `business:deploy:task:create` + 实例深链                                             | 预览/选择 16 例 47.624s；vitest 55 文件/438；向导 smoke 25.9s + 编辑 smoke 11.3s；4 图                                                       | completed；[summary](../../.harness/evidence/2026-11-30-ops-ux-02-deploy-wizard/summary.md)                 | 无独立 L2；键盘逐步骤未脚本化；lint 既有红灯；维护者终验开放                                                                                                                                  |
| UX-03                   | 执行工作台与失败恢复                       | `business:deploy:task:view/detail/start`                                             | deploy 定向 13.225s；vitest 438；构建；浏览器 5 图；重试仅失败主机回归；隔离 SSH lane 3/3 PASS（`ux03-805a983fd005`）                        | completed；[summary](../../.harness/evidence/2026-11-30-ops-ux-03-deploy-workbench/summary.md)              | 无独立评审；正向“仅失败目标重试”受 3 次自动预算限制未实机重跑（回归测试锁定）；浏览器失败态为夹具；键盘遍历未脚本化；维护者终验开放                                                           |
| UX-06                   | 文件分发向导与批量指纹复核                 | `business:filedist:list`                                                             | filedist 套件 2.232s；vitest 30/30；构建；浏览器 7 图（格式/陈旧/窄屏/暗色/拒绝/详情/重试）                                                  | completed；[summary](../../.harness/evidence/2026-11-30-ops-ux-06-filedist-workflow/summary.md)             | 授权创建 403 fail-closed 已移交 UX-07（不声称创建成功）；无独立 L2；`GetTaskEvents` 空；>10 分页未走浏览器；无真实 SFTP；维护者终验开放                                                       |
| UX-07                   | 文件分发受限角色授权                       | filedist 权限 + DataScope                                                            | 待：双租户/部门/本人/撤销矩阵                                                                                                                | planned；无 summary                                                                                         | 启动条件 = 产品确认受限角色范围；未实现                                                                                                                                                       |
| UX-08                   | Velero 备份、计划与恢复界面                | `business:k8s:backup:list`                                                           | 待：真实 MinIO + CRD 对照                                                                                                                    | planned；无 summary                                                                                         | 未实现                                                                                                                                                                                        |
| UX-08/Schedule          | 计划编辑与 CRD 一致性                      | `business:k8s:backup:list`                                                           | 待：DB/CRD/provider 对照                                                                                                                     | planned；无 summary                                                                                         | 未实现                                                                                                                                                                                        |
| UX-08/BSL               | 存储位置归属与管理                         | `business:k8s:backup:list`                                                           | 待：双集群 BSL 归属                                                                                                                          | planned；无 summary                                                                                         | 启动条件 = 产品决策；未实现                                                                                                                                                                   |
| UX-09                   | ArgoCD 登记与 Application 工作台           | `business:cicd:argocd:list`                                                          | argocd 套件 12.199s（含预检失败回归）；浏览器探针 18 步 12 图；tsc/eslint/构建；golangci-lint new-from-rev                                   | completed；[summary](../../.harness/evidence/2026-11-30-ops-ux-09-argocd-workspace/summary.md)              | 无独立评审；最小角色矩阵未实测（权限合同已注册）；真实 provider 动作成功路径归 T12/provider 包；键盘遍历未脚本化；维护者终验开放                                                              |
| T12/T19 ArgoCD provider | 连接/创建/同步/刷新/回滚/最小角色          | `business:cicd:argocd:list`                                                          | 待：真实 provider + 角色/租户                                                                                                                | planned；无 summary                                                                                         | 生产 webhook 仍由 T12 合同承接；未实现                                                                                                                                                        |
| UX-10                   | K8s 发布预览与 rollout                     | `business:k8s:release:list`                                                          | 待：真实集群 + 逐容器核对                                                                                                                    | planned；无 summary                                                                                         | K8S-06 已并入：Helm 仅登记/快照；未实现                                                                                                                                                       |
| UX-12                   | 业务列表分页与 K8s 游标                    | 各模块 `:view`                                                                       | 后端 120→100+20 游标回归；workload/k8s 套件；tsc/eslint/i18n 门禁；i18n 缺失键与 effect 重置缺陷修复                                         | completed；[summary](../../.harness/evidence/2026-11-30-ops-ux-12-business-pagination/summary.md)           | 无真实 101 条浏览器样本；无独立 L2；混合视图仍限首页；Namespace 无游标（范围外）；维护者终验开放                                                                                              |
| UX-11                   | 可观测规则、通知与监控目标                 | `business:observability:alert_rule:view`、`metric_source:view`                       | 待：单测 + 浏览器 + 测试发送权限                                                                                                             | planned；无 summary                                                                                         | 未实现                                                                                                                                                                                        |
| UX-14                   | 实例运行态入口与稳定深链                   | `business:service:list` + `business:k8s:workload:list` / `business:cmdb:host:detail` | `tsc -b` + eslint；K8s workload 与 CMDB host 受权深链，缺权限/标识回退纯文本                                                                 | completed；[summary](../../.harness/evidence/2026-11-30-ops-ux-14-instance-runtime-links/summary.md)        | 未跑浏览器深链 smoke/最小角色；Release/GitOps/监控/备份入口后续；无独立 L2；维护者终验开放                                                                                                    |
| UX-15                   | 遗留组件与未接线权限键清理                 | 各模块注册/种子                                                                      | 消费者核对：2 个页面零消费者、3 个死注册、5 个无路由权限键；overlay/boundaries/menu-contract/build/vet/k8s test/tsc/eslint 全过              | completed；[summary](../../.harness/evidence/2026-11-30-ops-ux-15-legacy-and-permission-cleanup/summary.md) | 无独立 L2；未在隔离库重放旧库 seed 升级；维护者终验开放                                                                                                                                       |
| UX-16                   | 能力与验收矩阵                             | 无（文档）                                                                           | docs-frontmatter + task-packet + 链接核对                                                                                                    | 本任务产出见[证据](../../.harness/evidence/2026-11-30-ops-ux-16-capability-matrix/summary.md)               | 矩阵随包状态迭代；未完成能力不写成通过                                                                                                                                                        |
| CMDB-01/02              | 主机详情资产来源与邻接关系                 | `business:cmdb:host:view`                                                            | 待：来源/失联语义 + 实例/部署邻接                                                                                                            | planned；无 summary                                                                                         | 启动条件 = 资产来源范围确认；不做外部发现/全屏拓扑                                                                                                                                            |
| PERF-04                 | Deploy 大页面拆分                          | 现有权限不变                                                                         | 待：拆分前后 API/状态/DOM/smoke 对照                                                                                                         | planned；无 summary                                                                                         | 硬依赖 UX-01/02/03/04/05；未实现                                                                                                                                                              |
| 5.2 状态词汇            | Deploy/FileDist/K8s Release 状态与部分结果 | 各模块 `:view`                                                                       | 待：状态词一致 + 计数可见 + unknown 不可重试                                                                                                 | planned；无 summary                                                                                         | 硬依赖 UX-03/06/10；未实现                                                                                                                                                                    |
| OBS runtime             | Prometheus/VictoriaMetrics/Loki/Tempo      | `business:observability:*:view`                                                      | 待：四类 provider 稳态/失败/最小角色/租户                                                                                                    | planned；无 summary                                                                                         | 未实现；无 provider 授权时按包记录 gap                                                                                                                                                        |
| Release                 | 同候选安装/升级/回滚与发布验收             | platform admin                                                                       | 隔离 install/upgrade/repeat/rollback、uncached CGO race、当前候选 overlay rebuild PASS；Platform/System 与只读真机 Velero/K8s smoke 部分通过 | in-progress；[summary](../../.harness/evidence/2026-11-30-ops-release-candidate-acceptance/summary.md)      | Business 聚合 smoke 因缺 Velero registry data 退出 1，`test:smoke:all` 无成功回执；provider/角色租户/Security Gate/独立审查/维护者终验开放；T17 F1/F2 归 Base；远端进程终止不纳入本次发布范围 |
| Sonar CI                | 扫描越过 JRE 引导并产出质量门禁            | SonarCloud 项目授权 + CI 凭据                                                        | workflow_dispatch 46364520486 success @ `26b5f098`；新分析 `b081747a`                                                                        | completed；[summary](../../.harness/evidence/2026-11-30-ops-sonarcloud-scan/summary.md)                     | 质量门禁 `ERROR`（new_security_rating 5.0）整改由维护者另派任务；非必需检查不阻塞合并                                                                                                         |

历史证据范围：T13B [浏览器 smoke](../../.harness/tasks/2026-11-27-ops-deploy-orchestration-workflow/STATUS.md) 与 T19 [真实环境证据](../../.harness/tasks/2026-11-25-ops-residual-live-acceptance/STATUS.md) 只适用于其记录的候选与环境；新增包的真实 provider/SSH 验收必须重新复验，不能以历史结果替代。缺少 summary、review 或渲染证据的包在矩阵中保持“未提供”，直到对应任务补齐。

## 6. 发布退出条件

发布候选只有同时满足以下条件才可进入人工验收：

1. 所有 P0 问题通过，或有维护者批准的明确豁免。
2. P1 问题全部关闭，或记录风险、owner、截止日期和临时控制。
3. `BUSINESS_TEST_PLAN.md` 中的 Gate A-D 证据齐全。
4. clean checkout 构建、migration rehearsal、业务 smoke 和回滚 rehearsal 完成。
5. 前端改动有桌面/移动渲染证据；无法渲染时记录环境 gap，不声称 UI 完成。
6. `.harness/evidence/<task-id>/summary.md`、`review.md` 和命令清单可被独立执行者复核。

交付面演练的当前记录见
[`2026-11-20-ops-review-delivery-and-closeout`](../../.harness/evidence/2026-11-20-ops-review-delivery-and-closeout/summary.md)：
全新安装、升级、故障恢复与备份回滚已在隔离环境执行；前端静态托管（F1）与镜像版本注入（F2）仍是
foundation 上游 gap，不能据演练通过声称生产交付完成。
