# Review

- Scope: dependency overrides and lockfile only; no backend, permission, menu, i18n or runtime code changes.
- Compatibility: `glob` is a dev-only transitive dependency of `nyc`, `rimraf` and `test-exclude`; `require('glob')` still exposes the CommonJS entry point.
- Fail-closed behavior: the `osv-otlptrace-exception.mjs` guard remains strict and only applies to a single `backend/go.mod` `otlptrace 1.48.0` finding.
- Base-first: the same override fix is submitted to `pantheon-base`; ops consumes the shared change through the same dependency pin until the next foundation release.
- Residual risk: `glob 15` is a major bump of a dev tool; frontend build, unit tests and smoke checks on the PR validate it.
