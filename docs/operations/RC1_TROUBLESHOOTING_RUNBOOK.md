# Pantheon Ops RC1 统一运维排障手册

- 适用范围：Pantheon Ops（`business/*` 业务域 + 锁定 Foundation Release `pantheon-base-v0.26.10`）RC1 试点。
- 目标：把模块状态、任务/部署失败、远程连接、监控无数据、集群/ArgoCD 异常等排障路径集中成册；基础运行排障仍见 [RUNBOOK.md](./RUNBOOK.md) 与 [DATABASE_TUNING.md](./DATABASE_TUNING.md)。
- 凭据红线：排障时严禁在终端输出、日志、截图或证据文件打印密码、Token、私钥、DSN 明文；凭据统一来自被忽略的 `.env.local`/环境变量。

## 0. 通用前置诊断

| 检查           | 入口 / 命令                                                                                     | 预期                                        |
| -------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 进程健康       | `GET /healthz`、`GET /readyz`、`GET /api/v1/health`                                             | 200；生产 Redis 缺失应启动失败（fail-fast） |
| 运行指标       | `GET /metrics`（`PANTHEON_METRICS_BEARER_TOKEN` 鉴权）                                          | 进程/HTTP/任务/主机状态指标                 |
| 模块治理       | `GET /api/v1/business/module-governance/modules`、`GET .../diagnostics`、`GET .../integrations` | desired vs runtime state、依赖与集成开关    |
| 操作审计       | `GET /api/v1/system/logs/operation`（按时间/操作人/URL 过滤）                                   | 仅元数据，无敏感体                          |
| 数据库迁移状态 | `SELECT version,dirty FROM schema_migrations;`                                                  | 单行、`dirty=false`；最新版本与候选一致     |
| 版本一致性     | `VERSION`、`foundation-release.lock.json`、镜像 tag                                             | 三者一致；当前基线 `pantheon-base-v0.26.10` |

排障记录统一写入 `.harness/evidence/<task-id>/`，写清时间、候选 commit、请求 ID、错误 key、脱敏后的响应。

## 1. 模块状态与启停排障

1. `GET /business/module-governance/modules` 对比 `desiredState` 与 `runtimeState`。
2. 若 desired=`disabled` 但 runtime 仍 `enabled`：单实例需要重启进程后生效（当前模块治理是实例级配置，无 leader 选举/分布式配置租约；多副本一致性见 §7）。
3. 依赖校验失败：检查 `business.module_governance.dependency_missing` 对应硬/软依赖（例如 `business.k8s` 可选依赖 CMDB；`cmdb.bizscope.ownership` 依赖 BizScope）。
4. 集成关闭：`GET .../integrations` 确认集成 ID（如 `observability.cmdb.host_target`、`k8s.cmdb.remote_install`、`service.k8s.target`、`k8s.cmdb.vm_discovery`）开关；关闭时相关能力应返回稳定 `business.module_governance.integration_disabled`（fail-closed），核心模块能力仍可独立运行。
5. 日志关键字：`audit.policy.invalid_registration`、`module_governance.*`。已知历史缺陷（2026-12-27 修复）：停用 `business.observability` 后重启仍无条件 bootstrap 导致 panic；修复后按持久化 desired state 跳过 bootstrap。
6. 恢复动作：通过 API/UI 将 desired state 改回 `enabled` 并重启；若配置损坏，按 `biz_ops_module_state` 记录与迁移版本回退到最近有效配置后再重启。
7. 诊断接口：`GET /business/module-governance/diagnostics` 查看模块运行时健康；未知/禁用模块不可通过旧 URL 直达（后端路由守卫 + 前端守卫双保险）。

## 2. 任务失败排障（Deploy / FileDist / CMDB 定时任务 / Agent）

### 2.1 Deploy 任务

1. 入口：任务详情页 `/business/deploy/task/:id` 或 `GET /business/deploy/tasks/:id`（`hosts[].status`、`traceSteps`、`stepHistory`）；事件流 `GET /tasks/:id/events`、历史 `GET /tasks/:id/events/history`；日志 `GET /tasks/:id/logs`。
2. 常见错误 key 与处置：

| 错误 key                                                       | 含义                                                                                                                                                                  | 处置                                                                                                               |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `business.deploy.preview.conflict`                             | 预览后目标/主机/凭据/请求参数发生变化                                                                                                                                 | 重新预览并确认新 `intentVersion` 后启动                                                                            |
| `business.deploy.task.alreadyRunning`                          | 任务已在运行                                                                                                                                                          | 查看任务状态；重复点击应被拒绝                                                                                     |
| `common.idempotency_conflict` / `X-Idempotency-Replayed: true` | 同 `X-Idempotency-Key` 重复请求：成功响应已缓存时回放原响应（同租户/用户/方法/路径/query，不重复执行 handler）；首个请求仍在执行中或成功响应 >2MiB 时保留锁并返回 409 | 查看任务状态避免重复操作；失败请求的锁自动释放可重试；缓存响应保留 24h，期间 data-scope 变化不重新评估（受控限制） |
| `business.deploy.task.commandVersionRequired` / 409 stale      | 控制操作 `stateVersion` 过期                                                                                                                                          | 重新加载任务详情后再操作                                                                                           |
| `business.deploy.task.rollbackNotSupported` / `rollbackFailed` | 回滚仅支持单包且存在逆操作（uninstall）的快照                                                                                                                         | 不支持时不要手工构造反向命令；按前向修复/重新部署处理                                                              |
| `business.service.state_invalid`                               | 任务动作与实例状态机不兼容                                                                                                                                            | 检查实例 `desiredState/observedState`；2026-12-28 起 stopped 状态允许 uninstall/rollback                           |
| `business.service.state_stale`                                 | 实例状态并发变更（lifecycleVersion 过期）                                                                                                                             | 刷新实例后重试                                                                                                     |

3. 部分失败：任务状态 `failed` 但 `successCount` 与逐主机结果保留；查看失败主机 `errorMessage` 与日志，使用“重试”只重置失败/跳过主机（成功主机保持不变）。
4. 取消/暂停：`POST /tasks/:id/cancel|pause|resume` 需携带最新 `stateVersion`；手动执行器取消直接 `canceled`（主机 `skipped`），SSH 执行器先 `cancel_requested` 再收敛。
5. 回滚：成功/失败的单包任务可 `POST /tasks/:id/rollback` 生成派生 draft（`action=uninstall`、`rollbackTaskId/sourceTaskId`），预览后启动；成功后实例 `observedState=retired`。无卸载命令或不支持的步骤形状会被拒绝（不得伪造成功）。
6. 写回与健康分离：任务 success ≠ 服务健康；分别查看任务状态、实例 `observedState`、`healthState`、主机 `installedComponents`。实例版本回写 `currentVersion`，不覆盖 CMDB 主机权威字段（IP/标签等）。
7. 凭据/主机密钥：SSH 任务需有效部署凭据 + 主机密钥指纹（自动钉扎需显式授权）；错误见 `deploy.credential.*`、主机指纹校验失败。

### 2.2 CMDB 远程/定时任务/Agent

- Agent：`GET /business/cmdb/agents` 查看令牌状态与最近上报；禁用/轮换/删除后 Bearer 立即 401；上报时间与主机 `reachable`/版本字段核对。令牌只显示一次，不可回查明文。
- 定时任务：`GET /business/cmdb/schedules`、`/schedules/:id/runs`（最近 50 条）；租约/fencing 冲突时看 `busy`/租约日志；错过点火跳过而非补跑。
- 批量/脚本/巡检：确认主机数 ≤20、脚本类型执行权限、超时设置；注入防护由单引号转义保证；原始 stdout 仅存于临时响应/任务结果，不落历史摘要。

### 2.3 FileDist 任务

`GET /business/filedist/tasks`、分发目标状态与下载记录；租约恢复、目标范围与 DataScope 见 S5 SEC-006/S6 REL-009；对象存储后端未接入时只能使用本地存储驱动。

## 3. 远程连接排障（SSH / WebShell / FileDist / WinRM）

1. **SSH 采集/执行失败**：依次核对 CMDB 主机 IP/端口/OS、凭据引用有效性（`defaultCredentialRefId`）、主机密钥指纹（未钉扎/变更会拒绝）、网络可达与防火墙、SSH 账号权限；查看主机采集运行历史（`/hosts/:id/collection-runs`）。
2. **WebShell 失败**：检查 Origin 白名单、一次性桥接令牌是否过期/复用、主机 DataScope 与租户策略、会话是否已被撤销/主机退役；关闭与断连回收日志见任务事件。
3. **文件管理/录屏**：确认文件管理权限与路径规范化拒绝越界路径；录屏默认关闭，开启后租户级保留期 1–365 天且 AES-256-GCM 加密存储，回放需主机授权（未配置 HostResolver 时 fail-closed 403）。
4. **WinRM**：当前 RC1 范围明确搁置（CMDB-015，真机未验证），能力代码存在但不得对外宣称已验证；需要时在 RC1 后续版本单独验收。
5. 错误 key：`k8s.kubeconfig_invalid` 同类前缀错误遵循 `business.cmdb.*`、`shared.remoteaccess.*`；拒绝必须无副作用（不得落库或修改主机状态）。

## 4. 监控无数据 / 告警异常

1. **数据源**：`POST /business/observability/datasources/:id/test` 验证连通性（Prometheus `/api/v1/query`、Loki `/ready`、Tempo `/ready`）；确认 proxy/直连模式、超时与 SSRF 端口白名单（NodePort 需配置 `PANTHEON_OBSERVABILITY_ALLOWED_PORTS`，验收环境为 `30100,30101`）。
2. **查询**：`query-fields` → `labels` / `label-values?label=__name__` → `query` / `query-range` / `logs` / `traces`；空结果返回 200 空列表（不是错误），先核对时间窗口与时区、指标/标签是否存在、权限是否为只读/越权被拒。
3. **监控目标**：`GET /business/observability/targets?hostId=`；`POST /targets/:id/probe` 查看 `status`（active/unhealthy）与 `healthStatus`（up/down）；`GET /targets/http-sd` 核对 file_sd 输出与 `business_scope_id/host_id/target_id` 标签。探活失败会记录 `lastError`，不得把失败目标标记为健康。
4. **告警**：`GET /business/observability/alert-rules`、`alert-events`；事件状态 `firing → acknowledged/silenced → resolved`；评估器按 firing episode 去重（同一持续告警不会每轮重复建事件），规则需 `enabled` 且间隔/forDuration 合理。已确认限制：事件仅通过 labels（如 `service/host/namespace`）关联资源，尚无结构化资源外键、显式分组与独立 close 接口（resolve 为终态）。
5. **集成开关**：`observability.bizscope.filter`、`observability.cmdb.host_target` 关闭时人工目标可用、主机/业务域绑定 fail-closed。

## 5. K8s 集群不可达 / Argo CD 异常

1. **集群接入**：`POST /business/k8s/clusters` 校验 kubeconfig；非法/不可达会返回 `k8s.kubeconfig_invalid` 或 `k8s.cluster.create_failed`。集群详情查看 `credentialStatus/credentialVersion`、`status`、`lastSyncedAt`、节点/工作负载计数。
2. **同步失败**：`POST /clusters/:id/sync` 返回错误可定位；确认 API Server 地址/网络、凭据是否过期、集群 RBAC；namespace 绑定需与业务域/环境一致（未绑定 namespace 创建 k8s 实例返回 `business.service.target_not_found`）。
3. **资源与服务归属**：服务实例 `targetType=k8s` 必须引用稳定 `k8sClusterId + namespace + workloadKind + workloadName`（不引用 Pod 名）；Pod 重建/扩缩容不改变关联；集群业务域与 Service 所属业务域必须一致。
4. **Argo CD**：`POST /business/cicd/argocd/servers/:id/test` 验证连接；应用 `GET /applications/:id` 分别查看 `syncStatus`、`healthStatus`、`status`、`lastError`；`/diff`、`/resource-tree` 核对漂移。同步成功不等于服务健康，必须看 health/workload 就绪。
5. **已知限制**：非法 `sourcePath` 在创建阶段被拒绝（返回 envelope code 500 `business.deploy.task.*` 同风格通用错误，映射待细化）；OutOfSync/Pod 未就绪/缺 namespace/凭据过期/资源漂移的完整负向矩阵尚未逐项 live 覆盖（RC1 风险 F6），排障时以集群/Argo CD 原生状态为准并记录证据。

## 6. 迁移 / 升级 / 恢复

按阶段查阅既有权威入口，不在排障时手工改 `schema_migrations`：

- 升级/回滚：`docs/VERSION_MANAGEMENT_GUIDE.md`、`docs/runbooks/TENANT_MIGRATION_RUNBOOK.md`
- 迁移前置与 dirty 守卫：`docs/runbooks/MIGRATION_000031_PRODUCTION_DROP.md`、S6 迁移清单/预检证据
- 备份恢复演练：`docs/runbooks/PRODUCTION_BACKUP_RESTORE_DRILL_G2.md`
- 安装失败恢复：`docs/runbooks/INSTALL_FAILURE_RECOVERY_CHECKLIST.md`

## 7. 已知架构与容量限制（排障时避免误判）

- 模块治理/部分后台任务（deploy queue、ArgoCD reconciler、observability evaluator、k8s rbac/sync/backup）当前为**单实例**一致性语义，无 leader 选举/分布式租约；多副本可能出现重复处理，RC1 试点限定单实例后台任务，多副本为后续版本专项。
- 超时/取消：SSH 执行器通过远端命令上下文取消并释放主机租约；若进程崩溃，依靠租约过期与恢复器收敛，必要时查看 attempt/lease 状态。
- 外部依赖不可达：Prometheus/Loki/Tempo/ArgoCD/K8s 真实失败会在对应 API 返回明确错误 key；离线环境只允许登记 `EXTERNAL_PROVIDER_UNAVAILABLE` 受控 gap，复测时必须恢复真实连接。

## 8. 升级与回归验证

每次修复后至少运行相关聚焦检查（`go test` 定向 + 对应 smoke/verify-slice + 静态门禁），并在任务证据中记录命令、退出码、日志摘要与残留风险；治理门禁：

```bash
npm run check:task-packet
npm run check:harness-evidence
npm run check:harness-review
npm run check:security-patterns
npm run check:business-boundaries
npm run check:business-overlay
```
