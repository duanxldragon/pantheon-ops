# CMDB 工作流与资产关系评审记录

作者自查完成；无独立评审人。按维护者三触点契约，最终视觉/功能验收留在维护者，独立评审缺口在此显式记录。

## Machine Readable

```json
{
  "taskId": "2026-11-27-ops-cmdb-workflow",
  "reviewer": "self-review (authoring agent), independent review gap",
  "verdict": "approved with recorded gaps",
  "scope": "cmdb host label filter (backend + deep link), label schema to host entry, reuse of group membership relation reads, authorization matrix, tenant isolation",
  "findings": [
    {
      "severity": "minor",
      "status": "accepted",
      "summary": "标签管理入口只按 key 深链，不在跳转时预置 value；用户需在主机页查看该 key 全部主机。",
      "anchor": "frontend/src/modules/business/cmdb/label/CmdbLabelSchemaList.tsx"
    },
    {
      "severity": "minor",
      "status": "accepted",
      "summary": "labelValue 单独出现时被忽略，避免无 key 的全表 JSON 搜索；该语义已由后端用例钉住。",
      "anchor": "backend/modules/business/cmdb/host/host_service.go"
    },
    {
      "severity": "minor",
      "status": "accepted",
      "summary": "标签过滤以工具栏下方可关闭 Tag 呈现，未并入高级筛选面板，与业务域筛选的呈现位置不同。",
      "anchor": "frontend/src/modules/business/cmdb/host/CmdbHostList.tsx"
    },
    {
      "severity": "minor",
      "status": "deferred",
      "summary": "授权矩阵使用隔离库中的临时角色/用户验证，未清理该一次性隔离库数据。",
      "anchor": ".harness/evidence/2026-11-27-ops-cmdb-workflow/summary.md"
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-27-ops-cmdb-workflow/manifest.json",
    "evidence": ".harness/evidence/2026-11-27-ops-cmdb-workflow/commands.json",
    "reviewFile": ".harness/evidence/2026-11-27-ops-cmdb-workflow/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-27-ops-business-audit-replan/EXECUTION_QUEUE.md"
    ]
  }
}
```
