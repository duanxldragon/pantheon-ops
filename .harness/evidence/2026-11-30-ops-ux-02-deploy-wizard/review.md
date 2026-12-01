# UX-02 Review (findings-first)

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-ux-02-deploy-wizard",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "UX02-STALE-TARGET",
      "status": "fixed",
      "severity": "P1",
      "summary": "切换目标来源或业务域后，上一份目标解析结果仍留在状态下，预览页会显示过期主机且可能以错误目标进入下一步。现在切换上下文即清空解析结果，主机模式未解析出目标时阻止前进并提示。"
    },
    {
      "id": "UX02-SECRET-ECHO",
      "status": "fixed",
      "severity": "P1",
      "summary": "确认页原来直接把表单值铺开，可能回显密钥明文；现按 secretFieldMap 掩码，编辑态仅显示“已保留”，未填写显示“—”。"
    },
    {
      "id": "UX02-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "未取得独立 L2 评审，记录为显式评审缺口。"
    },
    {
      "id": "UX02-KEYBOARD",
      "status": "open",
      "severity": "P3",
      "summary": "未单独脚本化键盘逐步骤操作与焦点顺序；步骤按钮为常规 Arco 按钮。"
    },
    {
      "id": "UX02-LINT-BASELINE",
      "status": "open",
      "severity": "P3",
      "summary": "npm run lint 红灯源自既有未提交的 UX-04 导出与无关模块，本任务未引入新 lint 问题。"
    }
  ],
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-ux-02-deploy-wizard.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-ux-02-deploy-wizard/manifest.json",
    "evidence": ".harness/evidence/2026-11-30-ops-ux-02-deploy-wizard/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-ux-02-deploy-wizard/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  }
}
```

Review of candidate `26b5f098` + uncommitted working tree. Author self-review;
**no independent reviewer** was available, recorded as an explicit L2 review gap.

## Findings

1. **P1 (fixed) — stale target resolution survived context switches.**
   Changing 目标来源 or 业务域 left the previous resolution in state, so the
   review step could show hosts that no longer matched the chosen scope and the
   wizard could advance with an invalid intent. The setters now clear
   `targetResolution`, and host mode blocks 下一步 until a resolution exists.
2. **P1 (fixed) — the confirmation surface could echo secrets.**
   The review summary is built from raw form values. Secret-typed template
   parameters are now masked (`••••••`), edits with an untouched secret show
   “已保留”, and unset ones show “—”; non-secret values remain visible.
3. **P2 — no independent L2 review.** Recorded as an explicit review gap.
4. **P3 — keyboard traversal.** Step buttons are ordinary Arco buttons and the
   existing smoke uses pointer interaction; no dedicated keyboard-only script
   or focus-order assertion was added.
5. **P3 — lint baseline.** `npm run lint` is red on pre-existing uncommitted
   UX-04 exports (`buildTaskSecretFieldMap`/`buildTaskSecretSubmission`) plus
   unrelated ServiceCatalog/AlertCenter findings; this task adds none.

## Verification supporting the verdict

- Wizard smoke passes (25.9s): step gating, back/forward value retention,
  context-switch clearing, resolution, review summary, and the service-instance
  deep link with 1440 review, 390 review, dark deep-link and back-step shots.
- Edited existing edit-flow smoke passes (11.3s) walking 下一步 → 备注 → 解析 →
  下一步 → 保存修改.
- Preview/ticket acceptance is covered by 16 backend tests (47.624s): forgery,
  expiry, budget, replay idempotency, actor/request/persisted drift,
  credential-version invalidation, secret non-disclosure.
- `tsc -b`, `vitest run` (55 files / 438 tests) and `npm run build` green.

## Merge/quality assessment

- Scope: `business/*` deploy frontend plus locales and one smoke spec; Base
  shared source, published migrations and the foundation lock untouched.
- No new dependency; no backend contract change.
- diff 小且可回退：向导 UI、分步校验、上下文清理、预览汇总、locale key、smoke。
- Verdict: **approved with documented P2 follow-up**; maintainer
  visual/functional acceptance remains open per `humanGates`.
