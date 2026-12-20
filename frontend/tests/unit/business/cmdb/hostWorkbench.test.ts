import { describe, expect, it } from 'vitest';
import {
  commandResultVariant,
  historyKindKey,
  historyResultTone,
  inspectionStatusTone,
  inspectionSummaryKey,
} from '../../../../src/modules/business/cmdb/host/hostWorkbench';

describe('hostWorkbench helpers', () => {
  it('maps inspection statuses and tones', () => {
    expect(inspectionStatusTone('pass')).toBe('success');
    expect(inspectionStatusTone('warn')).toBe('warning');
    expect(inspectionStatusTone('fail')).toBe('error');
    expect(inspectionStatusTone('')).toBe('neutral');
  });

  it('maps history result tones', () => {
    expect(historyResultTone('success')).toBe('success');
    expect(historyResultTone('failed')).toBe('error');
    expect(historyResultTone('timeout')).toBe('warning');
    expect(historyResultTone('running')).toBe('pending');
    expect(historyResultTone('other')).toBe('neutral');
  });

  it('maps history kinds to stable i18n keys', () => {
    expect(historyKindKey({ category: 'command', kind: 'command.execute' })).toBe(
      'business.cmdb.history.kind.command',
    );
    expect(historyKindKey({ category: 'inspection', kind: 'inspection.run' })).toBe(
      'business.cmdb.history.kind.inspection',
    );
    expect(historyKindKey({ category: 'collection', kind: 'host.collect' })).toBe(
      'business.cmdb.history.kind.collection',
    );
    expect(historyKindKey({ category: 'remote', kind: 'webshell.session_created' })).toBe(
      'business.cmdb.history.kind.webshell',
    );
    expect(historyKindKey({ category: 'remote', kind: 'files.list' })).toBe(
      'business.cmdb.history.kind.files',
    );
    expect(historyKindKey({ category: 'remote', kind: 'security.host_key' })).toBe(
      'business.cmdb.history.kind.security',
    );
    expect(historyKindKey({ category: 'remote', kind: 'unknown' })).toBe(
      'business.cmdb.history.kind.unknown',
    );
  });

  it('maps inspection summary and command exit variants', () => {
    expect(inspectionSummaryKey({ overallStatus: 'pass' })).toBe(
      'business.cmdb.inspection.overall.pass',
    );
    expect(inspectionSummaryKey({ overallStatus: 'fail' })).toBe(
      'business.cmdb.inspection.overall.fail',
    );
    expect(commandResultVariant(0)).toBe('success');
    expect(commandResultVariant(7)).toBe('error');
  });
});
