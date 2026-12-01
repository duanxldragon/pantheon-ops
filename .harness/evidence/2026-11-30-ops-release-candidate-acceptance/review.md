# Findings-first self-review — release acceptance visual slice

Reviewer: primary agent (implementer self-review). Independent L2 review was not obtained; this is an explicit review gap for the task.

## Findings

1. **F1 (fixed, P1) — raw CMDB i18n keys in completed pages.** The sweep caught six raw keys on the CMDB host list and detail pages. The module locale JSON had the translations, but neither the backend i18n seed nor the frontend runtime fallback bundle carried them, and automated/dev browsers deliberately skip the remote language pack. Fixed in `backend/modules/business/cmdb/module.go` and `frontend/src/i18n/resources/business/{zh-CN,en-US}.ts`; re-sweep is clean. Note for follow-up: the generated `resources/business/*` aggregate still contains legacy keys that are absent from module locale JSON (81 keys), so a wholesale overlay regeneration would drop them. That drift predates this round and was left untouched.
2. **F2 (fixed, P1) — password-toggle contract red.** `frontend/src/modules/business/k8s/backup/BackupList.tsx` used Arco `Input.Password` for the SecretKey field. Replaced with the shared `PasswordInput`; the contract check is now 0 findings.
3. **F3 (fixed, P1) — smoke coverage contract red.** The new `tests/smoke/business/k8s/backup-workbench.spec.ts` was not referenced by any `test:smoke:*` script and was missing from the smoke README matrix. Wired to `test:smoke:business:k8s:backup`, added to the business chain and documented. The spec itself still needs a live registered Velero cluster to run; this round only validated the coverage contract.
4. **F4 (gap, P1) — completed-task evidence pairing is sound, but repository-wide evidence schema debt remains.** Every completed Nov-30 task has manifest + packet + evidence. `check:harness-evidence` still reports current-generation schema errors in older evidence directories; rewriting historical artifacts is out of scope and was not attempted.
5. **F5 (gap, P2) — visual coverage is sample-based.** 27 desktop routes plus mobile/dark samples; not every page has a mobile and dark capture, and error/empty states are not enumerated.

## What the review did not test

- Clean install, upgrade and rollback against this candidate.
- Full CGO `-race` matrix (local TSan is still affected by the recorded Windows `error 87` environment issue).
- Real ArgoCD/observability providers and the minimum-role matrices owned by the parked acceptance tasks.
- Maintainer visual/functional sign-off.

Verdict: **approved for the code-level delivery with documented gaps**; the release task itself remains in-progress until the gaps above are closed or explicitly excluded by the maintainer.
