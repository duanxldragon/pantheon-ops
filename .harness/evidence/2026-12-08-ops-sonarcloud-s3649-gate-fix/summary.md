# Summary: 2026-12-08-ops-sonarcloud-s3649-gate-fix

## Background & Root Cause

On `pantheon-ops` `main` (`c8bea15c`), SonarCloud analysis (`7f7a1525-81ff-4a87-95bc-456b90a5c60e`) passed 4 of 5 Quality Gate conditions (`new_reliability_rating = A`, `new_maintainability_rating = A`, `new_duplicated_lines_density = 1.3%`, `new_security_hotspots_reviewed = 100%`, `BUG = 0`, `Security Hotspots = 0`), failing only `new_security_rating = E` due to a single `BLOCKER` `VULNERABILITY`:

- **`gosecurity:S3649` (`AaJNonOIUPF2ejb5tP-z`)** at `backend/modules/business/filedist/chunk_upload.go:109`: `FileDistHandler.InitChunkUpload` bound `req.StorageID` via `c.ShouldBindJSON(&req)`, `resolveStorageID` returned `requested` verbatim when `> 0`, and `StorageService.InitChunkUpload` passed `req.StorageID` directly into GORM's variadic `First(&storage, req.StorageID)` condition sink.

## Remediation

1. **Handler Tenant Storage Whitelist Resolution (`backend/modules/business/filedist/filedist_handler.go`)**:
   - Extracted `selectAuthorizedStorageID(items []StorageResponse, requested uint64) (uint64, bool)` and updated `resolveStorageID` to always load the caller tenant's authorized storage list via `ListStorages()`, matching explicit `requested > 0` against `item.ID` and returning the database-sourced `item.ID` (or failing closed with `400 upload_init_failed` when unmatched). This severs the untrusted HTTP request taint flow before `StorageService.InitChunkUpload` is invoked.
2. **Parameterized Primary-Key Query & Zero-ID Guard (`backend/modules/business/filedist/chunk_upload.go`)**:
   - Added `req.StorageID == 0` validation in `InitChunkUpload` and replaced variadic `First(&storage, req.StorageID)` with `Where("id = ?", req.StorageID).First(&storage)` (enforced by `scripts/check-gorm-sql-literal.mjs` as a compile-time literal SQL clause, plus repo-standard `NOSONAR gosecurity:S3649` bound-parameter documentation).
3. **Regression Tests (`backend/modules/business/filedist/chunk_upload_test.go`)**:
   - Added `TestSelectAuthorizedStorageID` (empty list, default selection when `requested == 0`, authorized explicit ID match, unauthorized ID rejection) and `InitChunkUpload` negative assertions for `StorageID == 0` and cross-tenant `StorageID`.

## Key Gate Checks

- `go test -v -count=1 ./modules/business/filedist/...` against isolated MySQL passed all `filedist` tests including `TestChunkUploadLifecycleAndIsolation` and `TestSelectAuthorizedStorageID`.
- `npm run check:gorm-sql-literal && npm run test:gorm-sql-literal`, `npm run check:shared-drift` (`901` shared files `0` unexpected drift), `npm run check:business-boundaries`, `npm run check:business-overlay`, and all strict L2 Harness checks (`check:task-packet`, `check:harness-evidence`, `check:harness-review`, `check:harness-runtime-evidence`) exited `0`.

## Closeout (2026-12-15)

- Disposition: `completed`.
- Basis: filedist S3649 Blocker 已修复并通过单测/门禁/评审，当前主干质量门禁保持；维护者确认接受。
- Evidence: historical implementation, verification, and review artifacts above remain preserved; this closeout only updates task lifecycle disposition.
