# 2026-12-19-ops-cmdb-02-frontend 独立只读评审

Reviewer: Independent read-only reviewer subagent (general agent, session ses_d71ff007bffeXEgpOK4zqixGXD)

## Review Rounds

- Round 1: changes requested (evidence provenance/claim timing; 8 P2 product findings).
- Round 2: verdict approved with documented P2 follow-up; frontend fixes verified (pagination preserves selection, preview error localization/catch, transition error + refresh, per-item batch delete modal, clear labels edit, shared importExport file reverted). Remaining minor P2 (dedicated batch delete failed label/reason mapping, permission-denied preview wording, duplicate toast) subsequently fixed and re-verified with type-check/eslint/unit/build.

## Findings

- P1（resolved）：列表连接/分组/标签/来源筛选与 Arco 表头排序均映射到后端查询参数；排序字段经 `resolveHostSort` 白名单映射；批量删除使用 `Promise.allSettled` 输出全部成功/部分失败/全部失败反馈。
- P1（resolved）：CSV 导入改为 preview → 预览弹窗（总数/新增/更新/错误行）→ 有错误禁止确认 → 确认后真实 import 并展示结果；错误字段映射可读文案；无预览时不写库。
- P1（resolved）：详情展示 lifecycleState/connectivityState/createdAt/updatedAt 并显示连接观测时间/可靠性状态；分配/维护/退役操作受 `business:cmdb:host:status` 权限控制、带确认弹窗并发送 `expectedStateVersion`；失败有错误提示。
- P1（resolved）：5 locale JSON 与 `i18n/resources/business/*.ts` 同步新 key；修正 en/fr/ja/ko `status.offline` 误译；`retired` 状态 tone 补 neutral。
- P2（documented）：UI 沿用既有组件与 token，仅新增 `.cmdb-page__preview*` 布局类；无新依赖/组件库/状态框架；D-08 无采集失败摘要模型未伪造展示。

## Verified

- `npm run type-check`、eslint 0、`npx vitest run tests/unit/business/cmdb` 3 files/9 tests、`npm run test:unit` 79 files/544 tests、`npm run build`（prebuild tokens/design-tokens strict/frontend-architecture/menu/i18n/ui-contract/contrast/search-toolbar/smoke-coverage/import-path-case）全部通过。
- `npm run test:smoke:business:cmdb` 13/13 通过，覆盖新增导入预览确认与生命周期分配/维护/退役；截图归档于 `.harness/evidence/2026-12-19-ops-cmdb-02-acceptance/ui/`。
- 未修改 `pantheon-base/frontend/**`、`frontend/src/core/**` 或其他业务模块产品代码。

## Residual Risks

- 未执行真机 115 UI 验收；使用本地真实后端 + smoke Vite。
- 详情采集失败摘要分区依赖后续独立采集模型（D-08）。

## Verdict

**Approved with documented P2 follow-up.** 前端交互、权限控制、i18n 与测试满足任务书 B/C/D/E/G 要求。

## Machine Readable

```json
{
  "taskId": "2026-12-19-ops-cmdb-02-frontend",
  "reviewer": "Independent read-only reviewer subagent (general agent, session ses_d71ff007bffeXEgpOK4zqixGXD)",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "independent-read-only-subagent",
  "reviewedAt": "2026-12-19",
  "findings": [
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "Host list filters/sorting call backend whitelist query params; batch delete reports per-item results"
    },
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "CSV import preview modal blocks confirm on row errors and shows real import result"
    },
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "Host detail shows lifecycle/connectivity/timestamps with permission-gated assign/maintenance/retire actions using expectedStateVersion"
    },
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "5 locale JSON and fallback resources synchronized; offline mistranslation fixed"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Pagination keeps cross-page selection; preview error translation/catch; transition errors reload stale version; batch delete per-item modal; edit clearing labels sends []"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Minor review follow-ups fixed: batch delete failed label/reason translation, permission-denied preview wording, removed duplicate toast"
    },
    {
      "severity": "P2",
      "status": "documented",
      "summary": "No collection-run failure summary UI until D-08 model exists; no new UI dependency"
    }
  ],
  "verified": {
    "typeCheck": "pass",
    "eslint": "0 findings",
    "cmdbUnitTests": "3 files / 9 tests",
    "fullUnitTests": "79 files / 544 tests",
    "build": "pass incl. prebuild gates",
    "playwrightCmdbSmoke": "13/13 passed",
    "newDependencies": 0,
    "baseModified": false
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-19-ops-cmdb-02-frontend/manifest.json",
    "evidence": ".harness/evidence/2026-12-19-ops-cmdb-02-frontend/commands.json",
    "reviewFile": ".harness/evidence/2026-12-19-ops-cmdb-02-frontend/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-19-ops-cmdb-phase1/plan.md",
      ".harness/tasks/2026-12-19-ops-cmdb-phase1/EXECUTION_QUEUE.md"
    ]
  }
}
```
