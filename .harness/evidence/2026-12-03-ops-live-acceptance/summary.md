# 2026-12-03 Ops 全量真机验收

## 候选

- HEAD `302fa787fa672f95cda08c51969a6b5d31b67e53`（当前工作树含本轮修复）
- Base 锁定 `pantheon-base-v0.19.1` / `7f5cc804b86394724d42a60dbbb559b610fa2279`
- 后端二进制 SHA256 `67A92D6041F4AB8158E257007984CAE7174CAF8AE80E9C1EAF9A66528DE38ED1`

## 环境

- 隔离数据库 `pantheon_ops_k8s_20261203`，API `127.0.0.1:18080`
- 前端 Vite `127.0.0.1:5173`（hover/截图）与 smoke 临时 `5173/5174`
- 真实 115 k3s 集群（cluster ID 1，`https://115.190.251.143:6443`，v1.37.2+k3s1，healthy）
- MySQL `127.0.0.1:3306`、Redis 本机隔离实例；未触碰共享生产库

## 真实 provider

### OBS 四类 provider（115 k3s）

| Provider        | 地址                                | 验证                                                                               |
| --------------- | ----------------------------------- | ---------------------------------------------------------------------------------- |
| Prometheus      | `http://115.190.251.143/prometheus` | datasource healthy；`up`、`prometheus_build_info` 可查                             |
| VictoriaMetrics | `http://115.190.251.143/vm`         | datasource healthy；`pantheon_accept_metric` 可查                                  |
| Loki            | `http://115.190.251.143/loki`       | datasource healthy；`{job="pantheon-accept"}` 返回真实日志                         |
| Tempo           | `http://115.190.251.143/tempo`      | datasource healthy；`service.name=pantheon-accept` trace 可搜索、可按 traceID 读取 |

- 四类 datasource 在 Pantheon 中创建并 `test` 返回 `healthy:true`。
- 创建 webhook 通知渠道并测试成功；创建 `vector(1)` 告警规则（interval 60s、for 60s），真实触发 firing 并投递到 webhook receiver。
- 监控对象 `Acceptance Prometheus` 创建成功。

### Velero

- 115 集群已安装 Velero v1.19.0（AWS plugin），使用 MinIO S3 `http://minio.velero.svc:9000`、bucket `velero`；BSL `default` 状态 `Available`。
- 真实备份 `accept-real-backup-nosvc`：**Completed，0 errors / 0 warnings**（排除 Services 以避免 NodePort 冲突）。
- 真实恢复 `accept-real-restore-nosvc`：从备份恢复到 `pantheon-restore-nosvc`，**Completed，0 errors / 1 warning**（`kube-root-ca.crt` 已存在）；`accept-argocd-config` ConfigMap 内容恢复为 v2。
- 计划 `accept-real-schedule`（`*/5 * * * *`）已创建并产生 Completed 备份 `accept-real-schedule-20261203162538`。
- 产品 `POST /business/k8s/backup/sync?clusterId=1` 返回 `backups:2, schedules:1, restores:1, locations:1`；`backup-workbench.spec.ts` **1/1** 通过。
- 说明：首次恢复包含 Services 时因 NodePort 30080/30222 已分配出现 2 个错误，属于同集群 NodePort 冲突；排除 Services 后恢复干净完成。

### Kubernetes events 子视图

- 新增只读接口 `GET /business/k8s/clusters/:id/workloads/:namespace/:kind/:name/events`，返回工作负载自身及其 Pod / ReplicaSet 的事件，按最近发生时间倒序，最多 200 条；复用 namespace read + `business:k8s:workload:view` 权限。
- 工作负载页新增“事件”入口与抽屉，展示类型、原因、对象、消息、次数、最近发生；zh-CN/en-US 键已补。
- 真实环境验证（115 cluster 1 / `kube-system` / `metrics-server`）：接口返回 9 条真实事件（含 `Pod/metrics-server-...` 的 `Unhealthy` Warning）；页面抽屉渲染 9 条。
- 一次性最小角色 `events_viewer_role` / 用户 `events_viewer`：workload list 200、events 200（9 条）、scale 403 `permission.denied`；验收后删除，剩余仅 admin。
- `k8s-pages.spec.ts` 新增事件抽屉用例，套件 **19/19** 通过。

### Deploy SSH

- 在 115 集群部署 `ssh-target`（OpenSSH 10.3，NodePort 30222，用户 `pantheon`，SFTP 可用）。
- 产品 CMDB host `accept-ssh-target`、deploy credential `accept-ssh-key`、package `accept-echo`。
- 任务 `accept-ssh-install`（task 5）真实 SSH 执行成功：stdout 含 `pantheon-accept-ssh`、hostname、uid，Duration 11s，1 成功 / 0 失败。

### FileDist

- 本地 storage `accept-local`，上传 `accept-file.txt`。
- 分发任务 `accept-filedist-7` 通过 SFTP 写入 `/config/upload/accept-file-7.txt`，任务 `completed`，progress 100，1 成功 / 0 失败；远端文件 37 字节且内容一致。

## 角色与数据范围

| 用户                | 角色                    | 权限数 | 菜单         | K8s 工作负载读 | K8s 写                    | 业务域列表           |
| ------------------- | ----------------------- | ------ | ------------ | -------------- | ------------------------- | -------------------- |
| `accept_viewer`     | `acceptance_viewer`     | 48     | 8 个业务菜单 | 200（5 条）    | 403                       | 仅本范围 1 个        |
| `accept_operator`   | `acceptance_operator`   | 128    | 8 个业务菜单 | 200（5 条）    | 403（namespace 归属拒绝） | 1 个；创建 scope 200 |
| `accept_restricted` | `acceptance_restricted` | 20     | 4 个业务菜单 | 403            | 403                       | 仅 dept 2 的 1 个    |

- 动态菜单按角色裁剪：restricted 只看到 CMDB、业务域、服务目录、可观测中心。
- 一次性 dept `Acceptance Ops`（id 2）与三组角色/用户已在验收后删除；当前仅保留 `admin`，删除回执见 commands.json。

## 自动化

- `npm run test:smoke:all` **exit 0**：Platform 195/195、System 119/119、Business 83/83，共 **397 passed / 0 failed**。
- 回执：[smoke-all.log](./smoke-all.log)（完整单命令输出，含各 suite 通过数）。最终代码（含 K8s i18n/CSS 与 CMDB 修复、临时角色已删除）重新执行同一命令仍为 397/397。
- 关键子套件：K8s 18/18、Velero 1/1、Deploy 17/17 + API 5/5、Observability 5/5、Service 21/21、CMDB 10/10、Platform full 77/77。
- `go test ./modules/business/filedist/...`、`go build ./...`、前端 `tsc -b` 通过（见 commands.json）。

## 本轮修复

1. K8s workload 命名空间归属拒绝 500 → 403（前序提交 `e720829c`）。
2. FileDist `executeTask` 复用 task 模型查询 targets 导致 `Unknown column 'task_id'`；改为独立 session + target model。
3. FileDist 进度监控复用 target 模型更新 task 导致 `Unknown column 'failed_count'`；改为每次查询独立 session。
4. FileDist 手动 start 与 due dispatcher 竞争返回 409；running 状态改为幂等成功。
5. K8s cluster detail 缺 i18n 键（CPU/内存/API Server/节点表头/状态）与 CMDB hero CSS；补齐 zh-CN/en-US 并复用 `cmdb.css`。
6. CMDB smoke 的 host detail 用例硬编码 `/host/1`，在验收库与真实 host 冲突；改为缺失 ID `987654321`。
7. Kubernetes 无 events 产品子视图；新增只读 events 接口、工作负载事件抽屉与最小角色验证。
8. 最终自动化验收发现 compat 模式下 `/system/tenant-ops/overview` 将 `plans/items: null` 当数组渲染，整页崩溃；新增 `normalizeOverview` 归一化与单元测试，路由复验通过。

## 最终自动化验收（2026-12-04）

用户将最终人工验收委托给执行代理后，执行了 1440x900 全菜单路由巡检：

- **56/56** 个可见菜单路由通过；无原始 i18n key、无加载失败文案、无 console error、无 page error。
- `/system/i18n` 的 key 列表是页面数据本身，已从原始 key 检查中排除。
- 巡检发现并修复 `/system/tenant-ops/overview` 的 P1 空数组崩溃；`overviewResponse` 单元测试 2/2，修复后页面无错误。
- 修复后重新执行 `npm run test:smoke:all`：Platform 195/195、System 119/119、Business 83/83，**397/397 passed**。
- 全仓 Harness 门禁全部转绿：evidence、task-packet、review、runtime-evidence、encoding、docs、frontmatter、inventory、template、visual、structure 等均 exit 0。
- 路由巡检明细：[route-sweep.json](./route-sweep.json)；租户总览截图：[tenant-ops-overview-1440-light.png](./screenshots/tenant-ops-overview-1440-light.png)。

## 截图

34 张，位于 [screenshots](./screenshots/)：桌面/暗色/390 手机，覆盖 dashboard、K8s 集群/工作负载/事件/Velero、OBS 监控/告警/日志/链路、部署任务成功详情、文件分发、CMDB 主机、角色/用户、受限角色菜单与 403、Argo CD 应用页与租户总览。

- Argo CD：server 注册/连接 `connected:true`；应用 `accept-live-app` create/refresh/sync/rollback/refresh 均通过，sync history 7/9/10/11 全部 Succeeded，live 与产品本地状态均为 Synced/Healthy，ConfigMap 随 sync/rollback 更新；viewer/operator 最小角色矩阵通过，临时角色已删除。
- 最终代码复跑 `k8s-pages.spec.ts` 19/19、`cmdb-pages.spec.ts` 10/10。

## 显式 gap

- 无产品功能 gap。最终验收由用户明确委托执行代理完成，以 56/56 路由巡检 + 34 张截图 + 397/397 smoke 作为验收证据。
- 61 个 2026-09-23 前历史 task packet、18 个历史 review 快照保留在显式 legacy allowlist 中；当前格式门禁为 0 error。
