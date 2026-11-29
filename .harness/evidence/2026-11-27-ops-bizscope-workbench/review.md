# 业务域与环境工作台评审记录

作者自查完成；无独立评审人。按维护者三触点契约，最终视觉/功能验收留在维护者，独立评审缺口在此显式记录。

## Machine Readable

```json
{
  "taskId": "2026-11-27-ops-bizscope-workbench",
  "reviewer": "self-review (authoring agent), independent review gap",
  "verdict": "approved with recorded gaps",
  "scope": "business/service catalog scope filters, bizscope workbench deep links, CMDB/environment/deploy scope deep links, i18n",
  "findings": [
    {
      "severity": "minor",
      "status": "deferred",
      "summary": "实例创建侧不校验 environment 是否属于业务域环境定义；本包只统一读取侧词表。",
      "anchor": "backend/modules/business/service/service.go createInstance"
    },
    {
      "severity": "minor",
      "status": "accepted",
      "summary": "深链携带不存在或数据域外的 businessScopeId 时，筛选器显示原始数字且列表为空，不自动清空。保留过滤语义，避免静默放宽。",
      "anchor": "frontend/src/modules/business/service/ServiceCatalog.tsx"
    },
    {
      "severity": "minor",
      "status": "accepted",
      "summary": "CMDB 主机页业务域筛选位于高级筛选面板，深链进入时面板收起，仅有筛选计数徽标提示。",
      "anchor": "frontend/src/modules/business/cmdb/host/CmdbHostList.tsx"
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-27-ops-bizscope-workbench/manifest.json",
    "evidence": ".harness/evidence/2026-11-27-ops-bizscope-workbench/commands.json",
    "reviewFile": ".harness/evidence/2026-11-27-ops-bizscope-workbench/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-27-ops-business-audit-replan/EXECUTION_QUEUE.md"
    ]
  }
}
```
