# 评审记录：2026-12-27-ops-s5-sec-permission-matrix

## 评审状态

- 评审方式：实现代理验收自查（无独立 Reviewer 子代理可用，独立评审 gap 已记录；L2 安全相关验收任务）。
- 评审对象：SEC-002 权限矩阵、权限合同严格检查日志、12 包 Go 权限测试日志、前端 `checkPermission` 单测日志、任务包与报告。
- 评审范围：业务域权限键/动作类别矩阵、路由/种子绑定、双权限下载、高危动作隔离、legacy warning 审视、凭据卫生与禁止边界。

## 核查结论

1. **真实执行**：`check:harness-permission-contract --strict` 0 finding / 22 warning / 0 scan warning；12 包 22 项 Go 权限测试 PASS；前端 `checkPermission` 6 用例 PASS；日志已归档证据目录且不含凭据。
2. **矩阵完整**：CMDB 44、Service 5、Deploy 29、K8s 65、Observability 20、FileDist 4、BizScope 12、CICD ArgoCD 4、Module Governance 4、Ops Workbench 1，共 188 个显式业务权限键；读/写/执行/审批/下载/管理六类动作均有权限映射与测试证据。
3. **边界与诚实性**：未修改任何权限码/角色/菜单/seed/Base/系统域；显式记录全角色跨域矩阵、22 条 warning、独立评审与 SEC-003～010 分工，不夸大测试覆盖。
4. **无新缺陷**：本轮未发现新的 P0/P1 产品缺陷；warning 属审视项而非门禁失败。

## Findings

| 编号 | 级别 | 说明                                                                                                                                                                                                | 处置                                                                       |
| ---- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| F1   | P2   | 未执行全角色逐页面/逐端点的浏览器/API 403 负向矩阵                                                                                                                                                  | open — 显式 gap，归 SEC-009 负向无副作用全矩阵                             |
| F2   | P2   | 22 条权限合同 warning：2 条 legacy Type F list 权限基线（`business:deploy:credential:list`、`system:tenant:plan:list`）；18 条 list-near-action 提示（含系统域 `system:user:list` 2 条与前端 3 条） | open — 需维护者/后续条目确认 list 键仅作读/导航门控；系统域项需 Base-first |
| F3   | P3   | 无独立只读评审子代理                                                                                                                                                                                | open — review gap 已记录                                                   |

无未解决 P0/P1；SEC-002 验收通过（`approved with documented P2 follow-up`）。

## Machine Readable

```json
{
  "taskId": "2026-12-27-ops-s5-sec-permission-matrix",
  "reviewer": "implementer verification checklist with independent review gap recorded",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "acceptance-verification-checklist",
  "reviewedAt": "2026-12-27",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-27-ops-s5-sec-permission-matrix/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-27-ops-s5-sec-permission-matrix.task.md",
    "evidence": ".harness/evidence/2026-12-27-ops-s5-sec-permission-matrix/commands.json",
    "reviewFile": ".harness/evidence/2026-12-27-ops-s5-sec-permission-matrix/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-27-ops-s5-sec-permission-matrix/plan.md",
      ".harness/tasks/2026-12-27-ops-s5-sec-permission-matrix/EXECUTION_QUEUE.md"
    ]
  },
  "findings": [
    {
      "id": "F1",
      "severity": "P2",
      "status": "open",
      "area": "security/negative-matrix",
      "issue": "Full restricted-role per-page/per-endpoint browser/API 403 matrix was not executed; module-level handler/smoke tests exist. Tracked under SEC-009.",
      "files": []
    },
    {
      "id": "F2",
      "severity": "P2",
      "status": "open",
      "area": "permissions/list-warnings",
      "issue": "22 permission-contract warnings: 2 legacy Type F list permission baselines and 18 list-near-action hints (including system:user:list and 3 frontend checks); existing permission semantics unchanged pending maintainer decision.",
      "files": [
        "backend/modules/business/deploy/deploy_seed.go",
        "backend/modules/business/k8s/permission_routes.go",
        "backend/modules/business/filedist/permission_routes.go",
        "backend/modules/business/service/permission_routes.go",
        "backend/modules/business/bizscope/permission_routes.go",
        "backend/modules/business/cicd/argocd/permission_routes.go",
        "frontend/src/modules/business/deploy/task/DeployTaskList.tsx",
        "frontend/src/modules/business/observability/MonitoringCenter.tsx",
        "frontend/src/modules/business/shared/dashboardWidgets.ts"
      ]
    },
    {
      "id": "F3",
      "severity": "P3",
      "status": "open",
      "area": "review/independent",
      "issue": "No independent read-only reviewer subagent available; implementer verification checklist recorded.",
      "files": []
    }
  ]
}
```
