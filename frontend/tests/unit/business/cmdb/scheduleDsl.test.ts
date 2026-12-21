import { describe, expect, it } from 'vitest';
import {
  filterScriptParamsForValues,
  normalizeCronExpression,
  normalizeSchedulePreview,
  normalizeScheduleRow,
  normalizeScheduleRun,
  SCHEDULE_MAX_HOSTS,
  scheduleEnabledTone,
  scheduleRunStatusTone,
  scriptAllowedForSchedule,
  validateScheduleDraft,
} from '../../../../src/modules/business/cmdb/schedule/scheduleDsl';

describe('CMDB schedule DSL', () => {
  it('normalizes cron expressions and schedule rows/runs', () => {
    expect(normalizeCronExpression('  */5   * * *  * ')).toBe('*/5 * * * *');
    const row = normalizeScheduleRow({
      id: 3,
      name: 'Daily',
      description: 'desc',
      scriptId: 8,
      scriptKey: 'uptime',
      scriptName: 'Uptime',
      scriptKind: 'inspection',
      scriptBuiltin: true,
      hostIds: [10, '11', 0, -1, 'bad'] as unknown as number[],
      params: { path: '/', count: 2, enabled: true, ignored: { nested: true } },
      cronExpr: '0 9 * * *',
      timezone: 'Asia/Shanghai',
      enabled: true,
      lastRunId: 7,
      nextFireAt: '2026-12-22T01:00:00Z',
      lastRunStatus: 'partial',
    });
    expect(row).toMatchObject({
      id: 3,
      scriptKind: 'inspection',
      scriptBuiltin: true,
      hostIds: [10, 11],
      params: { path: '/', count: 2, enabled: true },
      enabled: true,
      lastRunId: 7,
      nextFireAt: '2026-12-22T01:00:00Z',
      lastRunStatus: 'partial',
    });
    const run = normalizeScheduleRun({
      id: 1,
      jobId: 3,
      triggerSource: 'cron',
      status: 'bogus',
      hostCount: 2,
      hostResults: [{ hostId: 10, result: 'success', durationMs: 12, exitCode: 0, recordId: 9 }],
      startedAt: '2026-12-21T10:00:00Z',
    });
    expect(run.status).toBe('failed');
    expect(run.hostResults[0]).toMatchObject({
      hostId: 10,
      result: 'success',
      durationMs: 12,
      exitCode: 0,
      recordId: 9,
    });
    expect(
      normalizeSchedulePreview({
        cronExpr: '0 9 * * *',
        timezone: 'UTC',
        nextFireAt: ['2026-12-21T09:00:00Z'],
      }),
    ).toEqual({
      cronExpr: '0 9 * * *',
      timezone: 'UTC',
      nextFireAt: ['2026-12-21T09:00:00Z'],
    });
  });

  it('drops stale parameter snapshot keys removed from the script schema', () => {
    expect(
      filterScriptParamsForValues(
        [{ key: 'path', type: 'string' }],
        { path: '/var', removed: 'stale' },
      ),
    ).toEqual({ path: '/var' });
  });

  it('maps status tones and script execution permissions', () => {
    expect(scheduleEnabledTone(true)).toBe('success');
    expect(scheduleEnabledTone(false)).toBe('neutral');
    expect(scheduleRunStatusTone('success')).toBe('success');
    expect(scheduleRunStatusTone('partial')).toBe('warning');
    expect(scheduleRunStatusTone('failed')).toBe('error');
    expect(scheduleRunStatusTone('running')).toBe('pending');
    expect(scheduleRunStatusTone('unknown')).toBe('neutral');

    expect(
      scriptAllowedForSchedule({ kind: 'command', builtin: true, status: 'active' }, true, false),
    ).toBe(true);
    expect(
      scriptAllowedForSchedule({ kind: 'command', builtin: true, status: 'active' }, false, true),
    ).toBe(false);
    expect(
      scriptAllowedForSchedule({ kind: 'inspection', builtin: true, status: 'active' }, false, true),
    ).toBe(true);
    expect(
      scriptAllowedForSchedule(
        { kind: 'inspection', builtin: false, status: 'active' },
        false,
        true,
      ),
    ).toBe(false);
    expect(
      scriptAllowedForSchedule(
        { kind: 'inspection', builtin: false, status: 'active' },
        true,
        true,
      ),
    ).toBe(true);
    expect(
      scriptAllowedForSchedule({ kind: 'command', builtin: true, status: 'disabled' }, true, true),
    ).toBe(false);
  });

  it('validates draft fields and host bounds with stable error keys', () => {
    const base = {
      name: 'Daily check',
      description: 'desc',
      scriptId: 1,
      hostIds: [10, 11],
      cronExpr: '*/5 * * * *',
      timezone: 'UTC',
    };
    expect(validateScheduleDraft(base)).toBeNull();
    expect(validateScheduleDraft({ ...base, name: '   ' })).toBe(
      'business.cmdb.schedule.nameRequired',
    );
    expect(validateScheduleDraft({ ...base, name: 'a'.repeat(101) })).toBe(
      'business.cmdb.schedule.nameTooLong',
    );
    expect(validateScheduleDraft({ ...base, description: 'a'.repeat(501) })).toBe(
      'business.cmdb.schedule.descriptionTooLong',
    );
    expect(validateScheduleDraft({ ...base, scriptId: 0 })).toBe(
      'business.cmdb.schedule.scriptRequired',
    );
    expect(validateScheduleDraft({ ...base, hostIds: [] })).toBe(
      'business.cmdb.schedule.hostsRequired',
    );
    expect(
      validateScheduleDraft({
        ...base,
        hostIds: Array.from({ length: SCHEDULE_MAX_HOSTS + 1 }, (_, index) => index + 1),
      }),
    ).toBe('business.cmdb.schedule.tooManyHosts');
    expect(validateScheduleDraft({ ...base, hostIds: [10, 10] })).toBe(
      'business.cmdb.schedule.invalidHost',
    );
    expect(validateScheduleDraft({ ...base, hostIds: [0] })).toBe(
      'business.cmdb.schedule.invalidHost',
    );
    expect(validateScheduleDraft({ ...base, cronExpr: '* * * *' })).toBe(
      'business.cmdb.schedule.cronInvalid',
    );
    expect(validateScheduleDraft({ ...base, timezone: 'UTC\nbad' })).toBe(
      'business.cmdb.schedule.timezoneInvalid',
    );
  });
});
