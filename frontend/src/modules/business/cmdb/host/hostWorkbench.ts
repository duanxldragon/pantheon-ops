import type { StatusTone } from '../../../../components';
import type { HostInspectionRun, HostOperationHistoryItem } from './api';

export function inspectionStatusTone(status?: string): StatusTone {
  switch ((status || '').toLowerCase()) {
    case 'pass':
      return 'success';
    case 'warn':
      return 'warning';
    case 'fail':
      return 'error';
    default:
      return 'neutral';
  }
}

export function historyResultTone(result?: string): StatusTone {
  switch ((result || '').toLowerCase()) {
    case 'success':
      return 'success';
    case 'failed':
      return 'error';
    case 'timeout':
      return 'warning';
    case 'rejected':
    case 'cancelled':
      return 'warning';
    case 'running':
      return 'pending';
    default:
      return 'neutral';
  }
}

export function historyKindKey(item: Pick<HostOperationHistoryItem, 'category' | 'kind'>): string {
  switch (item.category) {
    case 'command':
      return 'business.cmdb.history.kind.command';
    case 'inspection':
      return 'business.cmdb.history.kind.inspection';
    case 'collection':
      return 'business.cmdb.history.kind.collection';
    default:
      break;
  }
  const kind = item.kind || '';
  if (kind.startsWith('webshell.')) {
    return 'business.cmdb.history.kind.webshell';
  }
  if (kind.startsWith('files.')) {
    return 'business.cmdb.history.kind.files';
  }
  if (kind === 'security.host_key') {
    return 'business.cmdb.history.kind.security';
  }
  return 'business.cmdb.history.kind.unknown';
}

export function inspectionSummaryKey(run: Pick<HostInspectionRun, 'overallStatus'>): string {
  switch ((run.overallStatus || '').toLowerCase()) {
    case 'pass':
      return 'business.cmdb.inspection.overall.pass';
    case 'warn':
      return 'business.cmdb.inspection.overall.warn';
    case 'fail':
      return 'business.cmdb.inspection.overall.fail';
    default:
      return 'business.cmdb.inspection.overall.unknown';
  }
}

export function commandResultVariant(exitCode: number): 'success' | 'error' {
  return exitCode === 0 ? 'success' : 'error';
}
