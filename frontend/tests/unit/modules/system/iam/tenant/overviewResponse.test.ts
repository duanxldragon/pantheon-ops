import { describe, expect, it } from 'vitest';
import { normalizeOverview } from '../../../../../../src/modules/system/iam/tenant/overviewResponse';

describe('normalizeOverview', () => {
  it('turns the compat tenant-mode null collections into safe defaults', () => {
    const overview = normalizeOverview({
      totals: undefined,
      plans: null,
      items: null,
      total: undefined,
      page: undefined,
      size: undefined,
    } as never);

    expect(overview.plans).toEqual([]);
    expect(overview.items).toEqual([]);
    expect(overview.totals).toEqual({ members: 0, roles: 0, depts: 0 });
    expect(overview.total).toBe(0);
    expect(overview.page).toBe(1);
    expect(overview.size).toBe(10);
  });

  it('keeps a populated overview unchanged', () => {
    const payload = {
      totals: { members: 2, roles: 3, depts: 4 },
      plans: [{ plan: 'free', name: 'Free', known: true, tenantCount: 1, quota: {} }],
      items: [{ tenantId: 1, code: 't', name: 'Tenant' }],
      total: 1,
      page: 1,
      size: 10,
    } as never;

    expect(normalizeOverview(payload)).toMatchObject(payload);
  });
});
