# NEXT-104 Verification

## Passed

- `gofmt -w modules/business/modulegovernance modules/business/applications modules/business/opsinit modules/business/deploy`
- `go test ./modules/business/modulegovernance ./modules/business/applications ./modules/business/opsinit ./modules/business/deploy`
- Result: all four packages passed, including replay and conflict fail-closed migration tests.
- `npm run check:business-overlay`
- `npm run test:business-ui-contract`
- `npm run check:ui-quality-gate`
- `node scripts/run-frontend-typecheck.mjs`

## Compatibility checks

- `business:service:*` permissions remain unchanged.
- `/business/service` API paths remain unchanged.
- `business.service.*` error/i18n keys remain unchanged.
- `biz_application`, `biz_service`, and `biz_service_instance` table contracts remain unchanged.
- `backend/modules/business/k8s/service/**` remains untouched.
