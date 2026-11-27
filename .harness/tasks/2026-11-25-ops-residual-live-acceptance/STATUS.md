# 真实环境残余验收（多租户、受限角色、SA 轮换、Ingress、Velero、race Redis）

- Status: in-progress（k8s lane 已在主机执行；环境类残余仍开放）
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
2. 剩余项按"环境具备一项验一项"：V4（需 multi + 两租户）、V7（需受限用户授权）、V8（需 SA 撤销路径）、Velero（需存储修复授权）、完整 `-race`（宿主 CI）、WS 服务端释放观测。

## Evidence

- [summary.md](../../evidence/2026-11-25-ops-residual-live-acceptance/summary.md)
- [commands.json](../../evidence/2026-11-25-ops-residual-live-acceptance/commands.json)
- [review.md](../../evidence/2026-11-25-ops-residual-live-acceptance/review.md)（实现者自审，独立评审待补）
- 逐用例：`.harness/evidence/2026-11-25-ops-residual-live-acceptance/accept-t19-2232/`

## Known Gaps

- Ingress 快照链路缺口已由 `2026-11-27-ops-ingress-snapshot-collection` 关闭（采集入口 + 权限键可见性）。
- Velero BSL Unavailable，未修；schedule/restore 未验。
- V4 多租户、V7 受限 SSH、V8 完整轮换撤销未执行。
- 完整 `-race` 未执行；不宣称 race PASS。
- WebSocket 服务端资源释放未观测。
- T12 ArgoCD 真实 provider 未验。
