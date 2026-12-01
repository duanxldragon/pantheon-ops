# UX-05 部署模板 JSON 严格校验 — Summary

## Candidate

- Repository: `pantheon-ops`, baseline `26b5f098` (working tree, uncommitted)
- Foundation lock: `pantheon-base-v0.19.1` (`7f5cc804`)
- Isolated stack: MySQL `127.0.0.1:33321` / `ops_acceptance_formal_20261121` (`loc=Local`), Redis `127.0.0.1:26321`, backend `:8081`, Vite `:5173`.

## Behaviour

- `parameterSchemaJson` and per-step `platformScriptsJson` are parsed as JSON **objects**; syntax errors, arrays, and scalars are blocked in the form with a locatable message instead of silently becoming `{}` or `{_invalid: ...}`.
- `platformScripts` values must be non-empty strings; a scalar or array is rejected before submit, so the stored task config never receives a shape the executor cannot read.
- Backend re-validates the same fields on save and in the task snapshot path (`validateStepConfigTypes`), returning HTTP 200 + envelope code 400 with `business.deploy.task.templateInvalid: step <key>: platformScripts must be an object mapping OS names to script strings`.
- `failDeployTemplateError` now maps template-invalid/param-invalid to code 400, not-found to 404, and exists/in-use/immutable to 409, so the UI receives a classified error instead of a generic 500.
- Legacy templates remain readable: stored `platformScripts` objects with valid shapes load and edit; only invalid input is refused.

## Verification

| Check                                                                      | Result                                               |
| -------------------------------------------------------------------------- | ---------------------------------------------------- |
| `gofmt -l modules/business/deploy`, `go vet ./modules/business/deploy/...` | clean                                                |
| Full deploy suite on isolated MySQL                                        | see `commands.json` (recorded after the clean rerun) |
| Browser probe (`run-ux05-browser.ps1`, candidate `pantheon-ops-ux05.exe`)  | `ok=true`, zero console errors, zero cleanup gaps    |

Browser evidence (all under `browser/`): invalid parameter JSON 1440×900, invalid platformScripts 1440×900 / 390×844 / dark 1440×900. The probe also proves:

- forged scalar `platformScripts` via API is rejected with `step prepare: platformScripts must be an object ...`;
- invalid saves leave the stored config unchanged (`appPort` still `8080`);
- a valid edit persists (`appPort` `9090`, `platformScripts {"linux":"echo linux"}`).

## Gaps

- Independent L2 review not obtained (explicit gap; findings-first self-review in `review.md`).
- DAG canvas editing is UX-01 scope.
- Template creation is exercised through browser form + API probe; the full template CRUD matrix is covered by the deploy suite rather than a dedicated template smoke.
