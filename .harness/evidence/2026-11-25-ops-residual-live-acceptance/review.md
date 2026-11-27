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
      "status": "open",
      "severity": "high",
      "summary": "Velero BSL default is Unavailable: seaweedfs-s3 endpoint 192.168.94.127:18333 has no listener and the namespace holds a Service only. Storage repair was not authorized, so schedule/restore stays unverified."
    },
    {
      "id": "T19-V7-RESTRICTED-SSH",
      "status": "open",
      "severity": "medium",
      "summary": "Host has no uid>=1000 user; creating a restricted SSH user was outside the granted change scope."
    },
    {
      "id": "T19-V4-MULTITENANT",
      "status": "open",
      "severity": "high",
      "summary": "tenant_mode=multi is not configured; two-tenant end-to-end was not executed."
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
