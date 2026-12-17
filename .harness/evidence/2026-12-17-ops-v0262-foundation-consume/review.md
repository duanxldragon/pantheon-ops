# Review: 2026-12-17-ops-v0262-foundation-consume

Independent read-only review of `pantheon-ops` branch `feat/ops-v0262-security-gates-consume` over `main` `287d4aa27d07b6f1a04f67bbf68341264f54b686` (Base `pantheon-base-v0.26.2`, `be15c0750a9b67f95ffe5a4588104abbfd7c285b`).

Two independent read-only review passes were performed (`ses_d7bc24d04ffebQZU1agND5IJsH` full L2 review, `ses_d7bbb4a6dffeecWroP6lsf8yA4` focused follow-up review). No files were modified by either reviewer.

Scope: official Base v0.26.2 consumption, Base-first Security Gates shared script/test and dependency sync, Ops overlay preservation, Ops-only live smoke helper relocation, inheritance/overlay/design gates, evidence and task closure.

## Findings & Resolutions

### P0

- None.

### P1

- None.

### P2

1. **Resolved — stale `VERSION` prose in inheritance docs.**
   `docs/PROJECT_INHERITANCE.md` and `docs/PROJECT_INHERITANCE.en.md` still described the current inherited version as `0.26.1` while `VERSION` and `foundation-release.lock.json` are `0.26.2`. Updated both prose lines to `0.26.2` and reran `check:inheritance-contract` (0 findings / 0 warnings).
2. **Resolved — live smoke scripts absent from `businessSmokeScripts`.**
   `frontend/package.json` defines `test:smoke:business:observability:live` and `test:smoke:business:k8s:live`, but `business-overlay.json` `businessSmokeScripts` omitted them, so a clean rebuild would copy the live specs/helper without the scripts to run them. Added both script names to `businessSmokeScripts` and reran the clean rebuild; the rebuilt `frontend/package.json` now contains both scripts and the rebuilt smoke README regenerates both live rows.
3. **Resolved — evidence wording and closeout freshness.**
   Removed the inaccurate "concurrency" wording for `.github/workflows/security.yml` in `summary.md`; expanded the allowed-drift restore command in `commands.json` to enumerate the files from `.foundation/allowed-drift.json`; refreshed `.business-overlay-report.json` after creating `review.md` and updating `STATUS.md`/`TASK_INDEX.md`, and ran the final `check:task-packet`, `check:evidence`, and `check:review --strict` commands after materialization.

### Nits

4. **Resolved — stale helper path comment.**
   Updated `frontend/tests/smoke/business/helpers/live-env.ts` comment to describe walking up from the helper directory to repo root `.env.local`; runtime resolution was already correct.

## Verified

- Release identity/assets: bundle SHA-256 `668307048d6a4a8c86ff40c07c31b6622862ccab3e1b08554c24f5d32af1776c` (49,698,339 bytes), `repo.tar` SHA-256 `08f4f5493eb59688e4deb0a267aeb096e34c9683223320cf526b1135e8283fb6` (82,524,160 bytes), sidecars/lock/GitHub digests match; annotated tag object `72d263845657ff9016547bf7d87b181daf865a74` resolves to Base commit `be15c075...`; Release Gate `50059958174`, Full Smoke `50059958343`, and Foundation Release Cut `50063109792` all succeeded.
- Lock/VERSION/anchors: `foundation-release.lock.json` pins v0.26.2 commit `be15c075...`; `VERSION=0.26.2`; fetch commands, marker anchor, and prose all reference v0.26.2.
- Security Gates sync: shared `scripts/check-security-reports.mjs`, `tests/scripts/security-workflow.test.mjs`, `tests/scripts/security-gates-reports.test.mjs`, `tests/scripts/security-audit-exit.test.mjs` byte-identical to Base v0.26.2; shared security tests 17/17 PASS; Ops `.github/workflows/security.yml` unchanged vs `main`, retaining strict report enforcement and success-only summary gate.
- Overlay/deps: all 10 `.foundation/allowed-drift.json` entries verified; live/clean shared drift 959/949/10/459/36; `backend/go.mod` has Go 1.26.12, `golang.org/x/net v0.64.0`, `golang.org/x/crypto v0.60.0`, `github.com/pkg/sftp v1.13.13`; `frontend/package-lock.json` resolves semver 6.3.2/7.8.6.
- Helper relocation: `frontend/tests/smoke/business/helpers/live-env.ts` staged as pure rename, both live specs import new path, clean tree includes new helper and not old path, `frontend/tests/smoke/business` is a valid business root.
- Gates: clean rebuild/overlay 55 paths/shared drift; overlay tests 61/61; inheritance 0 findings; shared design 767 files/190 business/lock v0.26.2 + tests 4/4; frontend type-check/lint/build/unit 78 files 538 tests; Windows MinGW CGO `go test -race ./...` exit 0; structure 7276/0; encoding 5760/0; docs frontmatter 610.
- Scope/secrets: diff touches only release lock/version, overlay manifest, inheritance docs, helper move/imports, Security Gates acceptance addendum, task/evidence, overlay report; no product API/UI/i18n/migration/seed behavior changes; no secrets in diff/evidence.
- Overlay report: all owned-file SHA-256 hashes match final working tree (0 missing/mismatch).

## Verdict

**Approved with documented P2 follow-up (all findings resolved).** Release consumption is technically sound, independently verified, and all review findings were resolved before final closeout.

## Machine Readable

```json
{
  "taskId": "2026-12-17-ops-v0262-foundation-consume",
  "reviewer": "independent-read-only-reviewer-subagents (ses_d7bc24d04ffebQZU1agND5IJsH, ses_d7bbb4a6dffeecWroP6lsf8yA4)",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "independent-read-only",
  "baseCommit": "be15c0750a9b67f95ffe5a4588104abbfd7c285b",
  "branch": "feat/ops-v0262-security-gates-consume",
  "findings": [
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Updated stale VERSION prose in docs/PROJECT_INHERITANCE.md and docs/PROJECT_INHERITANCE.en.md from 0.26.1 to 0.26.2"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Added live smoke scripts test:smoke:business:observability:live and test:smoke:business:k8s:live to businessSmokeScripts; reran clean rebuild"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Corrected summary wording, expanded allowed-drift restore command evidence, refreshed overlay report after final bookkeeping, ran final task-packet/evidence/review checks"
    },
    {
      "severity": "Nit",
      "status": "resolved",
      "summary": "Updated stale helper path comment in moved frontend/tests/smoke/business/helpers/live-env.ts"
    }
  ],
  "verified": {
    "baseVersion": "pantheon-base-v0.26.2",
    "baseCommit": "be15c0750a9b67f95ffe5a4588104abbfd7c285b",
    "baseTagObject": "72d263845657ff9016547bf7d87b181daf865a74",
    "bundleSha256": "668307048d6a4a8c86ff40c07c31b6622862ccab3e1b08554c24f5d32af1776c",
    "repoTarSha256": "08f4f5493eb59688e4deb0a267aeb096e34c9683223320cf526b1135e8283fb6",
    "releaseGateRun": "50059958174",
    "fullSmokeRun": "50059958343",
    "foundationReleaseCutRun": "50063109792",
    "sharedDrift": "959/949/10/459/36",
    "overlayPaths": 55,
    "overlayTests": 61,
    "sharedDesignFiles": "767/190",
    "sharedDesignTests": 4,
    "securityTests": 17,
    "frontendUnitTests": "78 files / 538 tests",
    "goRace": "PASS",
    "structureFiles": 7276,
    "encodingFiles": 5760,
    "docsFrontmatter": 610,
    "secretsFound": false
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-17-ops-v0262-foundation-consume/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-12-17-ops-v0262-foundation-consume.task.md",
    "evidence": ".harness/evidence/2026-12-17-ops-v0262-foundation-consume/commands.json",
    "reviewFile": ".harness/evidence/2026-12-17-ops-v0262-foundation-consume/review.md",
    "changeRef": "none",
    "planRefs": ["docs/PROJECT_INHERITANCE.md"]
  }
}
```
