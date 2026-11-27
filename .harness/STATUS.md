# Pantheon Ops 当前状态

本页是当前重点与验收 gap 的入口；状态和计数以 [TASK_INDEX](./TASK_INDEX.md) 及各包 manifest 为准。进度追加到目标任务 summary，历史检查点单独保存。

## 当前工作

- 当前执行主线：[审查整改父计划](./tasks/2026-11-20-ops-review-remediation/plan.md) / [执行队列](./tasks/2026-11-20-ops-review-remediation/EXECUTION_QUEUE.md)。原十包未验收 residual 由本主线承接。
- Base 消费版本及 commit 以 [foundation lock](../foundation-release.lock.json) 为准；产品 VERSION、消费版本、实际运行候选分别记录。
- 11/24 检查点记录 PR #205 合并到 `5e4dac4f`，随后第八轮记录 T06 读授权/路由的代码级收口及其残余 gap；这些结论只证明原候选。#209-#219 已并入 main（`11f9b004`；#216 已合并为 `98536489`）；本轮 O-01/O-04 两包在 `11f9b004` 上复核后提交，其余历史结论仍按原候选阅读。
- 11/24 关闭[业务指标语义与集群维度收敛](./tasks/2026-11-24-ops-metrics-semantics/manifest.json)：多集群容量按 `cluster` 标签拆分、主机状态改整快照归零、属性标签注释更正；含 RED/GREEN、`-race`、build、增量 lint 与边界门禁证据（L1/P2，代码级闭合，Grafana 资产对齐仍开放）。
- 11/24 关闭[Compose 凭据外置与废弃 DDL 挂载移除](./tasks/2026-11-24-ops-compose-credentials/manifest.json)：口令改为 `${VAR:?}` 必填插值、移除 `system_init.sql` initdb 挂载，配置解析级双证据（缺变量失败/齐备成功），运行态未测（L2/P1）。
- 11/25 收口：T04（核心租户隔离）、T16（真实环境验收）与父计划三包按维护者指示关为 completed；残余拆为 [T18 业务详情路由租户绑定](./tasks/2026-11-25-ops-tenant-detail-route-binding/manifest.json)（P1，等 Base 正式 release）与 [T19 真实环境残余验收](./tasks/2026-11-25-ops-residual-live-acceptance/manifest.json)（P0，等多租户/受限用户/测试 Redis/Ingress/Velero 环境）。completed 不代表生产验收。
- 11/26 确认 Base `pantheon-base-v0.19.0`（`cc2fe737`）已由 #223 消费：lock/VERSION/重建回执与四个官方资产 SHA256 一致；随该 release 生效的有 #525 静态/参数路由隔离（`pkg/permissionroutes`）、depguard 真实 module 前缀（O-02）与 `business_job_authorization`（T10 前置）。T18 已由 #224 关闭，T23 已并入消费提交并从任务树移除，T05 实现由 #222/#226 承接。
- 11/26 将 [T20 服务实例到部署入口](./tasks/2026-11-25-ops-service-instance-deploy-entry/manifest.json) 的未提交改动迁到 0.19.0 基线并重新验证（`go build ./...`、`go vet`、`tsc -b`、ESLint、`npm run build` 全部通过）；浏览器 smoke 与渲染证据仍开放。
- 11/26 收口 [Backend Tests MySQL/Redis CI 门禁](./tasks/2026-11-26-ops-backend-tests-database-services/manifest.json)：PR #227 已合并，PR 和后续 main 的托管 Backend Tests 均通过。Redis/UTC 回归断言在隔离本地 worktree 通过 14 项工作流测试，补强与收口记录待合入。Windows 完整 CGO race 通过（77 个测试包），详见 [验收记录](./evidence/2026-11-26-ops-backend-tests-database-services/summary.md)。
- 11/24 为 T04 补异步任务重启租户保持的回归测试（`deploy/tenant_async_recovery_test.go`）：隔离库写入 `tenant_id=4242`，新 `DeployService` 重载队列后执行器收到原租户，行租户不回退、无 tenant_id=0 副本（真实 MySQL `-race` PASS）。
- 方法消费 policy pin 已提供 CI 来源；新增 Harness helper/checker 尚未发行。本次机制改进见 [Harness 任务包](../../pantheon-harness/docs/harness/tasks/2026-11-24-workflow-context-improvement.task.md)。

- 11/27 收口本轮工作树：T14（扩展业务/异步租户隔离）与 T10（文件分发生命周期）补齐证据并转 completed；T05 的 V5 真实 SSH 与视觉证据已归档。T13 完成步骤键盘排序、回滚父子链接、业务域加载失败重试，浏览器 smoke 与定向回归通过后转 completed（暗色/长耗时渲染转 T19）。T11 复核 T20/T21/T22 交付与 service-link/rollback 回归（301.568s）后转 completed；真实 SSH/K8s 终态、`mark-result` 语义与最小角色 provider 转 T19。T12 增加请求租户绑定与 `(tenant_id, name)` 归属，持久防重放、generation/remoteUID 收敛与回调挂载仍依赖 Base CSRF 扩展与正式 release，保持 in-progress。T17/T19 当日按环境阻塞记录 planned；T19 已于 11/27 晚在主机执行 k8s lane 后转 in-progress（见下条）。
- 11/27 T19 主机侧验收（候选 `820f01b1`）：k8s 目标固定 `115.190.251.143:6443`（既有 k3s v1.36.3），**未使用本地 docker-desktop kube-context**；隔离库 `ops_t19_20261127` + 专用 Redis 26321，versioned migrations 86 表。**17 PASS / 0 FAIL / 0 BLOCKED**（集群注册、节点同步、命名空间、ConfigMap/Secret/Service CAS、扩缩容与 restart、Pod 日志 WebSocket、凭据轮换、写保护、Ingress/traefik、清理），主机零残留。**新发现**：`biz_k8s_ingress` 无任何采集/写入路径，真实 Ingress 存在但产品快照恒为空——Ingress 能力为半闭环，需独立修复包。Velero BSL 根因定位为 SeaweedFS S3 18333 无监听（namespace 只有 Service 无 Pod），修复未授权；V4/V7/race/WS 服务端释放仍开放。
- 11/27 T20/T21 交付候选（`feat/ops-instance-cmdb-delivery-20261127`，基于 `pantheon-base-v0.19.1`）重新验证：正式 migration 重建隔离库后，deploy API smoke 5 passed、CMDB/service 浏览器 smoke 25 passed；此前 401 为验证库缺 `tenants` 表及未设置 `PANTHEON_DEPLOY_CREDENTIAL_KEY` 的环境问题，不是产品回归。完整 `-race` 结果以本轮重跑为准。
- 11/27 新开并关闭 [Ingress 快照采集入口与同步权限](./tasks/2026-11-27-ops-ingress-snapshot-collection/manifest.json)（P1/L2，由 T19 的 `T19-INGRESS-SNAPSHOT` 拆包）：新增 `POST /business/k8s/ingresses/sync`，按 cluster + 可选 namespace 采集并把替换范围钉在可读命名空间（单事务只删/插本次范围、保留 `created_at`/`created_by`）；批量路由并入既有 `business:k8s:ingress:update`，前端 `canSync` 从 seed 里不存在的 `:sync` 键改为 `:update`，同步入口恢复可见。验证：`go test` 5/5、`go build`/`vet`、前端 type-check/eslint/vite build 全过；主机 `115.190.251.143:6443` 实机 **12/12 PASS**（采集 → 列表 → provider 变更 → 刷新不重复 → 未绑定命名空间被拒），清理后零残留。**三个显式 gap 已关闭**：`ingressErrorCode` 把命名空间归属拒绝从 500 改为 403（fail-closed 不变：无绑定仍返回空快照 200）；隔离运行时 9/9 探针证明非管理员矩阵（持 update 可同步、持 list 只可读、授权不绕过归属）；Ingress 页面补齐明暗 × 1440/390 视觉证据并加上该页首个 Playwright 用例——**该用例当场抓到第二个缺陷**：只加后端 seed 不够，按钮文案渲染成原始 key `business.k8s.ingress.syncAll`，补前端运行时语言资源与 v12 locale 后才可读。仍开放：`GAP-PERM-UPDATE-IMPLIES-LIST`（update 不隐含 list）与 `k8s.ingress.not_found` 未映射 404，均刻意保留。

## 仍开放的验收边界

- T04 核心租户隔离已收口（completed）；详情路由绑定转 T18，写入路径与 multi 端到端转 T14/T19。11/24 追加的 `TestAsyncRecoveryKeepsOriginatingTenant` 固定“重启后重载任务仍用原租户”的恢复路径。
- T06/T07：NamespaceAll/读路由绑定、真实集群凭据轮换、断网/取消与 UI 草稿恢复仍按对应任务证据验收。
- T08：goroutine 释放、慢客户端背压、重连渲染证据。
- T09：旧完整 deploy 套件 1800 秒超时，不能记 PASS；相关定向测试结果只证明其范围，LiveVM 与完整 suite 由当前任务承接。
- T12：真实 ArgoCD provider、webhook 密钥和源仓库配置缺口保持显式；未配置不宣称验收。
- T16 已收口（completed），环境类残余（V4/V7/V8、Ingress、Velero、race Redis、ArgoCD 密钥、WebSocket 资源释放）转 T19；T17 仍负责全新安装/回滚与交付收口；最终维护者验收仍开放。
- 非必需外部 CI 红灯按原证据记录；不修改必过策略或使用 solo-override。
- 外部审查 2026-11-24 新增发现：O-01 已由[Compose 凭据外置与废弃 DDL 挂载移除](./tasks/2026-11-24-ops-compose-credentials/manifest.json)关闭——`docker-compose.yml` 两处口令改为 `${VAR:?}` 必填插值、移除 `system_init.sql` initdb 挂载；容器启动与首建库尚未实测（本机 Docker daemon 未运行）。O-02 `backend/.golangci.yml` 的 depguard 空转已在 Base 源码修复（Base 任务 `2026-11-24-golangci-depguard-boundary-paths`：三条 deny 路径改为真实 module 前缀 + 回归测试，探针证明 0 issues→1 issue），但该文件属 Base 跟踪、不在 `business-overlay.json` overlay 清单内，Ops 仍持过期副本；须经正式 foundation release 与 overlay 重建才会生效，不在下游手改。真实跨层门禁 `scripts/harness/check-boundaries.mjs` 一直生效（strict 0 findings），因此空转的是纵深防御层而非门禁本身。

## 下一步与恢复

从执行队列选择前置已满足的任务，读 manifest、最新 summary/review，核对当前文件后继续。需要环境时先验证候选身份、DB/Redis隔离、内存及 provider 可用性；超时先定位阻塞，不重复运行同一无变化尝试。

## 历史

- [完整原状态快照](./archive/2026-11/STATUS-before-workflow-improvement-20261124.md)：所有原结论、候选和检查点按原字节保留。
- [开工时原状态](./archive/2026-11/STATUS-at-workflow-intake-20261124.md)：保留最初备份；上方快照还包含整理期间追加的第八轮检查点，两份原文均保留。
- [ARCHIVE](./ARCHIVE.md)：完成/归档不代表当前产品和视觉验收。
