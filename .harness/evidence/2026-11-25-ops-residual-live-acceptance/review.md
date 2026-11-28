# T19 findings-first 执行审查（实现者自审，独立评审待补）

作者：主 agent（business/* 实机验收执行者）。范围：本轮主机侧 k8s lane 的 17 个用例与该轮暴露的产品/环境缺口。**这是执行者自审，不替代独立评审**；独立 read-only review 仍待安排。

## Machine Readable

```json
{
  "taskId": "2026-11-25-ops-residual-live-acceptance",
  "verdict": "changes requested",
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
      "status": "open",
      "severity": "high",
      "summary": "biz_k8s_ingress has no collection or creation path. Real traefik ingress exists in the cluster but product list returns 0 items and :id/sync requires a pre-existing row. Ingress capability is a half loop."
    },
    {
      "id": "T19-VELERO-BSL",
      "status": "mitigated",
      "severity": "low",
      "summary": "Superseded 2026-11-28: schedule/restore PASS on the Available minio BSL ops-t19-minio-1128, so Velero acceptance no longer depends on the SeaweedFS repair. The default SeaweedFS BSL is still Unavailable (18333 has no listener) and remains a storage-ownership gap, not an acceptance blocker."
    },
    {
      "id": "T19-V7-RESTRICTED-SSH",
      "status": "open",
      "severity": "medium",
      "summary": "Host has no uid>=1000 user; creating a restricted SSH user was outside the granted change scope."
    },
    {
      "id": "T19-V4-MULTITENANT",
      "status": "resolved",
      "severity": "high",
      "summary": "Executed 2026-11-28 on an isolated multi-mode runtime (schema ops_t19_v4_20261128, backend 8082): mode flip and dual-tenant provisioning pass, but biz_business_scope rows are written with tenant_id=0 because Service.Create never stamps TenantID and the module has no tenant.Scoper. Tenant B is refused with 403 rather than seeing an empty tenant view, so isolation is unproven. Blocked by 2026-11-25-ops-tenant-runtime-enforcement, which shipped the bizscope group on 2026-11-28; the lane then reran 8/8 PASS (accept-t19-v4-20261128-114325) with the row stamped tenant_id=1 and tenant B seeing an empty 200 list instead of a 403 wall."
    },
    {
      "id": "T19-RACE",
      "status": "open",
      "severity": "medium",
      "summary": "Target host has no Go toolchain, so the full -race suite cannot run there and no race PASS is claimed for this candidate."
    },
    {
      "id": "T19-WS-RELEASE",
      "status": "open",
      "severity": "medium",
      "summary": "k12 proves authenticated upgrade, log marker delivery and client close, but server-side goroutine/provider stream release still needs separate resource observation."
    },
    {
      "id": "T19-T12-ARGOCD",
      "status": "open",
      "severity": "medium",
      "summary": "ArgoCD runs in-cluster without an Ingress. Reaching it from the product requires a long-lived port-forward on the host, which exceeds the granted temporary-resource scope."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-25-ops-residual-live-acceptance/manifest.json",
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

k8s lane 本身是干净的，17 项全绿且清理可核。判 changes requested 的原因只有一条产品向：**Ingress 快照没有写入路径**。这不是"环境不可得"，而是能力未闭环——只要没有采集入口，`biz_k8s_ingress` 永远是空表，`GET /ingresses` 与前端页面就永远无数据。这条应当作为独立修复包进入任务树，而不是继续挂在环境 gap 下。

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
