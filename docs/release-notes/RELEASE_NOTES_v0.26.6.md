# Pantheon Base v0.26.6 Release Notes

Release date: 2026-12-24

Pantheon Base v0.26.6 is a dependency maintenance patch release packaging the dependency updates already merged on main after v0.26.5. It contains no application behavior changes.

## Highlights

- Root dev tooling updates: `playwright` 1.66.1 and `prettier` 3.10.3.
- Frontend dependency updates: `@arco-design/web-react` 2.66.20, `@codemirror/lang-yaml` 6.1.4, `i18next` 27.2.13, `react-router-dom` 7.18.8, `@playwright/test` 1.66.1, `@types/react` 19.3.4, `eslint` 10.17.0, `jsdom` 31.3.0, `prettier` 3.10.3, `typescript-eslint` 8.76.0 and `vite` 8.4.4.
- GitHub Actions updates: `github/codeql-action` 4.39.7 and `SonarSource/sonarqube-scan-action` 9.0.0.
- No business API, database migration, permission, menu, audit or i18n contract changes.

## Consumer Impact

`pantheon-ops` must lock and rebuild from the official `pantheon-base-v0.26.6` Foundation assets before consuming this release. Business overlay, permissions, menus, audit and i18n entries remain consumer-owned and unchanged.

## Upgrade Notes

- Run `npm run fetch:base-release -- --release pantheon-base-v0.26.6` and `npm run rebuild:from-base` in the consumer repository.
- No database migration is required.
- Keep consumer-owned business overlay, permission, menu, audit and i18n entries unchanged.
