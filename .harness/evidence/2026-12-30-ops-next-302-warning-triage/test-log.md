# NEXT-302 Test Log

## Build / Vet / Format

```
$ cd backend && go build ./...
BUILD_EXIT=0

$ gofmt -l modules/business/deploy/deploy_handler.go modules/business/filedist/filedist_handler.go modules/business/observability/query_workspace_handler.go modules/business/applications/handler.go
(no output)

$ go vet ./modules/business/applications/ ./modules/business/deploy/ ./modules/business/filedist/ ./modules/business/observability/ ./modules/business/k8s/storage/
VET_EXIT=0
```

## Checkers

```
$ node scripts/harness/check-permission-contract.mjs --root . --strict
Permission contract check (strict): 0 finding(s), 22 warning(s), 0 scan warning(s)

$ node scripts/harness/check-audit-coverage.mjs --root .. --strict  (before)
Audit coverage check (strict): 0 finding(s), 74 warning(s), 0 scan warning(s), 521 write route(s)

$ node scripts/harness/check-audit-coverage.mjs --root .. --strict  (after)
Audit coverage check (strict): 0 finding(s), 47 warning(s), 0 scan warning(s), 521 write route(s)

$ node scripts/check-business-module-boundaries.mjs
business module boundary check passed

$ node scripts/harness/check-boundaries.mjs --strict --repo pantheon-ops --baseline config/boundary-baseline.json
pantheon-ops
  no findings
```

Raw logs: `permission-contract.log`, `audit-coverage-before.json`, `audit-coverage-after.log`.

## Go tests (local MySQL/Redis env from pantheon-ops/.env.local)

```
$ go test -count=1 ./modules/business/applications/ ./modules/business/filedist/ ./modules/business/k8s/storage/ ./modules/business/observability/
ok  .../modules/business/applications    41.247s
ok  .../modules/business/filedist        42.821s
ok  .../modules/business/k8s/storage     5.124s
ok  .../modules/business/observability   78.443s

$ go test -count=1 ./modules/business/deploy/ -run 'TestDeployPackageImportAndExport|TestDeployCredential|TestCredential|TestCSVImportValidationRejectsDirtyBatchWithoutDBWrite|TestDeployTenantIsolationAcrossPackagesTemplatesCredentialsAndTasks'
ok  .../modules/business/deploy          18.664s
```

注：首次运行 applications 包时 `TestServiceIntegrationGateByTargetType` 因旧集成 ID `service.cmdb.host` 失败；修正为 `applications.cmdb.host` 后重跑通过（41.247s）。

## Runtime gap

- CGO `-race` 本机仍不可用（沿用 NEXT-204 登记）；未运行。
