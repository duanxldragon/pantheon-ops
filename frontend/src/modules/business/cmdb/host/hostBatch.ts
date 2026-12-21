import type { StatusTone } from '../../../../components';
import type {
  HostBatchCommandHostResult,
  HostBatchInspectionHostResult,
} from './api';
import {
  historyResultTone,
  inspectionSummaryKey,
  inspectionStatusTone,
} from './hostWorkbench';

export const BATCH_MAX_HOSTS = 20;
export const BATCH_DEFAULT_TIMEOUT_SECONDS = 30;
export const BATCH_MAX_TIMEOUT_SECONDS = 60;
// Backend batch routes allow up to 11 minutes (20 hosts, worker=2, 60s ceiling).
// Add a small response buffer so a server-side timeout response wins the race.
export const BATCH_REQUEST_TIMEOUT_MS = 11 * 60 * 1000 + 5_000;

export interface BatchHostTarget {
  id: number;
  hostname: string;
}

export function normalizeBatchTimeoutSeconds(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) {
    return BATCH_DEFAULT_TIMEOUT_SECONDS;
  }
  return Math.min(BATCH_MAX_TIMEOUT_SECONDS, Math.max(1, Math.round(value)));
}

export function batchCommandTone(result: string): StatusTone {
  return historyResultTone(result);
}

export function batchCommandLabelKey(result: string): string {
  return `business.cmdb.history.result.${result || 'failed'}`;
}

export function batchInspectionTone(item: HostBatchInspectionHostResult): StatusTone {
  if (item.result !== 'success') {
    return historyResultTone(item.result);
  }
  return inspectionStatusTone(item.overallStatus);
}

export function batchInspectionLabelKey(item: HostBatchInspectionHostResult): string {
  if (item.result !== 'success') {
    return `business.cmdb.history.result.${item.result || 'failed'}`;
  }
  return inspectionSummaryKey({ overallStatus: item.overallStatus || '' });
}

export function batchCommandHasOutput(item: HostBatchCommandHostResult): boolean {
  return Boolean(item.stdout || item.stderr || item.errorKey);
}
