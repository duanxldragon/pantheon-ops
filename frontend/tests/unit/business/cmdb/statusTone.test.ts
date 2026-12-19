import { describe, expect, it } from 'vitest';
import {
  deployTaskStatusTone,
  hostKeyStatusTone,
  hostStatusTone,
  reliabilityStatusTone,
} from '../../../../src/modules/business/cmdb/host/statusTone';

describe('CMDB host status tone mapping', () => {
  it('maps lifecycle statuses to shared Status tones', () => {
    expect(hostStatusTone('online')).toBe('success');
    expect(hostStatusTone('assigned')).toBe('info');
    expect(hostStatusTone('maintenance')).toBe('warning');
    expect(hostStatusTone('offline')).toBe('error');
    expect(hostStatusTone('pending')).toBe('pending');
    expect(hostStatusTone('retired')).toBe('neutral');
    expect(hostStatusTone('unknown')).toBe('neutral');
  });

  it('maps reliability, host key and deploy task states', () => {
    expect(reliabilityStatusTone('success')).toBe('success');
    expect(reliabilityStatusTone('warning')).toBe('warning');
    expect(reliabilityStatusTone('danger')).toBe('error');
    expect(reliabilityStatusTone('gray')).toBe('neutral');
    expect(hostKeyStatusTone(true)).toBe('success');
    expect(hostKeyStatusTone(false)).toBe('info');
    expect(deployTaskStatusTone('success')).toBe('success');
    expect(deployTaskStatusTone('running')).toBe('running');
    expect(deployTaskStatusTone('draft')).toBe('pending');
    expect(deployTaskStatusTone('failed')).toBe('error');
    expect(deployTaskStatusTone('paused')).toBe('warning');
    expect(deployTaskStatusTone('')).toBe('neutral');
  });
});
