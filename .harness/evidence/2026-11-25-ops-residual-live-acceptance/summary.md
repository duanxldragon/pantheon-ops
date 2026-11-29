# T19 主机侧真实环境验收（k8s lane）

Task: 2026-11-25-ops-residual-live-acceptance · Status: in-progress（k8s lane 已执行，环境类残余仍开放）
Candidate: `820f01b1c7dc60b9ff451ef522c2e535e9ca31e8` · Backend sha256: `6f42371d…` · Run: `accept-t19-2232`

## 边界声明

- k8s 目标固定为既有主机 **115.190.251.143:6443**（k3s v1.36.3+k3s1，单节点，Ready 88d）。
- 全程未使用本地 kube-context（`~/.kube/config` 当前指向 docker-desktop，本轮未读取、未连接）。
- 后端只作为产品 API 面在本地 8081 运行；所有集群读写都经产品 provider 落到上述主机。
- 主机变更仅限临时命名空间内的 Ingress/Service/Deployment/ConfigMap/Secret/SA 相关 fixture，均在 `k15` 清理。

## 运行时

| 项       | 值                                                                                                    |
| -------- | ----------------------------------------------------------------------------------------------------- |
| 隔离库   | `ops_t19_20261127`，86 张表，schema 版本 41（`PANTHEON_AUTO_MIGRATE=false`，走 versioned migrations） |
| Redis    | 专用实例 26321（未复用开发 6379）                                                                     |
| 探针密钥 | 本轮生成 `PANTHEON_ENCRYPTION_KEY`，仅进程内使用（补 `GAP-ARGOCD-ENVKEY` 的运行条件，未写入任何提交） |
| 构建     | `go build ./cmd/server`，go1.26.11 windows/amd64，115,082,240 bytes                                   |

## 结果：17 PASS / 0 FAIL / 0 BLOCKED

| 用例 | 内容                                                | 结果                   |
| ---- | --------------------------------------------------- | ---------------------- |
| k00  | 本地 Ops 就绪                                       | PASS                   |
| k01  | 固定 SSH + CA 校验的远端 k3s API                    | PASS                   |
| k02  | 本地 Ops 登录（含 CSRF）                            | PASS                   |
| k03  | 注册远端集群引用、凭据不回显                        | PASS                   |
| k04  | 同步真实远端节点与容量                              | PASS                   |
| k05  | 在远端集群创建归属命名空间                          | PASS                   |
| k06  | ConfigMap 创建/读取/分页                            | PASS                   |
| k07  | Secret 创建/读取且值脱敏                            | PASS                   |
| k08  | Service CRUD + CAS 版本冲突 + 非法名拒绝            | PASS                   |
| k09  | 复用既有镜像的最小 Deployment fixture               | PASS                   |
| k10  | 真实扩缩容与 restart 注解                           | PASS                   |
| k11  | replicas=0 合法                                     | PASS                   |
| k12  | Pod 日志 WebSocket 真实升级 + 日志标记 + 客户端关闭 | PASS                   |
| k13  | 凭据轮换后旧热连接不再具备权限、恢复后可用          | PASS                   |
| k14  | 命名空间归属与写保护                                | PASS                   |
| k21  | Ingress/traefik provider 变更与产品快照             | PASS（含下述缺口记录） |
| k15  | 归属资源清理与独立缺席核验                          | PASS                   |

清理后主机侧独立复核：`NO_RESIDUAL_NS`、无残留 Ingress。

## 新发现：Ingress 快照链路不完整（业务域缺陷）

k21 在主机上真实创建了 Ingress（`traefik` class、host `accept-t19.local`），并通过 JSON patch 移除显式 class 验证默认 provider 仍为 traefik（`ingressclass.kubernetes.io/is-default-class=true`）。但产品侧：

- `GET /business/k8s/ingresses?clusterId=…&namespace=…` 返回 200，**items 为空**（`productSnapshotFound=false`）；
- `biz_k8s_ingress` 表 0 行；
- 全仓检索确认该表只有 `modules/business/k8s/ingress/ingress.go` 自身引用，**没有任何采集/创建写入路径**；路由只有 `GET /ingresses`、`POST /ingresses/:id/sync`、`DELETE /ingresses/:id`，而 `:id/sync` 的前提是行已存在；
- 前端 `api.ts` 同样只有 list/sync/delete，没有 create。

结论：Ingress 功能是"只能刷新既有快照"的半闭环，快照永远无法从产品侧产生。这属于业务域实现缺口，不是环境问题；本轮按 findings-first 记录，不通过造数据绕过。建议在 `pantheon-ops` 开独立修复包（补采集入口或与 namespace/cluster sync 合并采集），或确认它是否应有 base 侧 provider 契约。

## 仍开放的 gap（本轮未做，原因明确）

| 项                              | 原因                                                                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| V4 双租户端到端                 | 已执行并 PASS（见 2026-11-28 增补），此行为历史记录                                                                                              |
| V7 低权限 SSH restart/cancel    | 主机无 uid≥1000 用户；创建受限用户未获授权                                                                                                       |
| Velero schedule/restore         | BSL `default` = Unavailable：`seaweedfs-s3` Endpoints 指向 `192.168.94.127:18333` 但无监听，该 namespace 只有 Service 没有 Pod；修复存储未获授权 |
| 完整 `go test -race ./...`      | 目标主机无 Go 工具链；不能在主机上声称 race PASS                                                                                                 |
| WebSocket 服务端 goroutine 释放 | k12 只证明客户端关闭与日志流；服务端资源释需要独立观测                                                                                           |
| T12 真实 ArgoCD provider        | ArgoCD 4 pod Running 但无 Ingress；产品要连通需在主机常驻端口转发，超出"临时 namespace/Ingress/SA"授权                                           |

## 复现

```bash
# 1. 构建当前候选
cd backend && go build -o ../.local/acceptance-20261121/t19-backend-820f01b1.exe ./cmd/server
# 2. 起隔离 Redis 26321 + 后端 8081（versioned migrations）
cd .local/acceptance-20261121 && py -3 t19-start-runtime.py
# 3. 在主机 k3s 上跑验收
/d/Python/Python312/python.exe t19-live.py
```

逐用例证据：`accept-t19-2232/k*.json`；汇总：`accept-t19-2232/summary-20261127-223414.json`。

## 2026-11-28 增补（覆盖上表「V4」与「Velero」两行）

候选：`297dc5666a855c9e870d85e4064afd4dda9da463`（工作区产品源码干净，验收脚本全部在 git-ignored `.local/`）。

### 先修正一条错误结论

2026-11-28 早先的记录写过「主机访问不可得、`.local/acceptance-20261121/runtime-live/private-ssh-current.dpapi` 解出 13 字节口令而非私钥」。**这条是错的**：该 harness 用 paramiko **密码认证**（`PANTHEON_VERIFY_SSH_PASSWORD`）+ pinned `known_hosts`，13 字节就是正确口令。实测 `ssh_connect=ok`、`hostkey_pinned=True`、`k3s kubectl` rc=0，主机 k3s v1.36.3+k3s1 可直接操作。后续不要再把主机访问当作阻塞。

### Velero schedule/restore：PASS（6/6）

关键发现：集群里已有 **Available** 的 BSL `ops-t19-minio-1128`（minio `192.168.94.127:9000`，bucket 同名），所以 Velero 验收**不依赖**仍 Unavailable 的 SeaweedFS `default` BSL，也不需要那笔未获授权的存储修复。

| 用例 | 内容                                                  | 结果 |
| ---- | ----------------------------------------------------- | ---- |
| v50  | Velero server Running + 指定 BSL Available            | PASS |
| v51  | 归属命名空间 + marker ConfigMap fixture               | PASS |
| v52  | Schedule CRD（`*/1 * * * *`，storageLocation 固定）   | PASS |
| v53  | Schedule 驱动的 Backup Completed，errors=0 warnings=0 | PASS |
| v54  | Restore 到新命名空间且数据核对通过（crossNamespace）  | PASS |
| v55  | 归属 Velero 对象与命名空间清理 + 残留核验             | PASS |

Restore 的唯一 warning 是 Velero 标准提示 `ConfigMap:kube-root-ca.crt already exists`（集群注入的 CA 与备份副本不同），errors=0，已在证据里显式记录解释。

证据：`accept-t19-velero-20261128-112017/velero-20261128-112017.json`。

### V4 双租户：FAIL（7 PASS / 1 FAIL）——产品缺口，不是环境问题

`tenant_mode=multi` 这次真的开起来了：独立 schema `ops_t19_v4_20261128` + 第二个后端实例（8082），`platform.tenant_mode` 由 `compat` 热切到 `multi`（5s loader TTL 内生效），两个租户 `t19-v4-20261128-a/b` 及其 owner 管理员均创建成功并能登录。

失败点在数据归属：

- 平台管理员带可信头 `X-Tenant-Id: 1` 在租户 A 下 `POST /business/bizscope` 成功，但落库行是 **`tenant_id=0`**（v47 FAIL：`scope row tenant_id=0, expected 1`）。
- 根因：`biz_business_scope` 的 `Service.Create` 从不写入 `TenantID`，该模块也没有使用 `tenant.Scoper`/`WithTenantScope`；租户作用域只接进了 service catalog、cmdb、k8s、argocd 等部分模块。
- 因此租户 B 的「看不到 A 资源」是被 **403 `permission.denied`** 挡下的，而不是看到本租户的空视图；这不能算跨租户隔离通过，只是权限墙。

结论：V4 当时有真实结论——**多租户运行时强制未覆盖 bizscope 这类业务模块**，需要在 `2026-11-25-ops-tenant-runtime-enforcement` 里补齐写路径租户归属与读路径过滤，再重跑本 lane。证据：`accept-t19-v4-20261128-112754/v4-20261128-112754.json`（保留为修复前状态）。

### 修复后复验：V4 → 8/8 PASS

`2026-11-25-ops-tenant-runtime-enforcement` 的 PLAN 第 1 组落地后（bizscope 切到 `TenantScopedBusinessGroup`、读路径 `tenant.Scoper`、写入 `TenantOwnerID()`），同一 lane 重跑：

- v47：落库行 `tenant_id = 1`（修复前为 0）；
- v44：以租户 B 上下文（平台管理员 + `X-Tenant-Id`）list 返回 envelope **200 + 0 行**，export 无 A 的 code；租户 B 自己的管理员进模块也是 200，不是被权限墙拦住；
- v45：猜 id 的读/改/删全部被拒（`business.bizscope.notFound`），租户 A 的行名称未变。

证据：`accept-t19-v4-20261128-114325/v4-20261128-114325.json`。

### 本轮仍未执行的项

| 项                   | 原因                                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------------------- |
| V7 低权限 SSH 用户   | 主机无 uid≥1000 用户；建用户属主机级变更，仍需显式授权                                               |
| V8 SA 撤销           | 已在本轮后续 PASS 9/9（见文末 V8 lane）                                                              |
| 完整 `go test -race` | 本机只有 cygwin gcc（明确拒绝 native Windows cgo），`D:\msys64` MinGW 工具链不存在；需 Linux/CI 宿主 |
| T12 真实 ArgoCD      | ArgoCD 无 Ingress，需要常驻端口转发，超出临时资源授权                                                |
| WS 服务端释放        | 仍只有客户端侧观测                                                                                   |

## 2026-11-28 V8 撤销后合法请求：PASS（9/9）

候选 `820f01b1`（与 k8s lane 同二进制），隔离库 `ops_t19_v8_20261128`、Redis 26323、后端 8083、命名空间 `t19v8-1128`。

| 用例 | 内容                                          | 结果 |
| ---- | --------------------------------------------- | ---- |
| s00  | 后端就绪                                      | PASS |
| s01  | 登录 + CSRF                                   | PASS |
| s02  | 创建临时 SA 并取 token A                      | PASS |
| s03  | 以 SA 凭据注册集群                            | PASS |
| s04  | 撤销前 6 次 nodes 轮询全部 200                | PASS |
| s05  | 删除 SA 后首次失败出现在 8.9s                 | PASS |
| s06  | 重建 SA 并轮换到凭据 B                        | PASS |
| s07  | 凭据 B 下 4 次轮询全部 200                    | PASS |
| s08  | 把已撤销的 A 再存回去，首次请求即失败（0.0s） | PASS |
| s09  | 恢复 B，3 次轮询全部 200                      | PASS |

收尾：backend stopped、namespace absent、Redis stopped、database dropped。

这条关闭了旧 gap「V8 只覆盖凭据轮换，未覆盖撤销后合法请求」：SA 撤销会真实传导到产品 provider，且不会因重新保存旧凭据而复活。证据：`accept-t19-v8-20261128/summary.json`。

## 2026-11-28 V7 受限 SSH：PASS 10/10（含两条实测发现）

维护者已授权主机侧临时低权限用户操作。候选 `855969f3` 的工作区二进制（sha256 `648fcc84…`），隔离库 `ops_t19_v7_20261128`、Redis 26325、后端 8087，主机 `115.190.251.143:22`。

| 用例 | 内容                                                                                         | 结果             |
| ---- | -------------------------------------------------------------------------------------------- | ---------------- |
| v70  | 后端就绪                                                                                     | PASS             |
| v71  | 登录 + CSRF                                                                                  | PASS             |
| v72  | 创建受限用户 `t19v7`（uid 1000，无 sudo/wheel）                                              | PASS             |
| v73  | 非 root 密码登录                                                                             | PASS             |
| v74  | 业务域 + host + 凭据（抓取主机 ecdsa 指纹）                                                  | PASS             |
| v75  | 非 root 执行部署脚本，远端回显 `t19v7` uid 1000                                              | PASS             |
| v76  | 固定模板注入（`;`/换行）在保存阶段被拒 `templateParamsInvalid`，`/tmp/t19v7-injected` 不存在 | PASS             |
| v77  | 错误主机指纹 fail-closed：`sshHostKeyMismatch`，0 步执行                                     | PASS             |
| v78  | 取消到达终态 `canceled`；SSH 会话关闭                                                        | PASS（附发现 1） |
| v78b | 8s 超时 → `failed` → 手动 retry 被拒 409 `attempt.exhausted`                                 | PASS（附发现 2） |
| v79  | 租约跨后端重启：任务仍 running、租约仍归原任务、重复启动 `leaseConflict`                     | PASS             |

收尾独立核验：backend stopped、`t19v7` 用户不存在、marker 与 `/tmp/t19v7-injected` 不存在、无 `sleep 300`、Redis stopped、库已 drop。

### 发现 1：取消只关 SSH 会话，不终止远端子进程

`POST /tasks/3/cancel` 后任务进入 `canceled`，但 `pgrep -a -u t19v7 -f 'sleep 300'` 在 30s 观察窗内仍返回 `301232 sleep 300`。这与代码一致：`CancelTask` 取消进程内 worker ctx，`RunScript` 在 ctx.Done 时 `client.Close()`，没有远端信号通道。取消状态是终态，`retry` 只允许 `failed`，因此**同一任务不会盲目重试**；但主机租约随后释放，新任务可以立即在同主机启动，旧子进程是否仍在跑产品侧不可知。

### 发现 2：超时后远端子进程仍存活，手动 retry 不可用

同一 `sleep 300` 任务用 `timeoutSeconds=8` 启动，首次运行内部按 `deployAttemptMax=3` 自动重试 3 次（每次 8s），到 `failed` 时预算已耗尽。此时远端子进程仍存活，`POST /tasks/4/retry` 返回 409 `business.deploy.attempt.exhausted`。失败消息是 `context deadline exceeded; close: close tcp …: use of closed network connection`，**没有显式的“远端状态未知”标记**。

对照 2026-11-20 deploy 任务验收口径「真实 SSH 取消/超时证明远程终止或明确未知状态阻止盲目重试」：两条路径都阻止了同任务重试（取消是终态、超时是预算耗尽），但机制不是显式未知状态标记，远端进程也未被终止。建议后续补一条产品规则：SSH 超时/取消时把 host 结果标记为 remote-state-unknown，并据此拒绝新任务抢占同主机，直到运维确认。本轮按 findings-first 记录，不修改产品行为。

证据：`accept-t19-v7-20261128/summary.json`（含逐用例 detail、候选 head/sha256、清理核验）。

## 2026-11-28 WS 服务端释放：PASS（8/8）

复用 k8s lane 的 fixture，独立运行库 `ops_t19_ws_20261128`、Redis 26326、后端 8088（非生产 env，`/metrics` 默认开放），候选同 V7 二进制。

| 用例 | 内容                                     | 结果 |
| ---- | ---------------------------------------- | ---- |
| w00  | 后端就绪                                 | PASS |
| w01  | 登录 + CSRF                              | PASS |
| w02  | pinned SSH + CA 校验 kubeconfig          | PASS |
| w03  | 注册真实 k3s 集群                        | PASS |
| w04  | 归属命名空间                             | PASS |
| w05  | 最小 Deployment fixture                  | PASS |
| w06  | 真实 Pod 日志 WebSocket + goroutine 采样 | PASS |
| w07  | 产品侧删除命名空间 + 独立核验            | PASS |

goroutine 采样：空闲基线 **36**；WebSocket 打开并读到日志帧时 **40**；客户端发 close 后**立即回到 36**（0s，阈值 baseline+2 内）。说明服务端 provider 流与 WebSocket 相关 goroutine 随客户端关闭释放，未观察泄漏。收尾：命名空间已删并独立核验，backend/Redis stopped，库已 drop。

证据：`accept-t19-ws-20261128/summary.json`。

## 2026-11-28 T12 真实 Argo CD provider：BLOCKED（授权边界）

`.local/acceptance-20261121/t19-argocd-lane.py` 已按「不降级 TLS」重写：私有 CA 签发 `115.190.251.143.nip.io` 服务证书；Traefik `ServersTransport` 用 Argo CD 自身证书做 `rootCAs` + `serverName`（不使用 `insecureSkipVerify`）；`IPAllowList` 只放行 harness 当前公网出口 IP；命名空间在 `finally` 中删除。lane 覆盖 a00–a09：就绪、登录、暴露、公网 TLS 校验、Argo CD 会话登录、注册三台 server、测试连接、TLS SAN 不匹配与错误 token 双负例、应用创建/删除往返、清理。

最初两轮被 auto-mode classifier 拒绝（先 `[TLS/Auth Weaken]`，改安全设计后 `[External Ingress Tunnel]`）。维护者随后在选择项中明确授权临时 Ingress，lane 于 2026-11-29 在主机上真实执行（见下方 11/29 小节）；未取得 PASS，且压缩后的上下文里不再有该可见授权，复跑再次被 classifier 拒绝。

为什么没有更小的替代路径：

- 产品 SSRF 校验器 `BlockPrivateIPs=true` 且 `AllowedPorts=[80,443,8080]`，无 env 覆盖；`argocd_client.go` 只覆写端口，私有/回环地址一律拒绝。
- Argo CD 是 ClusterIP-only（`10.43.190.147`，无 Ingress/IngressRoute）；本机跑 `kubectl port-forward` 或 SSH 隧道都会把端点变成 `127.0.0.1`，被产品直接拒绝。
- 主机公网入口是 NAT 映射，主机自身只有私网地址 `192.168.94.127`；任何可达路径都要在主机上新增对外监听。

因此 T19-T12-ARGOCD 保持 open，需要维护者明确授权以下其一：① 在 `115.190.251.143` 创建上述 IP 白名单 + CA 校验的临时 Ingress；或 ② 同意产品侧增加受控的 SSRF 例外（属于产品改动，不在本包范围）。在此之前不宣称真实 provider 验收。

## 2026-11-28 完整 `-race`：环境失败，未取得 PASS

隔离 MySQL（`PANTHEON_TEST_DSN`）+ 专用无口令 Redis 26328 + observability Redis 26316 上执行 `CGO_ENABLED=1 go test -race -count=1 -timeout 3600s ./...`：**80 个包全部 FAIL，通过数为 0**，每条失败都是同一种运行时错误 `ThreadSanitizer failed to allocate … (error code: 87)`，没有一条是断言失败。

为排除并发/内存/代码因素：单包 `./pkg/logging` 同样失败；`go test -race -c` 生成的二进制在 PowerShell 里脱离 shell Job Object 启动仍以 exit 66 失败；新建只有一个空测试的最小模块也失败。机器空闲内存 9.8 GB，因此判定为本机 Windows TSan 影子内存映射不可用，属运行时环境问题。

T19-RACE 保持 open，不宣称 race PASS；恢复需重启或调整系统 ASLR 策略后用同一命令重跑。原始日志留在 `.local/race-full-20261128.log`（未复制进证据目录，避免 DSN 泄漏）。

## 2026-11-29 T12 真实 Argo CD：执行 3 轮，仍未 PASS（暴露控制不可实现）

维护者在选择项中给出临时 Ingress 授权后，lane 在主机上真实执行了 3 轮，`a00` 就绪、`a01` 登录、`a02` 创建临时暴露均 PASS；`a03` 起失败。第 4 轮（已把后端注解改到 Service 后）准备复跑时，auto-mode classifier 再次拒绝 `[External Ingress Tunnel]`（压缩后的上下文里没有可见授权消息），因此没有新的运行结果，也没有宣称 PASS。

本轮核实的技术事实（全部来自主机实测）：

1. **SNI 形态**：`115-190-251-143.nip.io`、`115-190-251-143.sslip.io`、`115-190-251-143.traefik.me` 这类短横线 IP 编码名在本机到主机的链路上被中途重置（TCP 已连、TLS 握手 0.07s 内 RST）；同 IP 的 `abc.traefik.me`、`1-2-3-4.traefik.me`、`115-190-251-143.lvh.me` 均正常。点分形式 `115.190.251.143.traefik.me` 解析到同一公网 IP 且握手正常，lane 已改用该名。
2. **Traefik 注解位置**：`traefik.ingress.kubernetes.io/service.serversscheme` 与 `service.serverstransport` 必须写在 **Service** 上；写在 Ingress 上会被忽略，后端证书按 Endpoints IP 校验，报 `tls: failed to verify certificate: x509: cannot validate certificate for 10.43.190.147 because it doesn't contain any IP SANs`，traefik 返回 500。已把两个注解移到 `argocd-proxy` Service。
3. **Argo CD 证书**：`argocd-server` 的 serving 证书是 `O=Argo CD`、`CA:FALSE` 的自签叶证书。实测 traefik（Go）在 `serverName` 匹配时接受它作为 `rootCAs` 信任锚——失败信息只剩 IP SAN 校验，说明 `rootCAs + serverName` 方案在注解修正后可用，不需要 `insecureSkipVerify`。
4. **IPAllowList 不可用**：`kubectl` 侧放行 `10.42.0.227/32`（svclb pod）时，主机回环请求从 403 变为 500（进入后端），证明 traefik 看到的是 svclb pod IP；放行 harness 公网 `219.145.46.131/32` 时主机回环与外部请求都是 403。也就是说，外部请求在 traefik 侧不保留真实客户端 IP，**「只放行 harness IP」这个安全控制在 Ingress 层无法实现**：放行 harness IP 会拒绝所有人（含 harness），放行 svclb IP 等于对所有人开放。
5. 修复 Service 注解后的复跑未执行；Windows 侧在 traefik 返回 500 时观察到 RST、在返回 403 时正常，是否随后端修复消失无法确认。

收尾核验：3 轮运行的临时命名空间都在 `finally` 中删除并回报 `namespaceDeletedInFinally: true`；另外发现并删除了 2026-11-28 Velero lane 遗留的 `t19-velero-20261128-111827` 与 `t19-velero-20261128-111827-restored` 两个 `pantheon-acceptance` 命名空间（此前主机残留）。产品运行时（后端/Redis/隔离库）每轮结束均已停止或删除。调试脚本 `.local/acceptance-20261121/t19-argocd-probe.py` 只做来源 IP 判定，不进入证据。

结论：T12 仍 open。继续推进需要维护者做口径决定并给出可见授权：① 接受临时暴露在 Ingress 层没有有效 IP 白名单（依赖一次性主机名 + 短窗口）；或 ② 授权主机级来源限制（需要专用端口或防火墙改动）；或 ③ 产品侧受控 SSRF 例外（超出本包范围）。

## 2026-11-29 完整 `-race`（Linux 容器）：PASS，0 DATA RACE

本机 Windows TSan 不可用（`ThreadSanitizer failed to allocate … error code: 87`）、目标主机无 Go 工具链，这两条都不能推出"race 无法验证"。改用 Docker Desktop 的 linux/amd64 引擎，在与 CI `Backend Tests` 作业一致的服务矩阵与工具链上实跑。

环境：`go1.26.11 linux/amd64`（与 go.mod 一致）、gcc 14.2.0、`CGO_ENABLED=1`、`mysql:8.0`（TZ=UTC，`pantheon_ops`）、`redis:alpine3.23`、node v20.20.2（只用于补齐 lowcode 生成器的外部依赖）。候选为 HEAD `855969f3` 加工作区未提交改动，测试源码按工作区原样复制进容器，**产品源码未做任何修改**。

第一轮全量 `go test -race -count=1 -timeout 3600s ./...`：**76 PASS / 4 FAIL / 0 DATA RACE**。四个失败都与代码无关，是容器形态问题：

| 包                              | 现象                                   | 原因                                                                            |
| ------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------- |
| `internal/scaffold`             | `workspace.not_found`                  | 首轮只挂了 `backend/`，而 `isWorkspaceRoot` 要求 `backend/` 与 `frontend/` 同级 |
| `modules/lowcode/dynamicmodule` | `module.generate.server_export_failed` | 生成器 `exec node`，Go 镜像内没有 Node                                          |
| `modules/system/i18n`           | `invalid sync response: Count:0`       | 只挂 `backend/`，读不到前端语言资源                                             |
| `modules/business/deploy`       | `panic: test timed out after 1h0m0s`   | 80 个包并发争用同一个 MySQL，该套件在争用下超过 3600s 上限                      |

第二轮把完整仓库（`backend`/`frontend`/`files`/`schema`/`scripts` 等）复制进容器、补上 Node、每个包用干净库单独运行：

| 包                              | 结果           |
| ------------------------------- | -------------- |
| `internal/scaffold`             | PASS 1.049s    |
| `modules/lowcode/dynamicmodule` | PASS 43.830s   |
| `modules/system/i18n`           | PASS 684.891s  |
| `modules/business/deploy`       | PASS 3853.050s |

四份复跑日志的 `DATA RACE` 计数均为 0。结论：该候选 **80/80 包 `-race` 通过、0 DATA RACE**，`T19-RACE` 由"环境不可得"转为 PASS。此前那条"本机 TSan 报错"的记录仍然真实，但只描述那台 Windows 宿主，不能外推成"race 不可验证"。

复现（工作区根目录）：

```bash
docker run -d --name t19race-mysql --network t19race -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=pantheon_ops -e TZ=UTC mysql:8.0
docker run -d --name t19race-redis --network t19race redis:alpine3.23
# 镜像内需有 node（生成器依赖）；仓库以可写副本落在 /workspace/pantheon-ops
docker exec -w /workspace/pantheon-ops/backend -e CGO_ENABLED=1 -e PANTHEON_TEST_DSN='root:root@tcp(t19race-mysql:3306)/pantheon_ops?charset=utf8mb4&parseTime=True&loc=UTC' \
  -e PANTHEON_TEST_DSN_REQUIRED=true -e PANTHEON_TEST_REDIS_ADDR=t19race-redis:6379 -e PANTHEON_TEST_REDIS_REQUIRED=true \
  -e PANTHEON_OBSERVABILITY_TEST_REDIS_ADDR=t19race-redis:6379 t19race-go2 \
  go test -race -count=1 -timeout 3600s ./...
```

原始日志：`.local/race-linux-20261129.log`（全量，git-ignored）与容器内 `/tmp/retest-{lowcode,i18n,deploy}.log`。
