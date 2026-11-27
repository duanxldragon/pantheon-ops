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
| V4 双租户端到端                 | `tenant_mode=multi` 未配置，需两个租户与独立 DB，本轮不在授权范围                                                                                |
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
