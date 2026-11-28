# 真实环境残余验收（多租户、受限角色、SA 轮换、Ingress、Velero、race Redis）

- Status: in-progress（k8s lane 17/17、Velero 6/6 已过；V4 暴露租户强制缺口，V7/V8/race/ArgoCD 仍开放）
- Updated: 2026-11-27
- Baseline: 444ce8e（报告）/ a2d69d4a（规划）
- Candidate: `820f01b1`（backend sha256 `6f42371d…`）· Run `accept-t19-2232`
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

## Velero 阻塞根因（本轮只读定位，未修）

BSL `default` = Unavailable：`ListObjectsV2` 连 `seaweedfs-s3.pantheon-p0-seaweed-velero-s3-v1.svc:18333`（Endpoints `192.168.94.127:18333`）被拒；该 namespace **只有 Service 没有 Pod**，主机 18333 无监听。Velero Pod 本身 Running。修复存储后端（恢复 SeaweedFS 或改用已在跑的 minio 9000）需额外授权，本轮未动。

## 环境核实

| 项                  | 当前可用性                              | 本轮结论                                              |
| ------------------- | --------------------------------------- | ----------------------------------------------------- |
| 主机 k3s            | v1.36.3+k3s1，单节点 Ready 88d，4C/3.9G | 已用于全部 17 个用例                                  |
| traefik Ingress     | default class，LB 192.168.94.127        | provider 变更与默认类已验；采集入口缺口已由独立包关闭 |
| 隔离 MySQL          | 本地 3306，`ops_t19_20261127`           | versioned migrations 通过                             |
| 测试 Redis          | 专用 26321                              | 凭据轮换/会话用例通过                                 |
| 完整 `-race`        | 主机无 Go 工具链                        | 不能在主机声明 PASS，仍未执行                         |
| `tenant_mode=multi` | 未配置                                  | V4 未执行                                             |
| 低权限 SSH 用户     | 主机无 uid≥1000 用户                    | V7 未执行（建用户未授权）                             |
| SA 轮换/撤销        | 未提供                                  | V8 只覆盖凭据轮换，未覆盖撤销后合法请求               |
| Velero              | BSL Unavailable                         | schedule/restore 未执行                               |
| ArgoCD              | 4 pod Running，无 Ingress               | T12 真实 provider 需常驻端口转发，超出授权            |
| WebSocket 释放观察  | 仅客户端侧                              | 服务端 goroutine 释放未观测                           |

## Next Atomic Action

1. Ingress 快照缺口已由 `2026-11-27-ops-ingress-snapshot-collection` 关闭（completed）。
2. 剩余项按"环境具备一项验一项"：V4 需先由 `2026-11-25-ops-tenant-runtime-enforcement` 补齐业务模块写路径租户归属（当前 `tenant_id=0`），再重跑 `t19-v4-lane.py`；V7 需主机级建用户授权；V8 需 SA 撤销路径；完整 `-race` 需 Linux/CI 宿主；WS 服务端释放观测待补；T12 需常驻端口转发授权。

## Evidence

- [summary.md](../../evidence/2026-11-25-ops-residual-live-acceptance/summary.md)
- [commands.json](../../evidence/2026-11-25-ops-residual-live-acceptance/commands.json)
- [review.md](../../evidence/2026-11-25-ops-residual-live-acceptance/review.md)（实现者自审，独立评审待补）
- 逐用例：`.harness/evidence/2026-11-25-ops-residual-live-acceptance/accept-t19-2232/`

## Known Gaps

- Ingress 快照链路缺口已由 `2026-11-27-ops-ingress-snapshot-collection` 关闭（采集入口 + 权限键可见性）。
- Velero schedule/restore 已 PASS（minio BSL `ops-t19-minio-1128`）；`default` SeaweedFS BSL 仍 Unavailable，属存储归属问题，未修。
- V4 双租户已执行但 FAIL：`biz_business_scope` 行 `tenant_id=0`，租户隔离未实现，阻塞于 `2026-11-25-ops-tenant-runtime-enforcement`。
- V7 受限 SSH、V8 撤销路径未执行。
- 完整 `-race` 未执行；不宣称 race PASS。
- WebSocket 服务端资源释放未观测。
- T12 ArgoCD 真实 provider 未验。

## 2026-11-28 本轮执行（候选 297dc566）

上一条「复核」里关于主机访问的判断是**错的**，先纠正：`.local/acceptance-20261121/runtime-live/private-ssh-current.dpapi` 解出的 13 字节就是 SSH **password**（harness 用 paramiko 密码认证 + pinned `known_hosts`，不需要私钥）。实测 `ssh_connect=ok` / `hostkey_pinned=True` / `k3s kubectl` rc=0，主机 k3s v1.36.3+k3s1 可操作。**主机访问不是阻塞项**，不要再按它规划。

本轮实际执行了两条 lane：

- **Velero schedule/restore：PASS 6/6**。集群已有 Available 的 BSL `ops-t19-minio-1128`，不必先修 SeaweedFS。`v50–v55` 覆盖 server+BSL、fixture、Schedule CRD（`*/1 * * * *`）、schedule 驱动的 Backup（errors=0/warnings=0）、restore 到新命名空间并核对 marker、清理与残留核验。唯一 restore warning 是标准 `kube-root-ca.crt already exists`，已在证据中解释。证据：`accept-t19-velero-20261128-112017/`。
- **V4 双租户：FAIL（7 PASS / 1 FAIL），是产品缺口**。独立 schema `ops_t19_v4_20261128` + 第二实例 8082，`platform.tenant_mode` 热切 `compat→multi` 生效，两个租户与 owner 管理员均可登录；但 `POST /business/bizscope` 建出来的行是 `tenant_id=0`（`Service.Create` 不写 `TenantID`，该模块没有 `tenant.Scoper`），租户 B 被 403 `permission.denied` 挡下而不是看到本租户空视图。跨租户隔离**未证明**，阻塞于 `2026-11-25-ops-tenant-runtime-enforcement`。证据：`accept-t19-v4-20261128-112754/`。

仍开放：V7（需主机级建用户授权）、V8（SA 撤销路径）、完整 `-race`（本机只有 cygwin gcc，明确拒绝 native Windows cgo；`D:\msys64` MinGW 不存在）、T12 ArgoCD 真实 provider（需常驻端口转发）、WS 服务端释放观测。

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

## 2026-11-28 早先复核（结论已被上节替换）

本轮没有新增主机侧证据，剩余项状态未变。

- 主机访问未取得：`.local/acceptance-20261121/runtime-live/private-ssh-current.dpapi` 解出的是 13 字节口令，不是私钥本体；对应私钥文件未定位，`Add-Type` 被本地安全策略拦截，无法继续走 DPAPI 解密路径。没有猜测口令重试，也没有改用其他凭据。
- 本机 Docker daemon 不可用（`docker desktop-linux` 无响应），集群侧隔离验证没有执行条件。
- 因此 V4 多租户、V7 受限 SSH、V8 完整轮换撤销、Velero schedule/restore 仍未执行；Ingress 快照链路的代码修复归 `2026-11-27-ops-ingress-snapshot-collection`，真实集群复验同样卡在上面两条。
- 维持"不宣称 race PASS"的口径：本包的 race 缺口不由本轮变更承担。
