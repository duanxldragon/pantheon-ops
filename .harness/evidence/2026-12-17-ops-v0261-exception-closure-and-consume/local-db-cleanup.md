# Local DB stale-menu cleanup evidence (sanitized)

Date: 2026-12-17
Task: `2026-12-17-ops-v0261-exception-closure-and-consume`
Scope: local development MySQL configured from `.env.local` (no credentials recorded here; no repository seed/route/migration changed)

## Root cause

The raw sidebar key `operations.k8s.pod.menu` seen in K8s smoke came from a stale local DB `system_menu` row left over from unmerged branch `codex/o06-k8s-workload`. Current `main` has no `/business/k8s/pod` route or menu seed for it.

## Read-only query before cleanup

Sanitized result from querying `system_menu` where `title_key = 'operations.k8s.pod.menu' OR path = '/business/k8s/pod'`:

| column                                   | value                     |
| ---------------------------------------- | ------------------------- |
| id                                       | `349`                     |
| path                                     | `/business/k8s/pod`       |
| module                                   | `business.k8s`            |
| title_key                                | `operations.k8s.pod.menu` |
| parent_id                                | `145`                     |
| child menu rows referencing parent 349   | `0`                       |
| `system_role_menu` links for menu_id 349 | `1`                       |

## Cleanup transaction (local DB only)

Sanitized SQL equivalent executed via local helper `.tmp/cleanup-stale-menu.mjs`:

```sql
START TRANSACTION;
DELETE FROM system_role_menu WHERE menu_id IN (349);
DELETE FROM system_menu WHERE id IN (349);
COMMIT;
```

## Read-only verification after cleanup

Sanitized counts:

```text
remaining system_menu rows with title_key='operations.k8s.pod.menu' OR path='/business/k8s/pod': 0
system_role_menu rows for menu_id 349: 0
```

No source code, seed, route, migration, or permission contract was added or modified for this key.
