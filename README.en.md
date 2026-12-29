# Pantheon Ops

Chinese version: [README.md](./README.md)

Pantheon Ops is an operations business product built on [Pantheon Base](https://github.com/duanxldragon/pantheon-base). It uses a "complete Base snapshot + declarative business overlay" inheritance model: Base owns the platform layer, system domains, authentication, IAM, audit, shared UI and shell; Ops owns operations business domains, business assembly, business menus/permissions/i18n, branding and business acceptance.

## Version and Base Consumption

| Item                                         | Current value                                                                                                                                                                                                                          |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ops product version ([`VERSION`](./VERSION)) | `0.26.10`                                                                                                                                                                                                                              |
| Consumed official Base release               | `pantheon-base-v0.26.10` (release line `release/0.26`)                                                                                                                                                                                 |
| Consumed Base commit                         | `ffda334d1a9283b2b2f3c3342f2a0531b893cd58` (locked 2026-12-29)                                                                                                                                                                         |
| Lock file                                    | [`foundation-release.lock.json`](./foundation-release.lock.json) (`releaseVersion`, `baseCommit`, asset and shared-path SHA-256 are authoritative)                                                                                     |
| Base change history                          | [Base release notes index](https://github.com/duanxldragon/pantheon-base/blob/main/docs/release-notes/README.en.md) / [v0.26.10](https://github.com/duanxldragon/pantheon-base/blob/main/docs/release-notes/RELEASE_NOTES_v0.26.10.md) |
| Inheritance guide                            | [`docs/PROJECT_INHERITANCE.en.md`](./docs/PROJECT_INHERITANCE.en.md) (upgrade, rebuild, ownership and verification gates)                                                                                                              |

`VERSION` must match the numeric value of the lock file's `releaseVersion`. To upgrade Base, fetch and verify the official assets with `npm run fetch:base-release -- --release pantheon-base-vX.Y.Z`, then rebuild with `npm run rebuild:from-base`. Do not copy Base files by hand.

## Business Capabilities and Boundaries

The product is preparing for a pilot and has not passed pilot acceptance. The table describes source and runtime assembly, not acceptance of every capability on the current candidate.

| Area                 | Current implementation and notes                                                                                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CMDB                 | Hosts, groups, tags, status and references; host inventory, group matching and import/export related capabilities.                                                                 |
| BizScope             | Business domains, environments and resource binding; provides scope and environment context to other domains.                                                                      |
| Service              | Applications, services, service instances and lifecycle management; feeds instance links to deployments and K8s.                                                                   |
| Deploy               | Packages, task templates, deployment tasks, SSH execution, queue/lease/checkpoint, cancel, retry and rollback related capabilities.                                                |
| K8s                  | Cluster and namespace binding, workloads, image Releases, RBAC synchronization and change protection; the dedicated Helm module records releases only and does not install Charts. |
| Observability        | Prometheus/VM, Loki and Tempo provider queries, alerts and workspace maintenance related capabilities.                                                                             |
| FileDist             | File distribution tasks, storage and execution related capabilities; real transfers require separate acceptance on the target environment.                                         |
| CICD / ArgoCD        | ArgoCD provider and GitOps application integration; production webhooks follow the existing contract.                                                                              |
| ModuleGovernance     | Business module catalog, module enable/disable plans, integration switches and background task lifecycle governance.                                                               |
| OpsInit              | Ops overlay composition root: business module assembly, menu/permission/i18n seeds, branding and the operations workbench.                                                         |
| Credential / Secrets | Shared credential and business encryption-key capabilities reused by deployment, K8s, observability and other business modules.                                                    |

The dedicated Helm API registers, lists and deletes release records only. Chart install, upgrade, rollback and uninstall are not executed. New records always store `registered`; a requested runtime status is not saved as an execution result. Every response reports `status=registered` and compatible `effectiveStatus=registered`; `storedStatus` preserves the original source value without rewriting historical database rows. Deleting a registration does not uninstall cluster resources.

## Branding and Login Experience

Ops configures its own product brand through its business startup seeds without editing shared Base source:

- `site.name` is set to `Pantheon Ops`, and `site.logo` is set to `/brand/pantheon-ops.svg` (asset at `frontend/public/brand/pantheon-ops.svg`, declared in `business-overlay.json`).
- Login copy, feature highlights, footer and application name are overridden in all five locales (`zh-CN`, `en-US`, `ja-JP`, `ko-KR`, `fr-FR`) by `business.opsinit` startup i18n seeds with Ops operations copy.
- After sign-in, the top-left brand mark reads `site.logo` and the product name reads `site.name`, so the Base mark is no longer shown.
- Seeds replace a row only when it is missing or still equals the Base built-in default; operator customizations of brand settings or copy are preserved. Base exposes `i18n.ReloadDefaultCache()` and `i18n.BuiltinLocaleValue()` to support this flow.

## Architecture and Inheritance

- Base owns: `platform`, `system/*`, `auth/*`, shared frontend/backend, generators and product-level engineering configuration.
- Ops owns: `business/*` modules, business smoke tests, business designs, brand assets and repository governance files.
- [`business-overlay.json`](./business-overlay.json) is the single machine-readable Ops asset manifest. The rebuilder produces the complete tree from locked official Base assets and injects Ops business files.
- Shared capabilities or generic issues are fixed in Base and published as an official release first; Ops then locks, rebuilds and verifies. Ops does not maintain copies of shared Base source.
- For compatibility, read the inherited `docs/contracts/*` in the locked snapshot; sibling Base HEAD is evolution reference only.

## Tech Stack and Environment

- Backend: Go `1.26.12`, Gin, GORM, Casbin, MySQL 8, Redis 7.
- Frontend: React 19, TypeScript, Vite, Arco Design, Zustand, i18next.
- Keep credentials and local environment variables in a `.gitignore`d file (for example `.env.local`) or system environment. Never commit or print plaintext passwords, tokens or keys. See [`.env.example`](./.env.example) and the Base [deployment guide](https://github.com/duanxldragon/pantheon-base/blob/main/docs/DEPLOYMENT_GUIDE.en.md) for variable names.

## Quick Start

Prerequisites: available MySQL and Redis, with `PANTHEON_DSN`, `PANTHEON_REDIS_ADDR` and other variables set (see `.env.example` for the full list; do not use example passwords).

```bash
# 1. Install dependencies
cd frontend && npm install && cd ..

# 2. Start the backend (from backend/)
cd backend
go run ./cmd/server

# 3. In another terminal, start the frontend (from frontend/)
cd frontend
npm run dev
```

Production-like environments use versioned migrations and runtime seeds. Whether local development enables `PANTHEON_AUTO_MIGRATE=true` follows the current environment convention. After startup, sign in to the frontend with an administrator account; set the initial administrator password through environment variables, not example values.

## Verification and Gates

Run from the repository root:

```bash
# Inheritance and overlay checks
npm run check:business-overlay
npm run check:shared-drift
npm run check:shared-design-contract
npm run check:inheritance-contract

# Business foundation gates
npm run check:business-foundation

# Docs and task packet checks
npm run check:docs-frontmatter
npm run check:task-packet
npm run check:harness-encoding
```

Backend and frontend checks:

```bash
cd backend
go test ./...
# Full CGO race acceptance runs in an isolated environment as required by the task:
# go test -race ./...

cd frontend
npm run type-check
npm run lint
npm run test:unit
npm run build
```

Business changes need their package tests, smoke suites and full CGO race checks. Compilation does not replace real external environment, provider or user-flow acceptance. The repository also provides `npm run verify:slice` for task-slice automated verification.

## Current Plan and Docs

- [Document index](./docs/README.en.md): business designs, inheritance and acceptance entry points.
- [Inheritance guide](./docs/PROJECT_INHERITANCE.en.md): version field rules, upgrade flow, business migrations and ownership.
- [Business functional design](./docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md): capability matrix and boundaries.
- [Business QA acceptance plan](./docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md) and [test plan](./docs/designs/BUSINESS_TEST_PLAN.md): acceptance scenarios and verification sets.
- [Current task status](./.harness/STATUS.md) and [archive index](./.harness/ARCHIVE.md): task status and historical evidence.
- [AGENTS.md](./AGENTS.md): collaboration and verification rules.

Shared capability changes belong in [pantheon-base](https://github.com/duanxldragon/pantheon-base). See [LICENSE](./LICENSE).
