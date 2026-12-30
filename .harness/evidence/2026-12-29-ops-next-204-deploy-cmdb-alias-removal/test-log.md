# NEXT-204 Test Log

## Production import check

```
$ grep -rn 'business/cmdb"' modules/business/deploy/*.go | grep -v _test.go
(no output)
```

## Build

```
$ go build ./...
BUILD_EXIT=0
```

## Boundary checks

```
$ node scripts/check-business-module-boundaries.mjs
business module boundary check passed

$ node scripts/harness/check-boundaries.mjs --strict --repo pantheon-ops --baseline config/boundary-baseline.json
Boundary check (strict): 0 finding(s), 0 baselined, 0 stale baselined, 0 unresolved repo root(s), 0 warning(s)
```

## Go tests (local MySQL/Redis env from pantheon-ops/.env.local)

```
$ go test -count=1 ./modules/business/cmdb/ ./modules/business/opsinit/
ok  .../modules/business/cmdb      35.155s
ok  .../modules/business/opsinit    4.415s

$ go test -count=1 ./modules/business/deploy/ -run 'TestOwnershipStartDiscoveryDoesNotLockCMDBBeforeAdmission|TestServiceTransaction|TestPreviewTicket|TestOwnershipComponentSnapshot|TestOwnershipUnknownOuterTransactionsRejected'
ok  .../modules/business/deploy    104.845s

$ go test -count=1 ./modules/business/deploy/ -run 'TestSelected|TestPreview|TestCanceledSelection|TestOwnershipStartDiscovery|TestDeployTaskCreateAndUpdateReturnTargetScopeCanonicalErrors'
ok  .../modules/business/deploy     86.084s
```

## Incidental gate repair from earlier N1 tasks

While validating NEXT-204, `check-module-governance --strict` failed on two leftovers from earlier Applications/Navigation tasks, so this task also fixed them:

- `business-overlay.json`: registered `backend/modules/business/navigation` in `businessPaths`.
- `backend/modules/system/iam/menu/business_overlay_component_registry.go`: added `business/applications/ServiceCatalog` key (legacy key kept).

After the fix:

```
$ node scripts/harness/check-module-governance.mjs --root . --strict
module governance check passed

$ node scripts/business-overlay/check-business-overlay.mjs
OK business overlay contract (63 declared paths, rebuilt tree)
```

## Environment gap (not passed)

- CGO `-race`: failed at link stage with configured `D:\msys64\mingw64\bin\gcc.exe` (exit status 1); cygwin gcc 13.4 rejects Go 1.26 runtime C source with `-Werror=format`; no Docker available for Linux fallback. Race gate not claimed as passed.
- Full deploy package `go test -count=1 -timeout 540s ./modules/business/deploy/`: timed out at 540s (existing known local env limit).
