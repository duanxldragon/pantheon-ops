# Consume pantheon-base-v0.26.2 Security Gates shared sync

Date: 2026-12-17
Repository: `pantheon-ops`
Task: `2026-12-17-ops-v0262-foundation-consume`
Branch: `feat/ops-v0262-security-gates-consume` over main `287d4aa27d07b6f1a04f67bbf68341264f54b686`

## Scope Delivered

- Consumed official `pantheon-base-v0.26.2` through `npm run fetch:base-release -- --release pantheon-base-v0.26.2`:
  - Locked `releaseVersion=pantheon-base-v0.26.2`, `baseCommit=be15c0750a9b67f95ffe5a4588104abbfd7c285b`, annotated tag object `72d263845657ff9016547bf7d87b181daf865a74`.
  - Verified four official assets: `foundation-release-pantheon-base-v0.26.2.tgz` SHA-256 `668307048d6a4a8c86ff40c07c31b6622862ccab3e1b08554c24f5d32af1776c` (49,698,339 bytes), `repo.tar` SHA-256 `08f4f5493eb59688e4deb0a267aeb096e34c9683223320cf526b1135e8283fb6` (82,524,160 bytes), both sidecars matching; manifest/tag/base commit cross-checked by the official consumer script.
  - Base publication facts: Base PR #580 merged into `main` as `be15c075...`; Release Gate run `50059958174` succeeded (`Release Gate Summary` success); Full Smoke run `50059958343` succeeded; Foundation Release Cut run `50063109792` succeeded; GitHub release `https://github.com/duanxldragon/pantheon-base/releases/tag/pantheon-base-v0.26.2`.
- Base-first shared security sync locked:
  - Strict Security Gates shared artifacts already present in Ops PR #282 are now part of the locked Base release: `scripts/check-security-reports.mjs`, `tests/scripts/security-gates-reports.test.mjs`, `tests/scripts/security-workflow.test.mjs`, `tests/scripts/security-audit-exit.test.mjs`; Ops copies match Base v0.26.2 byte-for-byte.
  - Shared dependency security updates locked in Base and Ops: Go `1.26.12`, `golang.org/x/net v0.64.0`, `golang.org/x/crypto v0.60.0`, frontend `semver 6.3.2 / 7.8.6`.
- Ops overlay and boundary preservation:
  - Restored the 10 existing allowed-drift Ops overlay files after loading the shared snapshot (business module hook, overlay registries, `frontend/package.json` business smoke scripts, generated-module cleanup script, smoke README, router hooks) so Base shared bytes never overwrite Ops business extension points.
  - Preserved Ops repository overlay `.github/workflows/security.yml` (including its action pins and strict dependency scan gate) and `business-overlay.json` `goDependencies` including `github.com/pkg/sftp v1.13.13`.
  - Resolved pre-existing shared drift for the Ops-only live smoke helper by moving `frontend/tests/smoke/helpers/live-env.ts` to `frontend/tests/smoke/business/helpers/live-env.ts`, declaring `frontend/tests/smoke/business/helpers` in `businessPaths`, updating the two business live spec imports, and declaring `test:smoke:business:observability:live` / `test:smoke:business:k8s:live` in `businessSmokeScripts` so clean rebuild keeps the live smoke entrypoints. No product/API/UI/i18n/migration/seed behavior changed.
- Updated `foundation-release.lock.json`, `VERSION=0.26.2`, `docs/PROJECT_INHERITANCE.md` / `.en.md` release anchors, `.business-overlay-report.json`, and the Security Gates final acceptance addendum.

## Verification Recorded

- Cross-repo / inheritance gates:
  - `npm run rebuild:from-base -- --target .tmp/clean-base-overlay` PASS: Base commit `be15c075...`, 5629 declared/generated Ops owned files, 62 generated files.
  - `node scripts/business-overlay/check-business-overlay.mjs --root .tmp/clean-base-overlay` PASS: 55 declared paths.
  - `npm run check:shared-drift` live PASS: 959 shared files compared, 949 identical, 10 allowlisted drift, 459 business-overlay skipped, 36 derived business migrations verified.
  - `npm run check:shared-drift -- --root .tmp/clean-base-overlay` PASS: same counts against clean rebuilt tree.
  - `npm run check:business-overlay` PASS (55 declared paths, source tree); `npm run test:business-overlay` PASS 61/61.
  - `npm run check:inheritance-contract` PASS: 0 findings / 0 warnings.
  - `npm run check:shared-design-contract` PASS (767 files scanned, 190 business files, lock `pantheon-base-v0.26.2`); `npm run test:shared-design-contract` PASS 4/4.
- Shared security tests: `node --test tests/scripts/security-workflow.test.mjs tests/scripts/security-gates-reports.test.mjs tests/scripts/security-audit-exit.test.mjs` PASS 17/17.
- Frontend: `npm run type-check` PASS; `npm run lint` PASS; `npm run build` PASS; `npm run test:unit` PASS 78 files / 538 tests.
- Backend: Windows MinGW `CGO_ENABLED=1 go test -race ./...` PASS (exit 0, `.env.local` test environment loaded in-process, DSN overrides unset, no secrets printed).
- Root docs/governance: `check:structure` PASS 0 findings / 7276 tracked files; `check:encoding` PASS 0 findings / 5760 scanned files; `check:docs-frontmatter` PASS 610 docs; method consumption verified (`--allow-descendant`, method 1.5.0, 7 policies, AGENTS.md/CLAUDE.md); `check:task-packet`, `check-evidence`, `check-review --strict` PASS after materialization.
- Independent read-only L2 review: recorded in `review.md`.
- `.business-overlay-report.json` refreshed from the final working tree: all owned-file SHA-256 hashes match (0 missing/mismatch).

## Known Gaps / Explicit Notes

- Non-required external workflow `Automate Solo PR` remains dependent on repository `RELEASE_GATE_TOKEN`; required Ops checks are unaffected.
- The local `.tmp/clean-base-overlay` check uses its own release cache under `.tmp`; initial ephemeral cache downloads were interrupted/slow, so the checksum-verified cache assets were used and the clean drift check reran to PASS with GitHub digest validation. No repository file was affected.
- No backend product source, database migration/seed, menu, permission, i18n or UI contract behavior was changed; live K8s/Prometheus smoke runtime credentials remain external/ignored and were not required for this release-lock sync.

## Conclusion

`pantheon-ops` now consumes official immutable Foundation release `pantheon-base-v0.26.2`, locking the Base-first strict Security Gates shared scripts/tests and security dependency upgrades while preserving Ops overlay ownership, resolving the Ops-only live smoke helper drift, and keeping all shared/overlay/inheritance/security/frontend/backend gates green.
