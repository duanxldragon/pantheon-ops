# Pantheon Base v0.21.1

Pantheon Base v0.21.1 ships shared sidebar submenu expansion, keyboard navigation, direct-landing single-focus highlight, and visibility boundary fixes (`2026-12-08-base-sidebar-submenu-expansion-and-focus`), together with zero-issue SonarCloud remediation, `verify:slice` / `release:tag-and-dispatch` Harness automation, and multi-tab `SearchToolbar` smoke readiness hardening.

## Highlights

- **Shared Sidebar Submenu Expansion & Focus (`2026-12-08-base-sidebar-submenu-expansion-and-focus`)**:
  - Auto-expands routable parent submenus (`type: 'C'` with visible children, such as `业务域` and `服务目录`) on direct landing or `MenuNode.activeMenu` match across all submenu groups, rendering a single active visual indicator (`.app-shell__submenu--self-selected` + `aria-current="page"`).
  - Eliminates nested `<button>` `Enter` keydown double-toggle snap-shut, adds `Space`, `ArrowRight`, and `ArrowLeft` keyboard submenu navigation, and removes duplicate leaf `navigate()` history pushes so a single browser Back returns cleanly.
  - Integrates `isPathAccessible` (plan entitlement + RBAC `pagePermission`) so unauthorized parents fall back to their first authorized visible child, authorized zero-child routable parents degrade to clean leaf items without chevrons, and empty `type: 'M'` directories are hidden.
- **Zero-Issue SonarCloud & Smoke Stability**:
  - Cleared all 3 SonarCloud code smells in `LayoutSideMenu.tsx` (`typescript:S1871`), `useLayoutMenu.tsx` (`typescript:S6606`), and `useLayoutMenu.test.tsx` (`typescript:S5906`).
  - Hardened `shell-visual-contract.spec.ts` `SearchToolbar` readiness check under keep-alive multi-tab DOM caching so lazy-loaded routes wait for the active visible toolbar control.

## Upgrade Notes

- Consumers (`pantheon-ops`) upgrade via `npm run fetch:base-release -- --release pantheon-base-v0.21.1` and `npm run rebuild:from-base`.
- No database migration or breaking API/permission contract changes.

## Delivery Evidence

- [2026-12-08-base-sidebar-submenu-expansion-and-focus](https://github.com/duanxldragon/pantheon-base/blob/main/.harness/evidence/2026-12-08-base-sidebar-submenu-expansion-and-focus/summary.md)
