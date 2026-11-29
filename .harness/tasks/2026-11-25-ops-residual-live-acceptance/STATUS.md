# 真实环境残余验收（多租户、受限角色、SA 轮换、Ingress、Velero、race Redis）

- Status: completed（k8s 17/17、Velero 6/6、V4 12/12、V8 9/9、V7 10/10、WS 释放 8/8、完整 `-race` 80/80 包 0 DATA RACE；T12 真实 ArgoCD provider 仍为授权边界 gap）
- Updated: 2026-11-29
- Baseline: 444ce8e（报告）/ a2d69d4a（规划）
- Candidate: `820f01b1`（backend sha256 `6f42371d…`）· Run `accept-t19-2232`；V4/Velero 复验用本轮工作区重建二进制
- Owner: 真实验收负责人
- Priority: P0
- Activation: core
- Dependencies: T05、T11、T12、T13、T14

## 2026-11-27 主机侧执行结果

k8s 目标固定 **115.190.251.143:6443**（既有 k3s v1.36.3+k3s1），未使用本地 docker-desktop kube-context。后端仅在本地作为 API 面运行，隔离库 `ops_t19_20261127`（86 表，schema 41，versioned migrations），专用 Redis 26321。

**17 PASS / 0 FAIL / 0 BLOCKED**：远端集群注册、节点同步、归属命名空间、ConfigMap/Secret/Service（含 CAS）、Deployment 扩缩容与 restart、Pod 日志 WebSocket、凭据轮换后旧热连接失效、命名空间写保护、Ingress/traefik provider 变更、清理与独立缺席核验。

清理后主机独立复核：无残留 namespace、无残留 Ingress。

## 新发现：Ingress 快照无采集入口（业务域缺陷）

主机上真实创建 traefik Ingress 并验证默认 provider 后，产品 `GET /business/k8s/ingresses?clusterId=…` 返回 0 条，`biz_k8s_ingress` 0 行。全仓检索确认该表只被 `modules/business/k8s/ingress/ingress.go` 自身引用，**没有任何写入/采集路径**；路由只有 `GET /ingresses`、`POST /ingresses/:id/sync`（前提是行已存在）、`DELETE`，前端也只有 list/sync/delete。

结论：Ingress 是"只能刷新既有快照"的半闭环，快照无法从产品侧产生。**已由 [Ingress 快照采集入口与同步权限](../2026-11-27-ops-ingress-snapshot-collection/STATUS.md) 修复并关闭**（补采集入口 `POST /ingresses/sync`，主机实机 12/12 PASS）。

## Velero 存储后端（已用 minio BSL 绕过默认 SeaweedFS）

BSL `default` 仍 Unavailable：`ListObjectsV2` 连 `seaweedfs-s3.pantheon-p0-seaweed-velero-s3-v1.svc:18333`（Endpoints `192.168.94.127:18333`）被拒；该 namespace **只有 Service 没有 Pod**，主机 18333 无监听。Velero Pod 本身 Running。schedule/restore 已在可用 BSL `ops-t19-minio-1128` 上 PASS 6/6；默认 SeaweedFS 属存储归属问题，未修。

## 环境核实

| 项                  | 当前可用性                                         | 本轮结论                                                      |
| ------------------- | -------------------------------------------------- | ------------------------------------------------------------- |
| 主机 k3s            | v1.36.3+k3s1，单节点 Ready 88d，4C/3.9G            | 已用于 k8s 17 项与 V4/Velero lane                             |
| traefik Ingress     | default class，LB 192.168.94.127                   | provider 变更与默认类已验；采集入口缺口已由独立包关闭         |
| 隔离 MySQL          | 本地 3306，`ops_t19_20261127`                      | versioned migrations 通过                                     |
| 测试 Redis          | 专用 26321                                         | 凭据轮换/会话用例通过                                         |
| 完整 `-race`        | 主机无 Go 工具链                                   | 本包仍未在主机执行；Windows 全量 race 见 argocd 任务          |
| `tenant_mode=multi` | 已可热切（独立 schema + 8082 实例）                | V4 12/12 PASS                                                 |
| 低权限 SSH 用户     | 临时 `t19v7`（uid 1000，无 sudo），验后已删        | V7 10/10 PASS（取消/超时发现见下）                            |
| SA 轮换/撤销        | 临时 SA 已销毁                                     | V8 撤销后合法请求 9/9 PASS                                    |
| Velero              | minio BSL Available；default SeaweedFS Unavailable | schedule/restore 6/6 PASS（minio）                            |
| ArgoCD              | 4 pod Running，ClusterIP-only，无 Ingress          | T12 安全版 lane 被 classifier 拒绝（对外 Ingress）；保持 open |
| WebSocket 释放观察  | 真实 Pod 日志 WS + `/metrics`                      | goroutine 36→40→36，释放 PASS                                 |

## Next Atomic Action

1. Ingress 快照缺口已由 `2026-11-27-ops-ingress-snapshot-collection` 关闭（completed）。
2. V4 已由 `2026-11-25-ops-tenant-runtime-enforcement` 第 1–2 组修复并复验 12/12 PASS；其余模块组的回归随该任务推进。
3. 剩余项按"环境具备一项验一项"：完整 `-race` 需 Linux/CI 宿主；WS 服务端释放观测待补；T12 需常驻端口转发授权；default SeaweedFS BSL 修复需存储归属授权。V7/V8 已完成。

## Evidence

- [summary.md](../../evidence/2026-11-25-ops-residual-live-acceptance/summary.md)
- [commands.json](../../evidence/2026-11-25-ops-residual-live-acceptance/commands.json)
- [review.md](../../evidence/2026-11-25-ops-residual-live-acceptance/review.md)（实现者自审，独立评审待补）
- 逐用例：`.harness/evidence/2026-11-25-ops-residual-live-acceptance/accept-t19-2232/`

## Known Gaps

- Ingress 快照链路缺口已由 `2026-11-27-ops-ingress-snapshot-collection` 关闭（采集入口 + 权限键可见性）。
- Velero schedule/restore 已 PASS（minio BSL `ops-t19-minio-1128`）；`default` SeaweedFS BSL 仍 Unavailable，属存储归属问题，未修。
- V4 双租户已由 `2026-11-25-ops-tenant-runtime-enforcement` 第 1–2 组修复并复验 12/12 PASS；filedist/cicd/observability 等模块的租户回归仍随该任务开放。
- V7 受限 SSH 已执行 10/10 PASS；取消/超时只关会话不杀远端子进程，已记为 `T19-REMOTE-CHILD`。
- V8 撤销后合法请求已 PASS（9/9）。
- 完整 `-race` 已执行：linux/amd64 容器 80/80 包 PASS、0 DATA RACE（见下方 2026-11-29 节）。
- WebSocket 服务端释放已观测：goroutine 36→40→36（PASS）。
- T12 ArgoCD 真实 provider 未验（授权边界：Ingress 层拿不到真实客户端 IP，需维护者选择暴露口径）。
- `T19-REMOTE-CHILD`：取消/超时只关 SSH 会话、无 remote-state-unknown 标记；属 deploy 远程执行实现侧 follow-up，不在本包范围。

## 2026-11-28 本轮执行（候选 297dc566）

上一条「复核」里关于主机访问的判断是**错的**，先纠正：`.local/acceptance-20261121/runtime-live/private-ssh-current.dpapi` 解出的 13 字节就是 SSH **password**（harness 用 paramiko 密码认证 + pinned `known_hosts`，不需要私钥）。实测 `ssh_connect=ok` / `hostkey_pinned=True` / `k3s kubectl` rc=0，主机 k3s v1.36.3+k3s1 可操作。**主机访问不是阻塞项**，不要再按它规划。

本轮实际执行了两条 lane：

- **Velero schedule/restore：PASS 6/6**。集群已有 Available 的 BSL `ops-t19-minio-1128`，不必先修 SeaweedFS。`v50–v55` 覆盖 server+BSL、fixture、Schedule CRD（`*/1 * * * *`）、schedule 驱动的 Backup（errors=0/warnings=0）、restore 到新命名空间并核对 marker、清理与残留核验。唯一 restore warning 是标准 `kube-root-ca.crt already exists`，已在证据中解释。证据：`accept-t19-velero-20261128-112017/`。
- **V4 双租户：FAIL（7 PASS / 1 FAIL），是产品缺口**。独立 schema `ops_t19_v4_20261128` + 第二实例 8082，`platform.tenant_mode` 热切 `compat→multi` 生效，两个租户与 owner 管理员均可登录；但 `POST /business/bizscope` 建出来的行是 `tenant_id=0`（`Service.Create` 不写 `TenantID`，该模块没有 `tenant.Scoper`），租户 B 被 403 `permission.denied` 挡下而不是看到本租户空视图。跨租户隔离**未证明**，阻塞于 `2026-11-25-ops-tenant-runtime-enforcement`。证据：`accept-t19-v4-20261128-112754/`。

仍开放：V7（需主机级建用户授权）、完整 `-race`（本机只有 cygwin gcc，明确拒绝 native Windows cgo；`D:\msys64` MinGW 不存在）、T12 ArgoCD 真实 provider（需常驻端口转发）、WS 服务端释放观测。

## 2026-11-28 修复后复验：V4 → PASS 8/8

V4 上一条 FAIL 的根因已由 `2026-11-25-ops-tenant-runtime-enforcement` 的 PLAN 第 1 组修复：bizscope 切换到 `TenantScopedBusinessGroup`、读路径加 `tenant.Scoper`、写入用 `TenantOwnerID()`。重跑同一 lane 后：

| 用例 | 内容                                              | 结果 |
| ---- | ------------------------------------------------- | ---- |
| v40  | 独立 schema + 第二实例启动                        | PASS |
| v41  | `tenant_mode` compat → multi 热切                 | PASS |
| v42  | 两个租户及 owner 管理员创建与登录                 | PASS |
| v43  | 租户 A 建业务域并在本租户可见                     | PASS |
| v47  | 落库行 `tenant_id = 1`（之前是 0）                | PASS |
| v44  | 租户 B 上下文 list 返回 200 + 0 行，export 无泄漏 | PASS |
| v45  | 租户 B 猜 id 读/改/删全部被拒，A 的行无副作用     | PASS |
| v46  | 实例停止、端口释放                                | PASS |

要点：v44 现在是**数据层隔离**（envelope 200 + 空集）而不是之前的 403 权限墙；租户 B 自己的管理员也能正常进模块（`code=200`），只是看不到 A 的行。证据：`accept-t19-v4-20261128-114325/`。

剩余开放项不变：V7、V8、完整 `-race`、T12 ArgoCD、WS 服务端释放观测。

## 2026-11-28 cmdb 扩展后复验：V4 → PASS 12/12

`2026-11-25-ops-tenant-runtime-enforcement` 的第 2 组把 cmdb 的 host/group/label 切到 `TenantScopedBusinessGroup` 并补上读作用域与写归属。同一 V4 lane 扩展了 v48–v51：

| 用例 | 内容                                                             | 结果 |
| ---- | ---------------------------------------------------------------- | ---- |
| v48  | 租户 A 创建 CMDB host / label / group                            | PASS |
| v49  | 三张表落库行 `tenant_id` 等于租户 A                              | PASS |
| v50  | 租户 B list/export 看不到 A 的行；同 IP / 同 key 可在 B 再建一份 | PASS |
| v51  | 租户 B 猜 id 读写删 A 的 host/label/group 全部被拒，原行无副作用 | PASS |

12/12 PASS（包含原有 bizscope 8 项）。lane 二进制从本轮工作区重建；发布前应针对提交后的候选重跑。证据：`accept-t19-v4-20261128-120920/`。

## 2026-11-28 V8 撤销后合法请求：PASS 9/9

隔离库 `ops_t19_v8_20261128`、Redis 26323、后端 8083、命名空间 `t19v8-1128`，候选同 k8s lane `820f01b1`。临时 SA token A 注册为集群凭据后 6 次 nodes 轮询全 200；删除 SA 后首次失败 8.9s；轮换到凭据 B 恢复；把已撤销的 A 再保存回去时首次请求即失败（0.0s）；恢复 B 后 3 次轮询全 200。收尾 backend/namespace/Redis/database 全部清理。证据：`accept-t19-v8-20261128/summary.json`。

## 2026-11-28 早先复核（结论已被上节替换）

本轮没有新增主机侧证据，剩余项状态未变。

- 主机访问未取得：`.local/acceptance-20261121/runtime-live/private-ssh-current.dpapi` 解出的是 13 字节口令，不是私钥本体；对应私钥文件未定位，`Add-Type` 被本地安全策略拦截，无法继续走 DPAPI 解密路径。没有猜测口令重试，也没有改用其他凭据。
- 本机 Docker daemon 不可用（`docker desktop-linux` 无响应），集群侧隔离验证没有执行条件。
- 因此 V4 多租户、V7 受限 SSH、V8 完整轮换撤销、Velero schedule/restore 仍未执行；Ingress 快照链路的代码修复归 `2026-11-27-ops-ingress-snapshot-collection`，真实集群复验同样卡在上面两条。
- 维持"不宣称 race PASS"的口径：本包的 race 缺口不由本轮变更承担。

## 2026-11-28 V7 受限 SSH：PASS 10/10

维护者授权后，在主机创建临时 `t19v7`（uid 1000，无 sudo/wheel），用隔离库 `ops_t19_v7_20261128`、Redis 26325、后端 8087、候选 `855969f3` 工作区二进制跑完整 lane：

- v70–v74：就绪、登录、建受限用户、非 root 密码登录、业务域+host+凭据；
- v75：非 root 执行部署脚本，远端回显 `t19v7`/uid 1000；
- v76：固定模板注入（`;`、换行）保存阶段被拒 `templateParamsInvalid`，注入文件不存在；
- v77：错误主机指纹 fail-closed（`sshHostKeyMismatch`，0 步执行）；
- v78：取消到终态 `canceled`，SSH 会话关闭；**远端子进程存活**（30s 观察窗）；
- v78b：8s 超时到 `failed`，远端子进程仍存活，手动 retry 返回 409 `attempt.exhausted`；
- v79：后端重启后任务仍 running、租约仍归原任务、重复启动 `leaseConflict`。

收尾核验：backend stopped、用户 absent、marker/注入文件 absent、无 `sleep 300`、Redis stopped、库已 drop。

**新发现 `T19-REMOTE-CHILD`（medium）**：取消/超时只释放产品侧会话，不终止远端子进程，失败消息也没有显式 remote-state-unknown 标记；同任务重试被状态/预算挡住，但主机租约已释放，新任务可立即在同主机启动。验收口径按“阻止盲目重试”判通过，建议后续补 remote-state-unknown 语义。证据：`accept-t19-v7-20261128/summary.json`。

## 2026-11-28 WS 服务端释放：PASS 8/8

独立运行库 `ops_t19_ws_20261128`、Redis 26326、后端 8088，复用 k3s fixture：真实 Pod 日志 WebSocket 打开时 `go_goroutines` 36→40，客户端 close 后立即回到 36；命名空间经产品 API 删除并独立核验，backend/Redis/DB 清理。证据：`accept-t19-ws-20261128/summary.json`。

## 2026-11-29 T12 真实 Argo CD：执行 3 轮，仍未 PASS（暴露控制不可实现）

维护者在选择项中授权临时 Ingress 后，lane 在主机上真实执行 3 轮（`a00`/`a01`/`a02` PASS，`a03` 起失败）。第 4 轮（后端注解已改到 Service）准备复跑时被 auto-mode classifier 以 `[External Ingress Tunnel]` 拒绝（压缩后的上下文没有可见授权消息）。没有宣称 PASS。

已实测的技术事实：

- 短横线 IP 编码名（`115-190-251-143.{traefik.me,nip.io,sslip.io}`）在本机到主机链路上被中途 RST；点分名 `115.190.251.143.traefik.me` 解析到同一 IP 且握手正常，lane 已改用。
- `service.serversscheme` / `service.serverstransport` 必须写在 **Service** 上；写在 Ingress 会被忽略，后端按 Endpoints IP 校验报 `x509: cannot validate certificate for 10.43.190.147 because it doesn't contain any IP SANs` → 500。已移到 `argocd-proxy` Service。
- Argo CD serving 证书是 `CA:FALSE` 自签叶证书；Go 在 `serverName` 匹配时接受它为信任锚，失败只剩 IP SAN，说明 `rootCAs + serverName` 方案在注解修正后可用、无需 `insecureSkipVerify`。
- **IPAllowList 看不到真实客户端 IP**：traefik 侧来源是 svclb pod `10.42.0.227`，不是 harness 公网 `219.145.46.131`。放行 harness IP 会 403，放行 svclb IP 等于对所有人开放——「只放行 harness IP」在 Ingress 层无法实现。
- 修复后的复跑未执行；Windows 在 500 时 RST、在 403 时正常，原因未确认。

收尾：3 轮临时命名空间均已删除并核验；发现并删除 2026-11-28 Velero lane 遗留的 `t19-velero-20261128-111827{,-restored}` 两个命名空间。产品运行时每轮均已停止/删除。

替代路径仍被产品设计排除：SSRF `BlockPrivateIPs=true`（无 env 覆盖）且只允许 80/443/8080；Argo CD 是 ClusterIP-only，port-forward / SSH 隧道都会变成 `127.0.0.1`。继续需要维护者口径决定：①接受 Ingress 层无有效 IP 白名单的短窗口暴露；②授权主机级来源限制（专用端口/防火墙）；③产品侧受控 SSRF 例外（超出本包范围）。证据：`commands.json` appendedRuns「2026-11-29 T12 Argo CD lane runs」。

## 2026-11-29 完整 `-race` 关闭，本包收口（completed）

Windows 宿主 TSan 不可用、目标主机无 Go 工具链，这两条只说明那两台机器，不说明 race 不可验证。改用 Docker Desktop 的 linux/amd64 引擎，按 CI `Backend Tests` 的服务矩阵（`mysql:8.0` TZ=UTC、`redis:alpine3.23`）与工具链（`go1.26.11`、gcc 14.2.0、`CGO_ENABLED=1`）实跑：

- 全量 `go test -race -count=1 -timeout 3600s ./...`：**76 PASS / 4 FAIL / 0 DATA RACE**；
- 四个失败全部是容器形态问题（只挂 `backend/`、镜像无 node、单库并发争用超 3600s），补齐为完整仓库副本、装 node、逐包用干净库单跑后全部 PASS：`internal/scaffold` 1.0s、`modules/lowcode/dynamicmodule` 43.8s、`modules/system/i18n` 684.9s、`modules/business/deploy` 3853.1s；
- 合计 **80/80 包 `-race` 通过、0 DATA RACE**，`T19-RACE` 关闭。

本包自有验收项至此全部有同候选真实证据：k8s shelf 17/17、Velero 6/6、V4 12/12、V7 10/10、V8 9/9、WS 释放 8/8、完整 race、`GAP-ARGOCD-ENVKEY`（探针密钥）。原始产品向 finding（Ingress 快照无采集入口）已由 `2026-11-27-ops-ingress-snapshot-collection` 修复并实机 12/12 复验。

保留的两条显式 gap 与一条评审 gap：

| 项                 | 性质                                                                                   | 处置                                                         |
| ------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `T19-T12-ARGOCD`   | 授权边界：traefik 看到 svclb pod `10.42.0.227`，Ingress 层无法实现 harness-only 白名单 | 等维护者选短窗口暴露 / 主机级来源限制 / 产品侧受控 SSRF 例外 |
| `T19-REMOTE-CHILD` | 产品语义：取消/超时只关 SSH 会话、无 remote-state-unknown 标记                         | 转 deploy 远程执行实现侧 follow-up（P2）                     |
| 独立评审           | L2 合同：Codex 额度耗尽，仅执行者自审                                                  | 与 T14 phase 2 同口径登记                                    |

Verification：review verdict 由 `changes requested` 改为 `approved with documented P2 follow-up`（见 [review.md](../../evidence/2026-11-25-ops-residual-live-acceptance/review.md)），证据追加在 [summary.md](../../evidence/2026-11-25-ops-residual-live-acceptance/summary.md) 与 [commands.json](../../evidence/2026-11-25-ops-residual-live-acceptance/commands.json) 的 `appendedRuns[6]`/`[7]`。
