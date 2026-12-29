import { describe, expect, it } from 'vitest';
import {
  effectiveEventStatus,
  eventStatusTone,
  type DispositionMap,
} from '../../../../src/modules/business/observability/alertCenterColumns';
import type { AlertEventRow } from '../../../../src/modules/business/observability/api';

const baseEvent: AlertEventRow = {
  id: 7,
  ruleId: 1,
  ruleName: 'HostCPU',
  severity: 'warning',
  status: 'firing',
  value: 91,
  firedAt: '2026-12-29T00:00:00Z',
  resourceType: 'host',
  resourceId: 42,
  resourceName: 'host-1',
  groupKey: 'host-group',
};

describe('alert close disposition', () => {
  it('treats backend closed status as terminal over local dispositions', () => {
    const dispositions: DispositionMap = {
      7: [{ action: 'acknowledged', at: '2026-12-29T00:01:00Z' }],
    };
    expect(effectiveEventStatus({ ...baseEvent, status: 'closed' }, dispositions)).toBe('closed');
    expect(eventStatusTone('closed')).toBe('neutral');
  });

  it('maps a locally recorded close action to closed', () => {
    const dispositions: DispositionMap = {
      7: [{ action: 'closed', note: 'duplicate', at: '2026-12-29T00:02:00Z' }],
    };
    expect(effectiveEventStatus(baseEvent, dispositions)).toBe('closed');
  });
});
