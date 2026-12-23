import { describe, expect, it } from 'vitest';
import {
  AGENT_REPORT_STALE_MS,
  agentHealth,
  agentHealthLabelKey,
  agentHostStatusLabelKey,
  agentStatusLabelKey,
  agentStatusTone,
  normalizeAgentRow,
  validateAgentDraft,
} from '../../../../src/modules/business/cmdb/agent/agentDsl';

describe('CMDB agent DSL', () => {
  it('normalizes agent rows with safe defaults', () => {
    const row = normalizeAgentRow({
      id: 7,
      name: 'agent-one',
      hostId: 11,
      hostName: 'web-01',
      hostIp: '10.60.0.11',
      status: ' DISABLED ',
      tokenHint: 'pantheon_ca_abcd...wxyz',
      reportCount: 3,
      lastReportAt: '2026-12-21T10:00:00Z',
      token: 'plaintext-once',
    });
    expect(row).toMatchObject({
      id: 7,
      name: 'agent-one',
      hostId: 11,
      hostName: 'web-01',
      status: 'disabled',
      reportCount: 3,
      tokenHint: 'pantheon_ca_abcd...wxyz',
      token: 'plaintext-once',
    });
    expect(normalizeAgentRow({ status: 'unexpected' }).status).toBe('active');
    expect(normalizeAgentRow({ reportCount: '3' as unknown as number }).reportCount).toBe(3);
  });

  it('derives report health from status and the 10-minute freshness window', () => {
    const now = Date.parse('2026-12-21T10:10:00Z');
    expect(agentHealth({ status: 'active', lastReportAt: '2026-12-21T10:00:00Z' }, now)).toEqual({
      level: 'online',
      tone: 'success',
    });
    expect(
      agentHealth(
        {
          status: 'active',
          lastReportAt: new Date(now - AGENT_REPORT_STALE_MS - 1000).toISOString(),
        },
        now,
      ),
    ).toEqual({ level: 'stale', tone: 'warning' });
    expect(agentHealth({ status: 'active', lastReportAt: '' }, now)).toEqual({
      level: 'never',
      tone: 'neutral',
    });
    expect(agentHealth({ status: 'active', lastReportAt: 'not-a-date' }, now)).toEqual({
      level: 'never',
      tone: 'neutral',
    });
    expect(agentHealth({ status: 'disabled', lastReportAt: '2026-12-21T10:00:00Z' }, now)).toEqual({
      level: 'disabled',
      tone: 'neutral',
    });
  });

  it('maps label keys and tones for status and health', () => {
    expect(agentStatusTone('active')).toBe('success');
    expect(agentStatusTone('disabled')).toBe('neutral');
    expect(agentStatusLabelKey('active')).toBe('business.cmdb.agent.status.active');
    expect(agentStatusLabelKey('disabled')).toBe('business.cmdb.agent.status.disabled');
    expect(agentHealthLabelKey('online')).toBe('business.cmdb.agent.health.online');
    expect(agentHealthLabelKey('stale')).toBe('business.cmdb.agent.health.stale');
    expect(agentHealthLabelKey('never')).toBe('business.cmdb.agent.health.never');
    expect(agentHealthLabelKey('disabled')).toBe('business.cmdb.agent.health.disabled');
    expect(agentHostStatusLabelKey('online')).toBe('business.cmdb.host.status.online');
    expect(agentHostStatusLabelKey('unknown')).toBe('business.cmdb.host.reliability.unknown');
  });

  it('validates agent drafts with stable error keys', () => {
    const base = { name: 'agent-one', hostId: 11 };
    expect(validateAgentDraft(base)).toBeNull();
    expect(validateAgentDraft({ ...base, name: '   ' })).toBe(
      'business.cmdb.agent.nameRequired',
    );
    expect(validateAgentDraft({ ...base, name: 'bad\nname' })).toBe(
      'business.cmdb.agent.nameInvalid',
    );
    expect(validateAgentDraft({ ...base, name: 'a'.repeat(101) })).toBe(
      'business.cmdb.agent.nameTooLong',
    );
    expect(validateAgentDraft({ ...base, hostId: 0 })).toBe(
      'business.cmdb.agent.hostRequired',
    );
    expect(validateAgentDraft({ ...base, hostId: undefined })).toBe(
      'business.cmdb.agent.hostRequired',
    );
  });
});
