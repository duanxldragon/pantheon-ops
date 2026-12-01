# Review — 2026-11-30-ops-cmdb-asset-lifecycle

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-cmdb-asset-lifecycle",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "CMDB-01",
      "status": "fixed",
      "severity": "P1",
      "summary": "资产来源、最近观测和可靠性在列表与详情可读。新增 source_type（manual/import）迁移 000048，旧行默认 manual；可靠性由 connectivity_state 与 connectivity_observed_at 在 10 分钟阈值内派生，失联优先。"
    },
    {
      "id": "CMDB-02",
      "status": "fixed",
      "severity": "P2",
      "summary": "CSV 导入创建的行记录 source_type=import，重复导入不覆盖已有行的来源；详情继续展示服务实例与最近部署邻接，没有新增全屏拓扑或关系推断。"
    },
    {
      "id": "CMDB-MIGRATION-IDEMPOTENT",
      "status": "fixed",
      "severity": "P2",
      "summary": "000048 的 up/down 用 information_schema 守卫，既能在空库执行，也能在 AutoMigrate 已建列的测试路径重放。"
    },
    {
      "id": "CMDB-VISUAL",
      "status": "open",
      "severity": "P2",
      "summary": "本轮未采集桌面/窄屏渲染截图；留待统一真机验收。"
    },
    {
      "id": "CMDB-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "未取得独立 L2 评审。"
    }
  ],
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-cmdb-asset-lifecycle.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-cmdb-asset-lifecycle/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-11-30-ops-cmdb-asset-lifecycle.task.md",
    "evidence": ".harness/evidence/2026-11-30-ops-cmdb-asset-lifecycle/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-cmdb-asset-lifecycle/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  }
}
```

## Findings

1. **P1 fixed - provenance and freshness are readable.** `biz_cmdb_host.source_type` (`manual` | `import`) is added by guarded migration 000048 with a `manual` default, so legacy rows stay explainable. List and detail show the source plus the last connectivity observation.
2. **P1 fixed - one reliability semantic.** `hostReliability` derives online / stale / unreachable / never-observed from `connectivity_state` + `connectivity_observed_at` (10-minute freshness window). `unreachable` wins over age; lifecycle state stays separate so a retired host is not reported as a connectivity lie.
3. **P2 fixed - import provenance.** CSV-created rows are stamped `import`; re-import updates fields but not provenance, so a hand-maintained row is not silently reclassified.
4. **P2 fixed - repeatable migration.** Both directions check `information_schema`, so the migration works on a fresh schema and when AutoMigrate already materialised the column; verified up adds default `manual` and down removes it.
5. **Adjacency kept.** Detail still joins service instances and the five most recent deploy tasks; no topology or inferred relations were added.

## Open items

- No desktop/narrow rendering capture in this candidate; maintainer visual acceptance happens in the unified final verification.
- Independent L2 review not obtained.
