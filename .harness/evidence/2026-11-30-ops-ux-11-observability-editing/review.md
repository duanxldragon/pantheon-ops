# Review — 2026-11-30-ops-ux-11-observability-editing

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-ux-11-observability-editing",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "UX11-NO-EDIT",
      "status": "fixed",
      "severity": "P1",
      "summary": "Alert rules and notification channels could only be created/deleted; both now load into an edit dialog that round-trips every field and reports success/failure."
    },
    {
      "id": "UX11-NO-CHANNEL-VERIFY",
      "status": "fixed",
      "severity": "P1",
      "summary": "Added POST /notification-channels/:id/test (notification:update) that sends a synthetic notification, logs it, and never echoes stored secrets."
    },
    {
      "id": "UX11-EMAIL-UNREACHABLE",
      "status": "fixed",
      "severity": "P2",
      "summary": "The backend supported email but the form could not express it; the channel dialog now has SMTP/recipient fields and preserves an unchanged stored password."
    },
    {
      "id": "UX11-NO-BUILDER",
      "status": "fixed",
      "severity": "P2",
      "summary": "Five common alert presets prefill PromQL, duration and severity while leaving the expression editable for advanced rules."
    },
    {
      "id": "UX11-MANUAL-TARGETS",
      "status": "fixed",
      "severity": "P2",
      "summary": "Monitoring targets can link a CMDB host; name, scrape endpoint, type and business scope are derived server-side, with scope mismatch (400) and out-of-tenant host (403) rejected."
    },
    {
      "id": "UX11-BROWSER-EVIDENCE",
      "status": "open",
      "severity": "P2",
      "summary": "Edit/test/CMDB-link journeys were not exercised in a browser yet."
    },
    {
      "id": "UX11-REDIS-SUITE",
      "status": "open",
      "severity": "P2",
      "summary": "Redis-dependent observability tests cannot run without PANTHEON_TEST_REDIS_ADDR."
    },
    {
      "id": "UX11-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "No independent L2 review was obtained."
    }
  ],
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-ux-11-observability-editing.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-ux-11-observability-editing/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-11-30-ops-ux-11-observability-editing.task.md",
    "evidence": ".harness/evidence/2026-11-30-ops-ux-11-observability-editing/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-ux-11-observability-editing/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  }
}
```

## Findings

1. **P1 fixed - no edit path.** Rules and channels were create/delete only, so an operator could not correct a threshold, channel membership or webhook. Both dialogs now load the stored row, submit a full update, and surface success/failure.
2. **P1 fixed - channels could not be verified.** `POST /business/observability/notification-channels/:id/test` sends a synthetic notification through the existing delivery path, writes a notification log, and returns only `{sent:true}` or the delivery error; stored secrets are never returned (sensitive fields are redacted and preserved when omitted).
3. **P2 fixed - email was unsupported in the UI.** The backend already implemented SMTP delivery. The channel dialog now exposes host, port, user, password, from-address and recipients; the SMTP password is preserved when left blank, matching `secrets.PreserveStoredFields`.
4. **P2 fixed - no guard rails for common alerts.** Five presets (target down, 5xx ratio, CPU, memory, disk) prefill PromQL/duration/severity; the expression remains editable so advanced rules are unaffected.
5. **P2 fixed - monitoring targets were hand-typed.** Targets can now link a CMDB host. The server rejects a scope mismatch (400) and a host outside the caller's tenant/data scope (403) and derives name/endpoint/scope from the host, so the scrape target carries real object identity.
6. **P2 fixed - malformed rules were persisted.** Name/query are trimmed and empty values now answer 400 instead of creating an unusable rule; updates keep the previous row when rejected.

## Open items

- Browser walkthrough (edit, test send, CMDB picker) is pending the unified acceptance round.
- Redis-backed query-permit tests need `PANTHEON_TEST_REDIS_ADDR` and could not run here.
- No real outbound provider delivery was executed for test-send.
- Independent L2 review not obtained.
