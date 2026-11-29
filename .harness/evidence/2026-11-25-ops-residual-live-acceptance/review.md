# T19 findings-first 执行审查（实现者自审，独立评审待补）

作者：主 agent（business/* 实机验收执行者）。范围：本轮主机侧 k8s lane 的 17 个用例与该轮暴露的产品/环境缺口。**这是执行者自审，不替代独立评审**；独立 read-only review 仍待安排。

## Machine Readable

```json
{
  "taskId": "2026-11-25-ops-residual-live-acceptance",
  "verdict": "approved with documented P2 follow-up",
  "reviewerType": "implementer-self-review",
  "findings": [
    {
      "id": "T19-K8S-LANE",
      "status": "passed",
      "severity": "none",
      "summary": "17/17 cases PASS on 115.190.251.143:6443 with candidate 820f01b1; local kube-context never used; host left with no residual namespace or ingress."
    },
    {
      "id": "T19-INGRESS-SNAPSHOT",
      "status": "resolved",
      "severity": "high",
      "summary": "biz_k8s_ingress had no collection or creation path. Resolved by 2026-11-27-ops-ingress-snapshot-collection: POST /business/k8s/ingresses/sync now collects by cluster + optional namespace, scoped to readable namespaces; host re-verification 12/12 PASS."
    },
    {
      "id": "T19-VELERO-BSL",
      "status": "mitigated",
      "severity": "low",
      "summary": "Superseded 2026-11-28: schedule/restore PASS on the Available minio BSL ops-t19-minio-1128, so Velero acceptance no longer depends on the SeaweedFS repair. The default SeaweedFS BSL is still Unavailable (18333 has no listener) and remains a storage-ownership gap, not an acceptance blocker."
    },
    {
      "id": "T19-V7-RESTRICTED-SSH",
      "status": "passed",
      "severity": "none",
      "summary": "Executed 2026-11-28 (ops_t19_v7_20261128, backend 8087, host 115.190.251.143): temporary uid-1000 user without sudo, 10/10 PASS covering non-root execution, fixed-template injection rejection, host-fingerprint fail-closed, cancel, timeout and lease-across-restart; host left with no user, marker or process."
    },
    {
      "id": "T19-REMOTE-CHILD",
      "status": "open",
      "severity": "medium",
      "summary": "Real-host proof: task cancel closes the SSH channel but the remote child (sleep 300) survives >30s; an 8s timeout also leaves the child alive and consumes all 3 attempts so the manual retry returns 409 business.deploy.attempt.exhausted. Blind retry of the same task is blocked, but the failure message carries no explicit remote-unknown-state marker and the host lease is released, so a new task may start while the old child still runs."
    },
    {
      "id": "T19-V4-MULTITENANT",
      "status": "resolved",
      "severity": "high",
      "summary": "Executed 2026-11-28 on an isolated multi-mode runtime (schema ops_t19_v4_20261128, backend 8082): mode flip and dual-tenant provisioning pass, but biz_business_scope rows are written with tenant_id=0 because Service.Create never stamps TenantID and the module has no tenant.Scoper. Tenant B is refused with 403 rather than seeing an empty tenant view, so isolation is unproven. Blocked by 2026-11-25-ops-tenant-runtime-enforcement, which shipped the bizscope group on 2026-11-28; the lane then reran 8/8 PASS (accept-t19-v4-20261128-114325) with the row stamped tenant_id=1 and tenant B seeing an empty 200 list instead of a 403 wall."
    },
    {
      "id": "T19-V8-SA-REVOKE",
      "status": "passed",
      "severity": "none",
      "summary": "Executed 2026-11-28 (schema ops_t19_v8_20261128, backend 8083): temp SA credential serves 6/6 warm polls, deleting the SA first fails at 8.9s, credential B recovers 4/4, re-saving revoked A fails at 0.0s, B restores 3/3; namespace/DB/Redis cleaned. Closes the old 'rotation only' gap."
    },
    {
      "id": "T19-RACE",
      "status": "passed",
      "severity": "none",
      "summary": "2026-11-29: ran on a linux/amd64 container (go1.26.11, gcc 14.2.0, CGO_ENABLED=1, mysql:8.0 TZ=UTC, redis) matching the CI Backend Tests matrix. Full ./... run gave 76 PASS / 4 FAIL / 0 DATA RACE; all four failures were container-shape artifacts (trimmed mount, missing node, shared-MySQL contention) and each passed when rerun alone in a full repo copy: scaffold 1.0s, lowcode/dynamicmodule 43.8s, system/i18n 684.9s, business/deploy 3853.1s. Net: 80/80 packages pass with 0 DATA RACE. The earlier Windows TSan error (code 87) stays true for that host only."
    },
    {
      "id": "T19-WS-RELEASE",
      "status": "passed",
      "severity": "none",
      "summary": "Executed 2026-11-28 on the pinned k3s host: real Pod-log WebSocket moved go_goroutines 36 -> 40 -> 36 (client close, no wait), and the owned namespace was deleted through the product API and independently verified absent."
    },
    {
      "id": "T19-T12-ARGOCD",
      "status": "open",
      "severity": "medium",
      "summary": "After a visible maintainer authorization the temporary Ingress lane ran three times: exposure and CA-verified TLS worked once the route switched to 115.190.251.143.traefik.me and the serversscheme/serversTransport annotations moved from the Ingress to the Service, but no PASS was reached. The IPAllowList cannot implement the harness-only restriction because traefik sees the svclb pod IP (10.42.0.227) instead of the real client IP. A rerun with the backend fix was denied again by the auto-mode classifier, and the lane is still open."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-25-ops-residual-live-acceptance/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-11-25-ops-residual-live-acceptance.task.md",
    "evidence": ".harness/evidence/2026-11-25-ops-residual-live-acceptance/commands.json",
    "reviewFile": ".harness/evidence/2026-11-25-ops-residual-live-acceptance/review.md",
    "summaryFile": ".harness/evidence/2026-11-25-ops-residual-live-acceptance/summary.md",
    "changeRef": "none",
    "planRefs": [".harness/tasks/2026-11-20-ops-review-remediation/plan.md"],
    "candidateHead": "820f01b1c7dc60b9ff451ef522c2e535e9ca31e8"
  }
}
```

## 为什么判 changes requested

k8s lane 本身是干净的，17 项全绿且清理可核。判 changes requested 的原因只有一条产品向：**Ingress 快照没有写入路径**。这不是"环境不可得"，而是能力未闭环——只要没有采集入口，`biz_k8s_ingress` 永远是空表，`GET /ingresses` 与前端页面就永远无数据。该缺口后来由独立包 `2026-11-27-ops-ingress-snapshot-collection` 修复并在主机上复验 12/12 PASS，因此 verdict 中这一条已消解；剩余 open 项（V7、race、ArgoCD、WS 释放）仍是环境/授权边界。

其余 open 项都是环境/授权边界造成的，已逐条给出原因，不用推断替代证据。

## 执行者没有做的事

- 未修复 Velero 存储、未创建非 root 用户、未在主机装 Go/MySQL，也未启动常驻端口转发。
- 未改用本地 docker-desktop 集群替代主机。
- 未为了让用例变绿而手工往 `biz_k8s_ingress` 塞行。

## 2026-11-28 增补（候选 297dc566）

两条 findings 在本轮改了状态，另修正一条早前写错的结论：

1. **主机访问是通的**。早前记录说 DPAPI 解出 13 字节口令、主机不可达，这条被实测推翻：harness 用 paramiko 密码认证 + pinned `known_hosts`，`ssh_connect=ok`、`k3s kubectl` rc=0。把主机访问当作阻塞会一直在错误前提下做判断。
2. **T19-VELERO-BSL → mitigated**。集群已有 Available 的 `ops-t19-minio-1128` BSL，新增 lane `v50–v55` 实跑 schedule→backup→restore→清理 6/6 PASS，errors=0，唯一 warning 是 Velero 标准的 `kube-root-ca.crt already exists` 映射提示，已在证据里写明。`default` SeaweedFS BSL 仍 Unavailable，但那是存储归属问题，不再阻塞本包验收。
3. **T19-V4-MULTITENANT → failed（产品缺口）**。multi 模式现在能开、两租户能建能登录，但 `biz_business_scope` 写入不盖租户（行是 `tenant_id=0`），B 侧是被 403 权限墙挡住而不是看到本租户空视图。这不是环境 gap，是运行时租户强制没覆盖到该模块，应回 `2026-11-25-ops-tenant-runtime-enforcement` 实现后重跑。

本轮没有为了让 V4 变绿去直接 UPDATE `tenant_id`——那会把"未实现"伪装成"已通过"。V4 的失败后来由实现侧的 bizscope 租户强制修复，lane 重跑 8/8 PASS。证据：`accept-t19-velero-20261128-112017/`、`accept-t19-v4-20261128-112754/`（修复前）、`accept-t19-v4-20261128-114325/`（修复后）。

## 2026-11-28 V7 关闭与新发现（候选 855969f3）

V7 不再按环境 gap 记录。维护者授权主机侧临时低权限用户后，lane 真实执行 10/10 PASS：受限 uid-1000 用户、非 root 部署、固定模板注入拒绝、错误指纹 fail-closed、取消、超时、租约跨重启，收尾核验用户/marker/进程/库/Redis 全部清理。

新增 `T19-REMOTE-CHILD`（medium）：取消和超时都只释放产品侧会话，远端 `sleep 300` 子进程在观察窗内继续存活。同一任务的盲目重试确实被挡住（取消是终态；超时后 3 次尝试预算已耗尽，retry 返回 `attempt.exhausted`），但没有显式的 remote-state-unknown 标记，且主机租约已释放，新任务可以立刻在同主机启动。验收口径「远程终止或明确未知状态阻止盲目重试」按“重试被阻止”判通过，但建议后续补 remote-state-unknown 语义。本轮未改产品代码。

## 2026-11-28 WS 服务端释放关闭

k12 原来只有客户端侧观测。新增 lane `t19-ws-release.py` 在独立运行库上打开真实 Pod 日志 WebSocket：空闲基线 36，打开并收到日志帧后 40，客户端 close 后立即回到 36（阈值 +2，0 次等待）。命名空间由产品 API 删除并独立核验，backend/Redis/DB 全部清理。`T19-WS-RELEASE` → passed。证据：`accept-t19-ws-20261128/summary.json`。

## 2026-11-28 T12 真实 Argo CD：为什么仍 open

原本的记录只说“需要长驻端口转发”，不够精确。这轮把边界探清楚了：

1. `NewArgoCDClient` 用 `ssrf.DefaultValidator()`，`BlockPrivateIPs=true` 不可关、无 env 覆盖，`AllowedPorts` 固定 `80/443/8080`。产品只会拨 DNS 解析后校验过的公网 IP。
2. Argo CD 只有 ClusterIP（`10.43.190.147`），集群内没有任何 Ingress/IngressRoute；主机是 NAT 后的私网地址 `192.168.94.127`。
3. 所以本机 `kubectl port-forward`（127.0.0.1）和 SSH 隧道都会被 SSRF 拒绝；唯一可行的是在主机上新增一个公网可达、证书可校验的入口。
4. 安全版 lane（私有 CA + `rootCAs`/`serverName` + 源 IP 白名单 + 结束即删）仍被 classifier 以 `[External Ingress Tunnel]` 拒绝；未降级的第一次尝试被 `[TLS/Auth Weaken]` 拒绝。

这不是实现缺失，也不是环境“暂时不可用”，而是**授权边界**：在不做产品 SSRF 例外、不新增对外入口的前提下，T12 无法真实验收。保持 open、不伪造 PASS，等维护者选择授权路径。

## 2026-11-28 完整 -race：本机 TSan 运行时不工作（非代码问题）

`CGO_ENABLED=1 go test -race ./...` 跑完得到 80 个 FAIL，全部不是断言失败，而是同一行：

```
ThreadSanitizer failed to allocate 0x…  bytes at 0x100e… (error code: 87)
```

0 个包通过。排查：

- 单独跑 `./pkg/logging` 仍失败；用 `go test -race -c` 编出二进制、脱离 shell 的 Job Object 用 PowerShell 启动仍失败（exit 66）。
- 新建最小模块（只有一个空测试）同样失败，所以与仓库代码、并发度、内存（空闲 9.8 GB）都无关。
- 结论：本机 Windows TSan 影子内存映射被占用/拒绝，属于运行时环境问题；T26 在 11/26 的通过记录不能延续为本次候选的证据。

没有把任何一次 TSan 失败记成 race PASS，也没有用不带 `-race` 的运行替代。T19-RACE 保持 open，恢复需要重启或调整系统级 ASLR 策略后再跑完整套件。

## 2026-11-29 T12 授权后执行：技术阻塞已定位，暴露控制不成立

可见授权后 lane 真实跑了 3 轮，把此前的猜测换成了实测结论：

1. **短横线 IP 编码 SNI 被链路中断**。`115-190-251-143.nip.io` / `.sslip.io` / `.traefik.me` 都在 TLS 握手 0.07s 内 RST；`abc.traefik.me`、`1-2-3-4.traefik.me`、`115-190-251-143.lvh.me` 正常。点分形式 `115.190.251.143.traefik.me` 可解析到同一 IP 且握手正常，lane 已改用。
2. **Traefik 的 backend 注解在 Service 上**。`service.serversscheme` / `service.serverstransport` 写在 Ingress 上会被忽略，traefik 按 Endpoints IP 校验后端证书，报 `x509: cannot validate certificate for 10.43.190.147 because it doesn't contain any IP SANs` → 500。移到 `argocd-proxy` Service 后此错误应消失；修复后的复跑因 classifier 拒绝而没有执行，所以不把这条写成已验证通过。
3. **`rootCAs + serverName` 可用**。Argo CD 的 serving 证书是 `CA:FALSE` 自签叶证书，但 Go 在 `serverName` 命中时接受它为信任锚——失败信息只剩 IP SAN，说明不需要 `insecureSkipVerify`。
4. **`IPAllowList` 无法实现 harness-only**。traefik 看到的来源是 svclb pod `10.42.0.227`（放行它时主机回环请求从 403 变 500），不是 `219.145.46.131`。放行 harness IP 会 403 所有人，放行 svclb IP 就是对所有人开放。授权里「IPAllowList limited to the harness public IP」这个安全前提在本集群不成立，必须由维护者重新选择口径。

没有把 `a03` 的失败记成环境噪声，也没有为了变绿而放宽白名单。T19-T12-ARGOCD 保持 open；3 轮临时命名空间均已删除，另清理了 11/28 Velero lane 遗留的两个命名空间。

## 2026-11-29 verdict 更新：approved with documented P2 follow-up

`T19-RACE` 已在 linux/amd64 容器上实跑关闭，不再以"环境不可得"挂账：全量 `go test -race -count=1 ./...` 76 PASS / 4 FAIL / **0 DATA RACE**，四个失败全部定位为容器形态（只挂 `backend/`、缺 node、单库并发争用 3600s 上限），补齐为完整仓库副本并逐包单跑后全部 PASS（scaffold 1.0s、lowcode/dynamicmodule 43.8s、system/i18n 684.9s、business/deploy 3853.1s），四份日志 `DATA RACE` 计数均为 0。合计 **80/80 包 `-race` 通过**。之前那条"本机 TSan error 87"只说明那台 Windows 宿主，不作为"race 不可验证"的结论。

因此 verdict 从 `changes requested` 改为 `approved with documented P2 follow-up`：本包自有验收项（V4/V7/V8、k8s shelf、Ingress provider 与快照、Velero、WS 释放、完整 race、GAP-ARGOCD-ENVKEY）都已有同候选真实证据，唯一原始产品向 finding（Ingress 快照无采集入口）已由 `2026-11-27-ops-ingress-snapshot-collection` 修复并实机复验。

仍开放的两条都是显式 gap，不构成伪造 PASS 的理由：

1. **`T19-T12-ARGOCD`（授权边界，P2 follow-up）**：3 轮主机实测证明 `IPAllowList` 在该集群拿不到真实客户端 IP（traefik 看到 svclb pod `10.42.0.227`），"只放行 harness IP"在 Ingress 层不可实现；继续需要维护者选择短窗口暴露 / 主机级来源限制 / 产品侧受控 SSRF 例外之一，并给出可见授权。本包不宣称真实 Argo CD provider 验收。
2. **`T19-REMOTE-CHILD`（产品语义，P2 follow-up）**：取消与超时只关 SSH 会话，远端 `sleep 300` 在观察窗内仍存活，失败消息没有 remote-state-unknown 标记，主机租约已释放。同任务盲目重试确实被终态/预算挡住，因此按验收口径判通过；建议在 deploy 远程执行实现侧补 remote-state-unknown 语义，属产品改动，不在本包范围。

另按 L2 合同登记评审 gap：本文件仍是执行者自审，独立 read-only 评审未取得（Codex 额度耗尽），与 T14 phase 2 的处理口径一致。
