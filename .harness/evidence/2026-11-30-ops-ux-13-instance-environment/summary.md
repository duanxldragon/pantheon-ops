# UX-13 服务实例环境归属校验 — Summary

## Candidate

- Repository: `pantheon-ops`, baseline `26b5f098` (working tree, uncommitted)
- Foundation lock: `pantheon-base-v0.19.1` (`7f5cc804`); no Base shared source was edited.
- Isolated stack: MySQL `127.0.0.1:33321` / `ops_acceptance_formal_20261121` (`loc=Local`), Redis `127.0.0.1:26321`, backend `:8081`, Vite `:5173`.

## Behaviour

- `CreateInstance` resolves the service's `BusinessScopeID` and asks the bizscope owner for that scope's environment definitions inside the request tenant context: `EnvironmentCodes(ctx, scopeID) (codes, defined, err)`.
- `defined=true` restricts creation to active codes. Inactive, foreign-scope, and foreign-tenant codes all return `business.service.environment_invalid` (envelope code 400, HTTP 200 per this module's response convention).
- `defined=false` keeps the legacy `dev`/`test`/`prod` vocabulary, so scopes that never defined environments stay operable. All-retired definitions are **not** legacy: they reject new codes.
- Instance update keeps its existing DTO; `UpdateInstanceRequest` has no environment field, so existing instances stay readable and maintainable after a definition is deactivated or deleted.
- Frontend (`ServiceCatalog`): instance form follows the selected service's scope. Fetching uses the environments options endpoint twice (`activeOnly=true` for the list, `activeOnly=false` for the defined check) to avoid depending on a different permission. Switching services clears the chosen value and reloads options. With definitions present but none active, the form shows `business.service.catalog.environmentUnavailable` instead of falling back to legacy options.
- i18n: `business.service.catalog.environmentUnavailable` and `business.service.environment_invalid` added to all five module locale files and the five generated business bundles.

## Verification

| Check                                                                                                       | Result                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gofmt -l` / `go vet` on changed packages                                                                   | clean                                                                                                                                                                                                                  |
| `go test ./modules/business/service/... ./modules/business/bizscope/...` (isolated MySQL)                   | pass — service 45.318s, bizscope 8.319s                                                                                                                                                                                |
| New unit tests                                                                                              | active accepted; inactive/undefined/foreign-scope rejected; legacy fallback only without definitions; all-inactive rejects legacy; existing instance read/update survives definition removal; tenant B sees zero codes |
| `npx tsc -b`, `npx vitest run tests/unit/business/service tests/unit/business/operational`, `npm run build` | pass — 18 files / 161 tests                                                                                                                                                                                            |
| Browser probe (`run-ux13-browser.ps1`, candidate `pantheon-ops-ux13.exe`)                                   | `ok=true`, zero console errors, zero cleanup gaps                                                                                                                                                                      |

Browser evidence (all under `browser/`): active-definition options 1440×900 light, service switch clears value 1440×900, created instance row 1440×900, narrow 390×844, dark 1440×900. Direct API probes in the same journey rejected `gray` (inactive in own scope) and `staging` (active in another scope) with `business.service.environment_invalid`, and rejected `prod` after its definition was deactivated while the existing instance remained readable and updatable.

## Gaps

- Independent L2 review not obtained (explicit gap; findings-first self-review in `review.md`).
- Kubernetes namespace/workload binding is separate from the environment field; runtime-link presentation belongs to UX-14/UX-10.
- Deploy suite evidence lives in the UX-05 packet; this packet covers the service-instance journey.
