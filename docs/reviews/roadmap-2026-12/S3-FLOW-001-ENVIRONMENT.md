---
title: S3 FLOW-001 黄金路径与业务验收环境定义
doc_type: Plan
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S3-FLOW-001-ENVIRONMENT.md
  - .harness/tasks/2026-12-27-ops-s3-flow-acceptance-env/intake-card.md
---

# S3 FLOW-001 黄金路径与业务验收环境定义

- 基线：`pantheon-ops` main `07d54fdb...`（当前工作树含 2026-12-27 S2/FLOW-001 文档与 CMDB S3776 重构）
- 环境探测：`.harness/evidence/2026-12-27-ops-s3-flow-acceptance-env/env-probe.json`
- 关联任务包：`docs/harness/tasks/2026-12-27-ops-s3-flow-acceptance-env.task.md`

## 1. 当前环境探测结果（只读，无凭据输出）

| 资源                                                   | 当前状态                | 用途/说明                                                                                                               |
| ------------------------------------------------------ | ----------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 本地 MySQL 3306                                        | reachable               | 本地测试/验收数据库（隔离临时库或测试前缀）                                                                             |
| 本地 Redis 6379                                        | reachable               | 本地缓存/会话/测试依赖                                                                                                  |
| Docker daemon                                          | daemon-up-no-containers | 可用镜像：`pantheon-cmdb-isolated-ssh:latest`、`golang:1.26`、`mysql:8.4`、`redis:7-alpine` 等；可起隔离 Linux SSH 靶机 |
| SSH 验收靶机（`.env.local` `ACCEPT_SSH_*`）            | reachable               | 既有隔离 Linux 靶机；写操作优先使用一次性 Docker 容器 `--rm`，避免污染共享靶机                                          |
| SSH Exporter 端口                                      | reachable               | 主机监控 exporter 采集                                                                                                  |
| `ACCEPT_PROMETHEUS_URL`                                | **unset**               | FLOW-007/008/021/022 监控/告警数据源缺失                                                                                |
| `ACCEPT_LOKI_URL`                                      | **unset**               | FLOW-022 日志关联缺失                                                                                                   |
| `ACCEPT_TEMPO_URL`                                     | **unset**               | FLOW-022 链路关联缺失                                                                                                   |
| `ACCEPT_ARGOCD_URL`                                    | **unset**               | FLOW-012/013 Argo CD 真实状态缺失                                                                                       |
| `ACCEPT_K8S_API_SERVER` / `ACCEPT_K8S_KUBECONFIG_PATH` | invalid-url / missing   | FLOW-009～014 K8s 集群接入缺失                                                                                          |
| Node / Playwright Headless Shell 1260                  | v24.14.0 / present      | 真实浏览器验收可用（S0/S2 已使用）                                                                                      |

结论：**主机→SSH/CMDB→Service→Deploy 的本地链路具备执行条件**（真实后端 + 本地 MySQL/Redis + Docker 隔离 Linux 靶机 + Playwright）；**Observability 真实数据源、K8s/Argo CD 真实集群当前未配置**，FLOW-007/008/009～014/021～022 的完整 E2E 需维护者提供环境或登记 RC1 限制，禁止 Mock/假数据替代。

## 2. 测试租户、角色与数据隔离规则

- **测试租户**：优先使用隔离测试库/独立测试租户；若使用共享本地库，所有实体使用唯一前缀 `flow-<YYYYMMDD>-<random>`（主机名/IP/服务/业务域/任务/脚本/部署模板均带前缀）。
- **角色**：
  - 管理员：仅用于创建验收数据与授权；
  - 只读受限角色：仅分配查看权限，用于验证写操作隐藏/403 与拒绝无副作用；
  - 跨租户/跨 DataScope 反例：使用另一测试租户/部门验证隔离，不触碰既有业务数据。
- **清理规则**：
  - 通过 API 删除测试前缀实体；无法删除的测试库/容器直接销毁（临时 MySQL 库 `DROP DATABASE`、Docker 容器 `--rm` 并在结束时 `docker rm -f`）。
  - 清理结果记录在对应 FLOW 任务证据；测试不得写入生产数据或共享业务租户。
  - 每次验收前记录基线计数，验收后确认无遗留前缀数据。

## 3. 四条黄金路径环境定义

### 3.1 主机 → BizScope → Service → Deploy → Observability（FLOW-002～008）

| 资源         | 要求                                                                                                   | 当前可用性                                |
| ------------ | ------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| 测试主机     | 隔离 Docker Linux SSH 靶机（`pantheon-cmdb-isolated-ssh:latest`）或专用测试主机；主机 Key/凭据仅测试用 | 可用（镜像存在；12-24 隔离 lane 曾使用）  |
| 网络         | 本地后端/前端到 SSH 端口可达；Exporter 端口可达                                                        | 可用                                      |
| 业务域/环境  | 独立测试前缀业务域与环境，绑定测试主机                                                                 | 需在 FLOW-002 创建                        |
| Service 样例 | 测试应用 + 服务 + 实例，引用稳定主机 ID                                                                | 需在 FLOW-003/004 创建                    |
| 部署包       | 小型可重复执行的测试部署包（如写测试标记/启动无害进程），不依赖生产制品                                | 需在 FLOW-005 准备                        |
| 监控数据源   | Prometheus 可达且目标有真实指标；告警规则/事件                                                         | **缺失**（`ACCEPT_PROMETHEUS_URL` unset） |
| 清理         | API 删除测试前缀 + Docker `--rm` + 临时库回收                                                          | 规则已定义                                |

### 3.2 K8s → Workload → Service → Deploy/Argo CD → Observability（FLOW-009～014）

| 资源               | 要求                                                                      | 当前可用性                                            |
| ------------------ | ------------------------------------------------------------------------- | ----------------------------------------------------- |
| 测试集群           | 专用 k3s/Docker Desktop Kubernetes（kubeconfig 可用、凭据有效、版本兼容） | **缺失**（kubeconfig missing，API server 值 invalid） |
| Namespace/Workload | 独立测试 namespace + 测试 Deployment/Service/Pod                          | 待集群就绪                                            |
| Argo CD            | 可达实例、测试 Application；区分 Sync/Health/Manifest Diff                | **缺失**（`ACCEPT_ARGOCD_URL` unset）                 |
| 监控数据源         | Prometheus/日志/链路上下文可用                                            | **缺失**                                              |
| 清理               | 删除测试 namespace + 测试 Argo CD Application；不触碰默认 namespace       | 规则已定义                                            |

### 3.3 Deploy 预览/执行/部分失败/重试/回滚（FLOW-015～020）

| 资源          | 要求                                                                          | 当前可用性         |
| ------------- | ----------------------------------------------------------------------------- | ------------------ |
| 多目标主机    | 至少 2 台测试主机（可起 2 个 `--rm` Docker 容器模拟部分失败，一台可注入失败） | 可准备（镜像存在） |
| 部署模板/任务 | 测试模板与目标快照；可控制失败/重试/取消/超时（无害命令）                     | 需在 FLOW-015 准备 |
| 服务回写      | 测试 Service 实例与 CMDB 主机关联                                             | 依赖 FLOW-003/004  |
| 回滚语义      | 明确支持的回滚类型；若不支持，UI/API 禁用或标记不支持                         | 需 FLOW-019 复核   |
| 清理          | 删除部署任务/模板/测试服务实例；销毁容器                                      | 规则已定义         |

### 3.4 告警 → 资源 → 日志/链路/变更（FLOW-021～022）

| 资源           | 要求                                                    | 当前可用性                          |
| -------------- | ------------------------------------------------------- | ----------------------------------- |
| 告警规则/事件  | 测试告警规则触发真实事件，去重/分组/恢复/确认/关闭/静默 | 单测/页面可用；真实数据源缺失       |
| 资源关联       | 事件可定位 Service/Instance/Host/Pod                    | 依赖 FLOW-007/010                   |
| 日志/链路/变更 | Loki/Tempo 查询与最近部署/审计关联                      | **缺失**（Loki/Tempo/ArgoCD unset） |
| 清理           | 删除测试告警规则/事件/静默                              | 规则已定义                          |

## 4. 后续 FLOW 任务执行约束

1. 每个 FLOW 任务必须使用本环境定义与唯一测试前缀，并在任务证据中记录清理结果。
2. 缺失外部数据源/K8s 的路径：不得用 Mock、截图或假数据通过验收；应执行可执行部分并登记显式 gap，待维护者提供环境或书面接受 RC1 限制。
3. 真实环境验收优先复用：`frontend/tests/smoke/business/acceptance/ops-acceptance-115.spec.ts`（现有 115 项验收脚本）、`scripts/verify-slice.mjs`、隔离 Docker 镜像与既有 CMDB 隔离验收脚本模式。
4. 验收覆盖租户/受限角色 403 且无副作用；不在生产环境执行写操作。

## 5. 立即执行的下一步

- FLOW-002：主机→BizScope 关联（使用隔离 Docker 主机与测试业务域）。
- FLOW-003～005：BizScope→Service→实例→部署目标生成。
- FLOW-015～020：Deploy 预览/状态机/幂等取消/部分失败/回滚/回写（本地可执行）。
- FLOW-007/009～014/021～022：待维护者提供 Prometheus/Loki/Tempo/ArgoCD/K8s 环境后再执行完整 E2E。

## 6. 2026-12-27 环境补充：115 测试机准备结果

维护者授权使用 115 测试机准备缺失的测试环境后，已在本地被忽略的 `.env.local` 配置并完成只读探测（凭据不落盘；探测结果见 `.harness/evidence/2026-12-27-ops-s3-flow-acceptance-env/env-probe-115.json`）：

| 资源             | 配置/状态                                                                                                                                                                       | 用途                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 115 Prometheus   | `ACCEPT_PROMETHEUS_URL=http://115.190.***.143:9090`，`/api/v1/query?query=up` 返回 2 条 `up=1`（node_exporter、prometheus，实例含 115 标识）                                    | FLOW-007/008/021/022 真实指标与告警数据源                                                   |
| 115 Loki         | `ACCEPT_LOKI_URL=http://115.190.***.143:30100`，`/ready` 200，labels 查询成功（当前 24h 内 0 个 label，日志库为空）                                                             | FLOW-022 日志查询真实数据源                                                                 |
| 115 Tempo        | `ACCEPT_TEMPO_URL=http://115.190.***.143:30101`，`/ready` 200，当前无 trace 数据                                                                                                | FLOW-022 链路查询真实数据源                                                                 |
| 115 Argo CD      | `ACCEPT_ARGOCD_URL=http://115.190.***.143:30934`（NodePort，v3.1.7），admin session 登录成功                                                                                    | FLOW-012/013 Argo CD 状态语义与异常场景                                                     |
| 115 k3s          | 获取 kubeconfig 并重写 server 为 `ACCEPT_K8S_API_SERVER=https://115.190.***.143:6443`，保存为被忽略的 `.tmp/kubeconfig-115.yaml`；`kubectl get nodes` 1/1 Ready（v1.37.2+k3s1） | FLOW-009～014、FLOW-011 可选集成与集群异常场景                                              |
| 115 SSH Exporter | 本机到 115 的 9100 端口不可达（外部访问受限）；115 本机 Prometheus 抓取 node_exporter 正常（`up=1`），`115:9090/metrics` 可作为可达的 HTTP 探测目标                             | FLOW-008 探活使用 `115:9090/metrics`（与 2026-12-07 真机验收一致）；9100 可达性限制显式登记 |
| 端口允许配置     | 仅对隔离验收后端注入 `PANTHEON_OBSERVABILITY_ALLOWED_PORTS=30100,30101`、`PANTHEON_ARGOCD_ALLOWED_PORTS=30934`，未修改产品默认端口白名单                                        | 使 NodePort 端点通过既有配置项参与验收                                                      |

约束：115 上的写操作仅限可清理的临时资源（临时 namespace、临时 Argo CD application、隔离库测试数据）；测试数据使用 `flow-*` 唯一前缀并在结束时通过 API/kubectl 清理；不修改 115 现有服务、namespace 默认配置或生产数据。
