# Pantheon Base v0.26.7 Release Notes

Release date: 2026-12-25

Pantheon Base v0.26.7 is a documentation and shared i18n patch release. It aligns current-facing documentation with the v0.26.6 baseline, fills missing shared translation keys and adds small i18n helpers used by business overlays during startup seeding.

## Highlights

- Sync `README.md`, `README.en.md`, `docs/README.md`, `docs/README.en.md` and `.harness/STATUS.md` with the v0.26.5/v0.26.6 release facts and the route-scoped request-limit capability.
- Add the missing shared keys `common.empty`, `common.error` and `common.skipToContent` to all five locale resources and regenerate `builtin_locale_resources.json`.
- Add `i18n.ReloadDefaultCache()` so business overlays can refresh the process language-pack cache after startup i18n seeding.
- Add `i18n.BuiltinLocaleValue()` so overlays can detect untouched built-in translation rows while preserving operator customizations.
- No database migration, business API, permission, menu or audit contract changes.

## Consumer Impact

`pantheon-ops` must lock and rebuild from the official `pantheon-base-v0.26.7` Foundation assets before consuming this release. Consumer-owned business overlay, permissions, menus, audit and business i18n entries remain consumer-owned.

## Upgrade Notes

- Run `npm run fetch:base-release -- --release pantheon-base-v0.26.7` and `npm run rebuild:from-base` in the consumer repository.
- No database migration is required.
- Keep consumer-owned business overlay, permission, menu, audit and i18n entries unchanged.
