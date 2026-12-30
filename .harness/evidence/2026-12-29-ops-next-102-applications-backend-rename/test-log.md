# NEXT-102 Verification

## Passed

- `gofmt -w modules/business/applications modules/business/opsinit modules/business/deploy modules/business/modulegovernance`
- `go test ./modules/business/applications ./modules/business/opsinit ./modules/business/deploy ./modules/business/modulegovernance`
- Result: all four packages passed.

## Environment gap

- A broader `go test ./modules/business/...` run passed the migrated and adjacent packages but failed only in `modules/business/observability` because `PANTHEON_TEST_REDIS_ADDR=127.0.0.1:26316` was unreachable. No product assertion failure was observed in the Applications migration packages.
