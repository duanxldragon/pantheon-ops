# UX-04 Deploy Secret Parameters Evidence

Task: `2026-11-30-ops-ux-04-deploy-secrets` (P1, L2). Owner: `business/deploy`.

Candidate: baseline `26b5f0986199e76bd3c7ae1342c222072db6697c` + uncommitted working tree
(no commit authorized). Foundation snapshot unchanged: `pantheon-base-v0.19.1`
(`7f5cc804b86394724d42a60dbbb559b610fa2279`).

## Outcome

Fixed-template plaintext passwords and custom-template `secret.*` parameters now
share one write-only storage path; only sentinels remain in task data.

- **Fixed-template plaintext recognition** — `mysql_systemd`/`minio_systemd`
  `rootPassword`, `redis_systemd` `requirePassword`, `harbor_offline`
  `adminPassword` are rewritten to `{{secret.<key>}}` at create/update and
  encrypted into `biz_deploy_task_secret` via the existing protected store.
  Anything else in those templates is not treated as a secret (explicit scope
  boundary, see gaps).
- **Partial update keeps existing secrets** — `SecretParams == nil` no longer
  wipes stored rows; explicit replacement only touches supplied keys; the
  encrypted map is loaded before validation so execution still resolves all
  keys.
- **Rename-only edits preserve secrets** — blank secret field in the UI sends
  no secret write, so existing encrypted material and untouched keys survive.
- **Snapshot/browser hygiene** — execution snapshot is redacted before persist;
  create/update responses expose `secretPresence` (key + present) and never
  value; edit form renders `PasswordInput` with empty value plus
  keep-or-replace hint.

## Changed files

- Backend: `deploy_helpers.go`, `deploy_service.go`, `deploy_rollback.go`,
  `deploy_task_secrets_test.go` (new).
- Frontend: `catalog.ts`, `api.ts`, `task/DeployTaskList.tsx`, module locales
  zh/en, generated business locale bundles zh/en,
  `tests/unit/business/operational/deploy-secret-params.test.ts` (new).
- Rendered evidence additionally exposed a pre-existing label gap: `dataRoot`
  and `port` rendered as raw keys in the edit form; both now map to existing
  locale entries. This was fixed only after the screenshot showed it.

## Validation (same candidate)

- `go test -count=1 -timeout 30m ./modules/business/deploy/...` on isolated
  MySQL `127.0.0.1:33321` (`?loc=Local`) with synthetic secrets: **PASS**
  (`deploy 1448.217s`, `orchestrator 0.028s`). `go vet` and `gofmt -l` clean.
- Regression `TestFixedTemplateSecretParamsEncryptedAndPreserved` covers:
  no plaintext in model/snapshot, both keys decrypt, plaintext update
  migrates/replaces, rename-only preserves, explicit `SecretParams` replaces
  only the supplied key.
- Frontend: `tsc -b` clean, 17 files / 154 operational unit tests PASS,
  `npm run build` OK.
- Browser probe (`browser/probe-result.json`, `ok=true`, 0 console errors):
  UI login → create fixed MySQL package/task with synthetic plaintext password
  → list row → edit modal. Password input `type=password`, empty, keep-or-replace
  hint visible at 1440×900 and 390×844; dark mode rendered via
  `pantheon_color_mode` init script. Fixtures deleted in cleanup (no gaps).
- Strict gates: `check:ui-quality-gate` 0 findings, `check:harness-visual`
  0 warnings, `check-method-consumption` verified.

## Screenshots

- `browser/ux04-01-task-list.png`
- `browser/ux04-02-edit-desktop-1440x900.png`
- `browser/ux04-03-edit-narrow-390x844.png`
- `browser/ux04-04-edit-dark-1440x900.png`

## Explicit gaps

- **Historical/production scan not performed.** The task scope allows only
  counts/metadata under existing authorization; no production or historical
  database was inspected. Legacy-row compatibility is proven by tests and by
  the edit path migrating plaintext on next save, not by a real legacy dataset
  census. Disposal/rotation remains a separate authorized decision.
- **Independent review not obtained** (L2): `review.md` is a findings-first
  self-review with an explicit review gap; maintainer acceptance gate remains.
- **Unknown password-named keys** in future fixed templates are not
  auto-detected; the mapping is explicit per built-in template and must be
  extended there.
- Browser probe uses admin only; restricted-role rendering is covered by the
  existing permission smoke set, not re-run here.
- `templateParams.version` exists only in the generated bundle, not the module
  locale source (pre-existing drift, untouched).
- Visual acceptance of the actual candidate remains with the maintainer.
