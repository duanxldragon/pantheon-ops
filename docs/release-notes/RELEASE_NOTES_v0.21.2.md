# Pantheon Base v0.21.2

Pantheon Base v0.21.2 hardens platform audit-route matching and structured log sanitization (`2026-12-09-base-auditpolicy-codeql-and-v0212`) so CodeQL `go/log-injection` static taint tracking is broken at both the route-lookup source (`pkg/auditpolicy`) and line-break sanitizer barrier (`pkg/logging`) without requiring downstream manual alert dismissals.

## Highlights

- **Platform Log-Injection Taint Elimination (`2026-12-09-base-auditpolicy-codeql-and-v0212`)**:
  - `auditpolicy.Match(c)` now stores and returns the startup-registered `Route` declaration from `registry.routes` (`map[Route]Route`) rather than echoing the request-derived lookup struct (`c.Request.Method`), and returns zero `Route{}` on mismatch.
  - `logging.SanitizeLogValue` strips `\n` and `\r` via `strings.ReplaceAll` prior to `strings.Map` control-character scrubbing, preserving identical output while satisfying CodeQL Go's `go/log-injection` sanitizer barrier for downstream consumers (`pantheon-ops`).

## Upgrade Notes

- Consumers (`pantheon-ops`) upgrade via `npm run fetch:base-release -- --release pantheon-base-v0.21.2` and `npm run rebuild:from-base`.
- No database migration or breaking API/permission contract changes.

## Delivery Evidence

- [2026-12-09-base-auditpolicy-codeql-and-v0212](https://github.com/duanxldragon/pantheon-base/blob/main/.harness/evidence/2026-12-09-base-auditpolicy-codeql-and-v0212/summary.md)
