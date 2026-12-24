import { describe, expect, it } from 'vitest';
import {
  BATCH_DEFAULT_TIMEOUT_SECONDS,
  BATCH_MAX_TIMEOUT_SECONDS,
  batchCommandHasOutput,
  batchCommandLabelKey,
  batchCommandTone,
  batchInspectionLabelKey,
  batchInspectionTone,
  normalizeBatchTimeoutSeconds,
} from '../../../../src/modules/business/cmdb/host/hostBatch';
import type { HostBatchInspectionHostResult } from '../../../../src/modules/business/cmdb/host/api';

describe('hostBatch helpers', () => {
  it('normalizes batch timeout input into 1..60 seconds', () => {
    expect(normalizeBatchTimeoutSeconds(undefined)).toBe(BATCH_DEFAULT_TIMEOUT_SECONDS);
    expect(normalizeBatchTimeoutSeconds(Number.NaN)).toBe(BATCH_DEFAULT_TIMEOUT_SECONDS);
    expect(normalizeBatchTimeoutSeconds(0)).toBe(1);
    expect(normalizeBatchTimeoutSeconds(-5)).toBe(1);
    expect(normalizeBatchTimeoutSeconds(12.6)).toBe(13);
    expect(normalizeBatchTimeoutSeconds(999)).toBe(BATCH_MAX_TIMEOUT_SECONDS);
  });

  it('maps batch command results to stable tones and label keys', () => {
    expect(batchCommandTone('success')).toBe('success');
    expect(batchCommandTone('failed')).toBe('error');
    expect(batchCommandTone('timeout')).toBe('warning');
    expect(batchCommandTone('cancelled')).toBe('warning');
    expect(batchCommandTone('rejected')).toBe('warning');
    expect(batchCommandLabelKey('success')).toBe('business.cmdb.history.result.success');
    expect(batchCommandLabelKey('failed')).toBe('business.cmdb.history.result.failed');
  });

  it('maps batch inspection outcomes to overall status or failure tone', () => {
    const success = {
      hostId: 1,
      result: 'success',
      overallStatus: 'warn',
      checkCount: 5,
      passCount: 3,
      warnCount: 2,
      failCount: 0,
      unknownCount: 0,
      durationMs: 12,
      checks: [],
    } satisfies HostBatchInspectionHostResult;
    expect(batchInspectionTone(success)).toBe('warning');
    expect(batchInspectionLabelKey(success)).toBe('business.cmdb.inspection.overall.warn');

    const unsupported = { ...success, result: 'rejected', overallStatus: '' };
    expect(batchInspectionTone(unsupported)).toBe('warning');
    expect(batchInspectionLabelKey(unsupported)).toBe('business.cmdb.history.result.rejected');

    const failed = { ...success, result: 'failed', overallStatus: '' };
    expect(batchInspectionTone(failed)).toBe('error');
    expect(batchInspectionLabelKey(failed)).toBe('business.cmdb.history.result.failed');
  });

  it('detects when a batch command row has inspectable output', () => {
    expect(batchCommandHasOutput({ hostId: 1, result: 'success', stdout: 'ok', stderr: '' } as never)).toBe(true);
    expect(batchCommandHasOutput({ hostId: 1, result: 'failed', stdout: '', stderr: '', errorKey: 'business.cmdb.remote.timeout' } as never)).toBe(true);
    expect(batchCommandHasOutput({ hostId: 1, result: 'failed', stdout: '', stderr: '' } as never)).toBe(false);
  });
});
