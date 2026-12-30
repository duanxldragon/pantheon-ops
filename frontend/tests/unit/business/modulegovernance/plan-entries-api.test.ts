import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('../../../../src/api/request', () => ({
  apiRequest: mocks.apiRequest,
}));

import { getModulePlanEntries } from '@/modules/business/modulegovernance/api';

describe('getModulePlanEntries API client', () => {
  beforeEach(() => {
    mocks.apiRequest.mockReset();
  });

  it('reads diagnostics planEntries and normalizes arrays and numeric fields safely', async () => {
    mocks.apiRequest.mockResolvedValue({
      planEntries: [
        {
          moduleId: 'business.cmdb',
          desiredState: 'enabled',
          runtimeState: 'active',
          entryMounted: true,
          dependents: ['business.deploy'],
          runningTasks: ['cmdb-schedule-scheduler'],
          inFlightTaskCount: 1,
          blockReasons: ['required_by:business.deploy'],
          safeStopReady: false,
        },
        {
          moduleId: 'business.cicd',
          desiredState: 'disabled',
          runtimeState: 'disabled',
          entryMounted: false,
          dependents: undefined,
          runningTasks: null,
          blockReasons: undefined,
          safeStopReady: true,
        },
      ],
    });
    const rows = await getModulePlanEntries();
    expect(mocks.apiRequest).toHaveBeenCalledWith(expect.objectContaining({
      url: '/business/module-governance/diagnostics',
      method: 'get',
    }));
    expect(rows).toHaveLength(2);
    expect(rows[0].dependents).toEqual(['business.deploy']);
    expect(rows[0].inFlightTaskCount).toBe(1);
    expect(rows[1].dependents).toEqual([]);
    expect(rows[1].runningTasks).toEqual([]);
    expect(rows[1].blockReasons).toEqual([]);
  });

  it('returns empty list when planEntries field is absent or malformed', async () => {
    mocks.apiRequest.mockResolvedValue({ modules: [] });
    await expect(getModulePlanEntries()).resolves.toEqual([]);
  });
});
