# 评审记录：2026-12-28-ops-s3-flow-live-acceptance

## 评审状态

- 评审方式：实现代理验收自查（无独立 Reviewer 子代理可用，独立评审 gap 已记录；L2 验收任务）。
- 评审对象：FLOW-005～022 验收矩阵、真实环境 live 结果、deploy smoke 日志、定向 Go 回归与缺陷修复 `ef16f3cf`。
- 评审范围：每项 FLOW 的真实执行证据、负向/边界、115/本地清理、凭据脱敏、修复最小性与回归测试、非伪造通过。

## 核查结论

1. **真实执行**：115 真实 Prometheus/Loki/Tempo/ArgoCD/k3s 与隔离 fresh-DB 后端、deploy api/pages/acceptance smoke、扩展 live checks、定向 Go 测试均有归档结果 JSON/日志；无 Mock 替代。
2. **缺陷修复**：F1（回滚派生 uninstall 任务自 stopped 状态启动 `business.service.state_invalid`）为真实缺陷，已最小修复 `validateStopTransition` 允许 stopped 源状态并补回归测试；重建后端复跑 rollback 全链路实例 `retired` 通过。
3. **诚实缺口**：FLOW-013/014/022 标为 PARTIAL 并列 gap（F4/F5/F6）；F2/F3/F7 产品语义/错误映射观察项记录为 open；未用假数据通过。
4. **清理与凭据**：每次 live run 结束 DROP 临时库、删除测试前缀实体（cleanupError null）；115 `kubectl get ns` 无 `flow-extra-*` 残留；凭据仅从 `.env.local` 读取未落盘。
5. **范围**：产品改动仅 `backend/modules/business/service/state.go` + 回归测试；未改 Base/system/迁移/权限/菜单/i18n；Base 安装漂移另在 base 仓分支处理。

## Findings

| 编号 | 级别 | 说明                                                                                     | 处置                                          |
| ---- | ---- | ---------------------------------------------------------------------------------------- | --------------------------------------------- |
| F1   | P1   | 回滚 uninstall 任务自 stopped 实例启动返回 `business.service.state_invalid`              | fixed — `ef16f3cf` + 回归测试 + live 复跑通过 |
| F2   | P3   | HTTP 幂等中间件同 key 返回 409 而非重放响应；服务层 replay 路径 HTTP 下不可达            | open — 后续决定是否返回原响应                 |
| F3   | P3   | 不支持回滚返回 envelope 500 通用 `rollbackFailed`，未映射具体 `rollbackNotSupported`/4xx | open — 后续错误映射                           |
| F4   | P2   | FLOW-014 K8s 可观测性上下文仅 Cluster 级入口，缺 workload/pod 上下文深链                 | open — 后续 FLOW/UX                           |
| F5   | P2   | FLOW-022 告警到最近部署变更/审计缺直达关联，状态呈现未完整验收                           | open — 后续 FLOW/UX                           |
| F6   | P2   | FLOW-013 异常场景矩阵未覆盖 OutOfSync/Pod 未就绪/Namespace 缺失/凭据过期/漂移            | open — 后续补测                               |
| F7   | P2   | FLOW-021 仅 label 关联资源，缺结构化外键/分组/close                                      | open — 后续设计                               |
| F8   | P3   | 无独立只读评审                                                                           | open — gap 已记录                             |

无未解决 P0/P1；FLOW-005～022 验收完成（13 PASS / 3 PARTIAL 带显式 gap）。

## Machine Readable

```json
{
  "taskId": "2026-12-28-ops-s3-flow-live-acceptance",
  "reviewer": "Claude Code implementer verification checklist with independent review gap recorded",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "acceptance-verification-checklist",
  "reviewedAt": "2026-12-28",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-28-ops-s3-flow-live-acceptance/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-28-ops-s3-flow-live-acceptance.task.md",
    "evidence": ".harness/evidence/2026-12-28-ops-s3-flow-live-acceptance/commands.json",
    "reviewFile": ".harness/evidence/2026-12-28-ops-s3-flow-live-acceptance/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-28-ops-s3-flow-live-acceptance/plan.md",
      ".harness/tasks/2026-12-28-ops-s3-flow-live-acceptance/EXECUTION_QUEUE.md"
    ]
  },
  "findings": [
    {
      "id": "F1",
      "severity": "P1",
      "status": "fixed",
      "area": "deploy/service rollback state transition",
      "issue": "Uninstall rollback task could not start from stopped instance (business.service.state_invalid).",
      "files": [
        "backend/modules/business/service/state.go",
        "backend/modules/business/service/service_test.go"
      ]
    },
    {
      "id": "F2",
      "severity": "P3",
      "status": "open",
      "area": "deploy/http-idempotency",
      "issue": "HTTP idempotency middleware returns 409 common.idempotency_conflict on same-key retry instead of replaying the original response; service-layer startRequestReused replay is unreachable via HTTP.",
      "files": ["backend/modules/business/opsinit/idempotency_middleware.go"]
    },
    {
      "id": "F3",
      "severity": "P3",
      "status": "open",
      "area": "deploy/rollback-error-mapping",
      "issue": "Unsupported rollback returns envelope code 500 generic business.deploy.task.rollbackFailed instead of rollbackNotSupported/4xx.",
      "files": []
    },
    {
      "id": "F4",
      "severity": "P2",
      "status": "open",
      "area": "FLOW-014 k8s observability context",
      "issue": "Only cluster-level monitoring entry exists; workload/pod context deep links to metrics/logs/traces are missing.",
      "files": []
    },
    {
      "id": "F5",
      "severity": "P2",
      "status": "open",
      "area": "FLOW-022 alert change/audit context",
      "issue": "Alert center lacks direct links to recent deploy changes/operation audit and independent unavailable/forbidden/module-closed states.",
      "files": []
    },
    {
      "id": "F6",
      "severity": "P2",
      "status": "open",
      "area": "FLOW-013 k8s failure matrix",
      "issue": "OutOfSync, pod not-ready, missing namespace, expired credential and resource drift scenarios not all driven live.",
      "files": []
    },
    {
      "id": "F7",
      "severity": "P2",
      "status": "open",
      "area": "FLOW-021 alert resource association",
      "issue": "Alert events localize resources via labels only; no structured resource FK, explicit grouping or close endpoint.",
      "files": []
    },
    {
      "id": "F8",
      "severity": "P3",
      "status": "open",
      "area": "review/independent",
      "issue": "No independent read-only reviewer subagent was available.",
      "files": []
    }
  ]
}
```
