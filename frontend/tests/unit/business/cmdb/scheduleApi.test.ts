import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequest = vi.fn();

vi.mock('../../../../src/api/request', () => ({
  apiRequest: (...args: unknown[]) => apiRequest(...args),
}));

import {
  createSchedule,
  deleteSchedule,
  getScheduleDetail,
  getScheduleList,
  listScheduleRuns,
  previewSchedule,
  runScheduleNow,
  setScheduleEnabled,
  updateSchedule,
} from '../../../../src/modules/business/cmdb/schedule/api';
import {
  SCHEDULE_PREVIEW_TIMEOUT_MS,
  SCHEDULE_RUN_TIMEOUT_MS,
  type SchedulePayload,
} from '../../../../src/modules/business/cmdb/schedule/scheduleDsl';

const payload: SchedulePayload = {
  name: 'Daily uptime',
  description: 'check uptime',
  scriptId: 1,
  hostIds: [10, 11],
  params: {},
  cronExpr: '*/5 * * * *',
  timezone: 'UTC',
  enabled: true,
};

describe('CMDB schedule API', () => {
  beforeEach(() => {
    apiRequest.mockReset();
    apiRequest.mockResolvedValue([]);
  });

  it('lists/normalizes schedules, details, and bounded run history', async () => {
    const controller = new AbortController();
    apiRequest.mockResolvedValueOnce([
      {
        id: 4,
        name: 'Daily',
        scriptId: 1,
        scriptKey: 'uptime',
        scriptKind: 'command',
        hostIds: [10],
        cronExpr: '0 9 * * *',
        timezone: 'Asia/Shanghai',
        enabled: true,
      },
    ]);
    const rows = await getScheduleList(
      { keyword: 'daily', enabled: 'true', scriptKind: 'command' },
      controller.signal,
    );
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/schedules',
      method: 'get',
      params: { keyword: 'daily', enabled: 'true', scriptKind: 'command' },
      signal: controller.signal,
      timeout: expect.any(Number),
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: 4,
      scriptKind: 'command',
      hostIds: [10],
      enabled: true,
      timezone: 'Asia/Shanghai',
    });

    apiRequest.mockResolvedValueOnce({ id: 4, name: 'Daily', scriptId: 1 });
    const detail = await getScheduleDetail(4);
    expect(detail.id).toBe(4);
    expect(apiRequest).toHaveBeenLastCalledWith(
      expect.objectContaining({
        url: '/business/cmdb/schedules/4',
        method: 'get',
        timeout: expect.any(Number),
      }),
    );

    apiRequest.mockResolvedValueOnce([
      {
        id: 9,
        jobId: 4,
        status: 'partial',
        hostResults: [{ hostId: 10, result: 'success', durationMs: 3 }],
      },
    ]);
    const runs = await listScheduleRuns(4, 20, controller.signal);
    expect(apiRequest).toHaveBeenLastCalledWith(
      expect.objectContaining({
        url: '/business/cmdb/schedules/4/runs',
        method: 'get',
        params: { limit: 20 },
        signal: controller.signal,
      }),
    );
    expect(runs[0]).toMatchObject({ id: 9, status: 'partial' });
    expect(runs[0].hostResults[0].hostId).toBe(10);
  });

  it('calls CRUD, state, and preview endpoints with normalized payloads', async () => {
    apiRequest.mockResolvedValueOnce({ cronExpr: '0 9 * * *', timezone: 'UTC', nextFireAt: [] });
    const preview = await previewSchedule({ cronExpr: '0 9 * * *', timezone: 'UTC' });
    expect(preview.cronExpr).toBe('0 9 * * *');
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/schedules/preview',
      method: 'post',
      data: { cronExpr: '0 9 * * *', timezone: 'UTC' },
      signal: undefined,
      timeout: SCHEDULE_PREVIEW_TIMEOUT_MS,
      skipErrorMessage: true,
    });

    await createSchedule(payload);
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/schedules',
      method: 'post',
      data: payload,
      skipErrorMessage: true,
    });

    await updateSchedule(4, payload);
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/schedules/4',
      method: 'put',
      data: payload,
      skipErrorMessage: true,
    });

    await setScheduleEnabled(4, false);
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/schedules/4/state',
      method: 'patch',
      data: { enabled: false },
      skipErrorMessage: true,
    });

    await deleteSchedule(4);
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/schedules/4',
      method: 'delete',
    });
  });

  it('runs immediately with an 11-minute request timeout and abort signal', async () => {
    const controller = new AbortController();
    apiRequest.mockResolvedValueOnce({ id: 12, jobId: 4, status: 'success', hostResults: [] });
    const run = await runScheduleNow(4, controller.signal);
    expect(SCHEDULE_RUN_TIMEOUT_MS).toBeGreaterThan(10 * 60_000);
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/schedules/4/run',
      method: 'post',
      signal: controller.signal,
      timeout: SCHEDULE_RUN_TIMEOUT_MS,
      skipErrorMessage: true,
    });
    expect(run.id).toBe(12);
  });
});
