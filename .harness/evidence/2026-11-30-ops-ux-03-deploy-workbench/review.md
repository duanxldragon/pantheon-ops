# UX-03 Review (findings-first)

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-ux-03-deploy-workbench",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "UX03-REMOTE-LIVE",
      "status": "resolved",
      "severity": "P1",
      "summary": "维护者授权后隔离 SSH 复核已实测 PASS（runId ux03-805a983fd005，3/3 步）：多目标 VM 成功/坏主机失败、步骤/attempt/日志精确定位、超时后远端 pid 存活与复用阻断、错误 attempt 确认被拒、有权确认清除边界。宿主 key pin 补充服务器 ecdsa 公钥（Go 协商 ecdsa，Paramiko 选 ed25519）；夹具清理为 0 行。"
    },
    {
      "id": "UX03-RETRY-BUDGET",
      "status": "accepted-gap",
      "severity": "P3",
      "summary": "失败主机已被执行器自动用尽三次尝试，手动“仅重试失败目标”返回 409 business.deploy.attempt.exhausted（预期终态，已实测记录）。只重置失败/跳过目标的语义由 TestRetryTaskOnlyResetsFailedHosts 与浏览器夹具锁定，未做正向实机重跑。"
    },
    {
      "id": "UX03-DB-FIXTURE",
      "status": "accepted-gap",
      "severity": "P2",
      "summary": "浏览器失败定位使用隔离库中的确定性任务/主机/步骤/日志/attempt/lease 夹具，再走真实 API 与 UI；可证明 UI/API 的主机、attempt、步骤、日志隔离与重连游标，但不能替代 executor→DB 的实时写入路径。后端 log-scope 测试与既有 T19 实机链路覆盖写入路径。"
    },
    {
      "id": "UX03-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "未取得独立 L2 评审，记录为显式评审缺口。"
    },
    {
      "id": "UX03-STEP-STATUS-LABEL",
      "status": "fixed",
      "severity": "P2",
      "summary": "步骤轨状态标签原来直接显示 raw `failed`，与任务状态表的中文化不一致；现映射 pending/running/success/failed/canceled 到既有 task.status 文案，窄屏/暗色截图已复核为“失败”。"
    },
    {
      "id": "UX03-KEYBOARD",
      "status": "open",
      "severity": "P3",
      "summary": "未单独脚本化工作台的键盘遍历与焦点顺序；控件均为常规 Arco Select/Button。"
    },
    {
      "id": "UX03-ROLLBACK-EXEC",
      "status": "open",
      "severity": "P3",
      "summary": "回滚关联通过真实 RollbackTask API（失败任务 → draft 回滚任务）与详情链接验证，未执行回滚任务本体。"
    },
    {
      "id": "UX03-LINT-BASELINE",
      "status": "open",
      "severity": "P3",
      "summary": "npm run lint 红灯来自既有无关问题（DeployTaskList UX-04 导出、ServiceCatalog effect、AlertCenter warning），本任务未新增 lint 问题。"
    }
  ],
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-ux-03-deploy-workbench.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-ux-03-deploy-workbench/manifest.json",
    "evidence": ".harness/evidence/2026-11-30-ops-ux-03-deploy-workbench/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-ux-03-deploy-workbench/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  }
}
```

Review of candidate `26b5f098` + uncommitted working tree. Author self-review;
**no independent reviewer** was available, recorded as an explicit L2 gap.

## Findings

1. **P1 (resolved) — isolated SSH lane executed.** After maintainer
   authorization, `python ux03-live.py` PASSed 3/3 on the isolated stack
   (runId `ux03-805a983fd005`): multi-target localization, exact
   step/attempt/log scoping with stdout+stderr markers, and the remote-unknown
   guard (live remote pid, reused-host block, wrong-attempt acknowledgement
   rejected, authorized confirmation clearing the boundary). The pin file gained
   the server's ecdsa key because Go negotiates ecdsa while Paramiko picks
   ed25519. Result: `live/ux03-live-result.json`; fixtures cleaned to 0 rows.

2. **P2 (accepted gap) — browser failure state is seeded, not executed live.**
   The probe writes only its own task host/step/log/attempt/lease rows in the
   isolated acceptance DB, then drives the real API and UI. This is enough to
   prove target/attempt/step/log scoping, cursor retention and forbidden state,
   but the executor write path is covered separately by backend tests and the
   earlier T19 live lane.

3. **P2 (fixed) — step rail status was raw English.** `ExecutionStepRail` fell
   back to `failed` while the host table used 失败. Passed the existing
   `task.status.*` labels; narrow and dark screenshots now show 失败.

4. **P3 — keyboard traversal, rollback execution and the lint baseline are
   unchanged/unverified.**
5. **P3 — positive only-failed retry not live-exercised.** The executor burned
   all three auto attempts for the failing host, so the manual retry guard
   returned 409 `business.deploy.attempt.exhausted`; the lane records this
   terminal limit. Reopen semantics stay pinned by the regression test and the
   browser fixture.

## What held up

- `RetryTask` already reopened only failed/skipped hosts; the new
  `TestRetryTaskOnlyResetsFailedHosts` pins that successful hosts keep status
  and attempt number.
- Log scoping already correlated host/attempt/step and excluded foreign steps;
  first-error returns only the failing stderr row.
- Reconnect keeps the per-source cursor; host switches reset the source and
  replace rows instead of merging, so no crossed target or duplicate sequence.
- The remote-unknown block is surfaced with the localized message and the
  confirmation modal requires manual verification before release.
- Rollback linkage works through the real frozen-rollback API.
