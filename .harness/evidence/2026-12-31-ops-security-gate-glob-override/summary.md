# Verification summary

## Problem

Security Gates on `main` (run 52859201542, commit `17340b02`) failed because OSV reported three new advisories against `glob@14.0.6` in `frontend/package-lock.json`:

- GHSA-c2rc-mfgr-7g6v (fixed in 14.0.9 / 15.0.3)
- GHSA-hp5p-9wvv-f553 (fixed in 14.0.8 / 15.0.1)
- GHSA-ph72-6qx5-m2gq (fixed in 15.0.5)

Because the report contained both the `glob` result and the approved `otlptrace` false positive, the scoped `osv-otlptrace-exception.mjs` exemption refused to apply. The gate failed closed as designed.

## Change

- `frontend/package.json`: raise overrides to `glob@>=13.0.5: 15.0.20` and `minimatch@>=7.0.0: 11.0.31` (`glob 15` requires `minimatch ^11.0.31`).
- `frontend/package-lock.json`: regenerated with npm; resolves to `glob 15.0.20`, `minimatch 11.0.31`, `path-scurry 4.1.8`.

## Checks

- `npm install --package-lock-only --ignore-scripts` updated the lockfile with only the expected packages.
- `npm ci --ignore-scripts` installed 485 packages from the lockfile.
- OSV API queries for `glob@15.0.20`, `minimatch@11.0.31` and `path-scurry@4.1.8` returned no advisories.
- GitHub required checks run on the PR.
