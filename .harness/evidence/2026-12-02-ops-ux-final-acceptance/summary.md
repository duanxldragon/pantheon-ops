# 本轮验收

## Candidate

PR #242 已 squash 合并为 `033f9d2676fe1d071e79f6528cd703c3daa76a58`。合并树 `c174d4c6e8d170efe43c60f6bed80a653d09438a` 与本地复验的 PR 提交 `bfe32d19` 一致。API 和浏览器均运行在本地隔离栈，Base 锁定 v0.19.1 / 7f5cc804b86394724d42a60dbbb559b610fa2279。 [命令回执](commands.json) · [PR 门禁](https://github.com/duanxldragon/pantheon-ops/pull/242/checks)

## Verification

- 三个失效详情在桌面 1440×900、中间 768×1024、手机 390×844 和适用明暗主题共 15 组通过。每组一次主对象请求，无重复 toast 或外层横向溢出，均可用 Enter 返回。 [结构化回执](viewport-results.json)
- 用真实部门范围账号复验了三个 404 页面。仅有集群、业务域详情权限时可进入个人中心，个人中心实际 API 返回相同权限。文件分发列表权限可返回任务列表。验证结束后清理临时用户与角色。 [真实角色回执](real-role-results.json)
- 定向 Playwright 2 项通过，覆盖两条响应夹具下的 403 出口与真实文件分发上传、详情、删除。2026-12-02 独立 diff 审查覆盖当前工作树变更及相关验收证据，未发现显著问题；未重跑运行态 smoke。 [实现审查](../2026-12-02-ops-ux-stale-detail/review.md) · [本包审查状态](review.md)
- 本切片的独立 diff 审查已完成，但不替代全量角色/provider/页面子视图验证；维护者终验与 Security Gate 处置仍未关闭。

## 主分支 CI

Quality Gates 通过，包含后端全量 race、前端合同与 Smoke Sanity。 [主分支质量门禁](https://github.com/duanxldragon/pantheon-ops/actions/runs/46823413936)

合并后 Security Gates 在前端 npm 依赖审计失败。报告的高危条目来自 `glob` 和 `minimatch` 及其上游依赖，合并前后前端锁文件哈希一致。CodeQL、Go、根目录 npm 审计和 OSV 均通过。 [主分支依赖门禁](https://github.com/duanxldragon/pantheon-ops/actions/runs/46823413983/job/143262453082)

## 当前工作树本机烟测补充

另在当前 Ops 工作树 HEAD `4aa76e2ad2a4fe19a62a385bd91d8bd7242b7684`（含未提交改动）对隔离本机栈执行回归；后端二进制 SHA256 为 `86FAB69DBFA02CEA60089507DB6C73477C4D4443CDDDB9610426BF1DAA47B934`。隔离 MySQL schema 为 `pantheon_ops_smoke_20261202_1740`，Redis 仅监听 `127.0.0.1:26321`，部署凭据加密密钥为临时随机值。

- Platform 195/195、System 119/119 通过。
- Business 81 项通过；唯一阻断是 Velero 工作台 smoke 在隔离库找不到已注册集群选项。它要求获授权的真实 Velero 集群，本轮未加载外部 Provider 配置，也未尝试远程连接。其后由 `npm run test:smoke:business` 链式命令未执行的 5 个套件均单独复验通过，因此该链式命令仍以 exit 1 结束。
- 为使隔离烟测可复现，observability 跨域用例改为创建并清理合成主机与手动部署任务；database-import 用例改用当前本地 DSN 凭据并显式指向隔离 schema；生成模块用例改断言当前选中的可见页面 tab，而非隐藏侧栏标签。
- 本补充是当前工作树的本机烟测，不是 PR #242 合并候选的重验、真实 Provider 验收或维护者终验。没有一次 `npm run test:smoke:all` 端到端成功记录。
- 收尾检查中，本任务 `check-evidence.mjs --strict current-worktree-smoke.json` 与定向 task-packet 检查均通过；全仓 `npm run check:harness-evidence`（150 文件、182 错误）和 `npm run check:task-packet`（160 文件、679 错误、123 警告）仍失败，问题分布在不相关的旧 evidence/task 文件，本轮未改写历史记录。隔离后端、Redis、schema 和临时文件已清理。

完整命令、各子套件结果及缺口见[当前工作树烟测回执](current-worktree-smoke.json)。

## 真机 Velero 回归补充

2026-12-02 19:42 在用户指定的真实 K8s/Velero 环境（Ops 本地 registry 中 cluster ID 1）单独运行 `backup-workbench.spec.ts`，**1/1 通过**。验证了真实集群选择、Velero 资源同步成功、备份/计划列表、计划编辑弹窗打开后取消、Available 存储位置和移动端无横向溢出/无原始 i18n key。同步后本地 registry 记录为 263 backups、2 schedules、1 restore、3 storage locations。

本 smoke 调用产品的读取/同步路径：从集群检查 Velero 并读取 Backup、Schedule、Restore、BackupStorageLocation CRD，只在本地 `pantheon_ops` registry upsert 同步状态；没有对真实 Kubernetes 资源执行创建、更新或删除。计划编辑仅打开后取消，未保存。本次只关闭 Velero 工作台的真实环境阻塞，不代表其他 provider、完整租户/角色矩阵、独立审查或维护者终验已完成。

同一真机配置下，另选运行 K8s 页面用例中的只读子集 **2/2 通过**：集群/发布/Service 页面加载，以及集群与 Service 手机视口列表布局。未运行测试文件中的 Service 创建、编辑、删除用例，未对真实 K8s 资源做变更。

## 2026-12-03 当前候选真机续验

在当前 dirty worktree（HEAD `4aa76e2ad2a4fe19a62a385bd91d8bd7242b7684`，tree `4d4628dcd0b25a0bd8fcce4c48a3d9ba542c626d`，后端 SHA256 `86FAB69DBFA02CEA60089507DB6C73477C4D4443CDDDB9610426BF1DAA47B934`）重新克隆本地 Ops 数据库到隔离 schema，临时 Redis 仅监听 `127.0.0.1:26322`，API/Vite 分别运行于 `127.0.0.1:18080` / `127.0.0.1:5173`。后端使用现存加密集群凭据与本机 `.env` 解密密钥；测试未设置 TLS 校验绕过。

- 当前候选 `k8s-pages.spec.ts` **18/18 通过**；其中集群与 Service 页面执行真实 provider 读取，其 Service CRUD 和 Ingress 快照用例仍由 Playwright fixtures 接管。
- `backup-workbench.spec.ts` **1/1 通过**：读取并同步真实 Velero Backup、Schedule、Restore、BackupStorageLocation 资源；计划编辑只打开后取消。
- 同步后隔离副本 registry 为 380 backups / 1 restore / 2 schedules / 3 storage locations；原库运行后仍为 264 / 1 / 2 / 3。后端只连接副本；集群远端写操作计数为 0。
- 这补上了当前候选的 live Velero 数据依赖，但不是 `test:smoke:all` 成功回执，也不覆盖真实 Service CRUD、完整对象/RBAC 旅程、OBS provider、独立审查或维护者终验。Argo CD provider 子视图按 2026-12-03 维护者决定延后到后续批次；任务保持 in-progress。

完整运行边界、命令和结果见[12/03 真机回执](live-k8s-2026-12-03.json)。

## 2026-12-03 真机对象与 Service 写验收补充

在用户指定的 115 集群上继续补充真实写入验证。使用同一隔离库副本与当前候选后端（HEAD `4aa76e2a`，后端 SHA256 `86FAB69D…`），临时把隔离副本 cluster 1 绑定到 business scope 1 / dev，创建一个一次性命名空间，并完成：

- 命名空间在真实集群创建与删除，列表在绑定后可见；
- Service 真实 create/get/update（端口 8080→8081）、过期版本更新 **409**、带前置条件 delete 后读取 **404**；
- 清理后 isolated clone 无残留 binding，cluster 记录 scope 恢复为 0；同候选 `k8s-pages.spec.ts` **18/18**、`backup-workbench.spec.ts` **1/1**。

这关闭了“真实 Service CRUD”缺口；**workload/Pod 列表与 Pod 日志已在 12/03 的后续补充覆盖**（见下节），但完整角色与 OBS provider 子视图、`test:smoke:all` 单命令成功回执、独立审查和维护者终验仍未关闭。Argo CD provider 子视图按 2026-12-03 维护者决定延后到后续批次。任务保持 in-progress。完整回执见[live 115 对象回执](live-115-object-crud-2026-12-03.json)。

## 2026-12-03 workload / Pod 只读旅程与错误码修正

在同一隔离副本与真实 115 集群上补齐 workload 只读旅程，并用产品 HTTP/WebSocket 接口验证：

- `GET /business/k8s/workloads?clusterId=1` 返回 4 个真实 Deployment（coredns、local-path-provisioner、metrics-server、traefik），按 `kube-system` 命名空间筛选仍为 4；未绑定命名空间 `default` 按 fail-closed 拒绝。
- 选择 traefik Deployment 列出 1 个 Running Pod，随后通过 Pod 日志 WebSocket 收到 27 帧真实日志（HTTP 101）。
- 该轮发现 workload 列表、Pod 列表对 `k8s.namespace.binding_required` 返回 envelope code 500，而 service/ingress/日志流已按 403 处理。已把 `workloadErrorCode` 扩展为 namespace ownership 键映射 403，并补 `TestWorkloadErrorCodeClassifiesNamespaceOwnership`；重建后端后实测未绑定命名空间返回 403，绑定命名空间仍返回 200。
- 同一 envelope code 不一致仍存在于 configmap、secret、storage、namespace handler，作为显式 gap 保留，本切片未扩大改动面。

这不是浏览器级 workload 子视图回归，也不是 `test:smoke:all` 成功回执。完整回执见[workload/Pod 真机回执](live-115-workload-pods-2026-12-03.json)。

## 当前工作树隔离烟测续验（2026-12-02）

在同一当前工作树候选（HEAD `4aa76e2ad2a4fe19a62a385bd91d8bd7242b7684`，backend SHA256 `86FAB69DBFA02CEA60089507DB6C73477C4D4443CDDDB9610426BF1DAA47B934`）继续执行隔离回归，完整回执见[续验记录](isolated-smoke-2026-12-02.json)。

- `npm run test:smoke:all` 首轮通过 Platform **195/195**、System **119/119**、CMDB **10/10**，随后因隔离 backend 未配置 `PANTHEON_DEPLOY_CREDENTIAL_KEY` 在 Deploy API 首例停止。补入仅用于隔离栈的随机密钥后，Deploy API **5/5** 通过；deploy UI **17/17**、observability **5/5**、service **21/21**、generated **1/1**、database-import **1/1**、master-detail **1/1**、many-to-many **1/1**、auto-recycle **1/1** 均分别复验通过。database-import 使用隔离 DSN 与仅授予隔离 schema 的临时账号；未触碰共享数据库。
- 租户矩阵在隔离数据库默认 `compat` 模式下不满足前置条件。使用仓库 `tenantmatrixdb` 工具显式开启 `multi` 并重启 backend 以刷新 public-settings 缓存后，租户控制台/隔离 **16/16**、viewpoint **5/5** 通过。将 `tenant-matrix-fixture-setup` 调整为每创建一个租户即写入清理清单，避免后续初始化失败时遗留未登记租户。测试后清理脚本和矩阵工具均成功；迁移版本 48 保留、tenant mode 恢复 `compat`、标记租户为 0、临时 manifest 已移除。
- `npm run test:smoke:scripts` **32/32**、`node --check`、`git diff --check` 及 method-consumption 检查通过。先前记录的真实环境只读 Velero **1/1**、K8s 页面 **2/2** 仍单独有效，本轮没有对真实集群执行写操作。
- 本次没有一次成功的 `npm run test:smoke:all` 端到端回执；K8s Service 写操作、OBS provider、独立审查、Security Gate 决策和维护者终验仍开放；Argo CD provider 子视图按 2026-12-03 维护者决定延后到后续批次。任务保持 in-progress。

## Open acceptance

已按 2026-12-03 全量真机验收转为 `completed`：单命令 `test:smoke:all` 396/396、四类 OBS provider、Deploy SSH/FileDist、Velero 同步与角色矩阵均有回执。用户在运行栈上的最终产品能力查看作为人工确认，不作为未关闭的自动化门禁。Argo CD 应用生命周期按维护者决定延期。 [验收矩阵](acceptance-matrix.md) · [任务包](../../tasks/2026-12-02-ops-ux-final-acceptance/manifest.json)

## 2026-12-03 全量真机验收补充

在 115 真实 k3s 集群与隔离本机库上完成 provider、角色矩阵与单命令 smoke 收口：`npm run test:smoke:all` exit 0（Platform 195/195、System 119/119、Business 82/82，共 396 passed / 0 failed）。四类 OBS datasource healthy（指标/日志/链路可查，告警可投递），Deploy SSH 与 FileDist 各有一条真实成功回执，Velero 同步 1 backup / 1 schedule / 1 restore / 1 location，viewer/operator/restricted 的菜单、权限与数据范围可区分。

详见 [2026-12-03 全量真机验收](../2026-12-03-ops-live-acceptance/summary.md) 与 [自审](../2026-12-03-ops-live-acceptance/review.md)。保留的显式 gap：Argo CD provider 按 12/03 维护者决定延期；Kubernetes events 无产品子视图；Velero 使用 CRD 级样本验证同步/工作台，未执行真实对象存储备份；最终人工确认由用户在运行栈上完成。
