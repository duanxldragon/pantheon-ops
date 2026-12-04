import type { OverviewResp } from './api';

// The compat tenant mode returns `plans: null` and `items: null` instead of
// empty arrays. The overview renders those collections directly, so normalize
// the transport shape before it reaches component state.
export function normalizeOverview(resp: OverviewResp | null | undefined): OverviewResp {
  return {
    ...resp,
    totals: resp?.totals ?? { members: 0, roles: 0, depts: 0 },
    plans: resp?.plans ?? [],
    items: resp?.items ?? [],
    total: resp?.total ?? 0,
    page: resp?.page ?? 1,
    size: resp?.size ?? 10,
  };
}
