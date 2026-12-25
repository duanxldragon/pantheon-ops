import type { StatusTone } from '../../../../components';

export const AGENT_REPORT_STALE_MS = 10 * 60 * 1000;
export const AGENT_LIST_TIMEOUT_MS = 15_000;
export const AGENT_NAME_MAX_LENGTH = 100;

export type AgentStatus = 'active' | 'disabled';
export type AgentHealthLevel = 'online' | 'stale' | 'never' | 'disabled';

export interface AgentRow {
  id: number;
  name: string;
  hostId: number;
  hostName: string;
  hostIp: string;
  hostStatus: string;
  status: AgentStatus;
  tokenHint: string;
  reportCount: number;
  lastReportAt: string;
  lastAgentVersion: string;
  token?: string;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgentPayload {
  name: string;
  hostId: number;
}

export interface AgentListQuery {
  keyword?: string;
  status?: string;
}

function toNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function normalizeAgentStatus(value: unknown): AgentStatus {
  const raw = typeof value === 'string' ? value : '';
  return raw.trim().toLowerCase() === 'disabled' ? 'disabled' : 'active';
}

export function normalizeAgentRow(raw: Partial<AgentRow>): AgentRow {
  return {
    id: toNumber(raw.id),
    name: String(raw.name || ''),
    hostId: toNumber(raw.hostId),
    hostName: String(raw.hostName || ''),
    hostIp: String(raw.hostIp || ''),
    hostStatus: String(raw.hostStatus || ''),
    status: normalizeAgentStatus(raw.status),
    tokenHint: String(raw.tokenHint || ''),
    reportCount: toNumber(raw.reportCount),
    lastReportAt: raw.lastReportAt ? String(raw.lastReportAt) : '',
    lastAgentVersion: String(raw.lastAgentVersion || ''),
    token: raw.token ? String(raw.token) : undefined,
    createdBy: String(raw.createdBy || ''),
    updatedBy: String(raw.updatedBy || ''),
    createdAt: String(raw.createdAt || ''),
    updatedAt: String(raw.updatedAt || ''),
  };
}

export function agentStatusLabelKey(status: AgentStatus): string {
  return status === 'disabled'
    ? 'business.cmdb.agent.status.disabled'
    : 'business.cmdb.agent.status.active';
}

export function agentStatusTone(status: AgentStatus): StatusTone {
  return status === 'disabled' ? 'neutral' : 'success';
}

export function agentHealth(
  row: Pick<AgentRow, 'status' | 'lastReportAt'>,
  now = Date.now(),
): { level: AgentHealthLevel; tone: StatusTone } {
  if (row.status !== 'active') {
    return { level: 'disabled', tone: 'neutral' };
  }
  if (!row.lastReportAt) {
    return { level: 'never', tone: 'neutral' };
  }
  const reportedAt = Date.parse(row.lastReportAt);
  if (!Number.isFinite(reportedAt)) {
    return { level: 'never', tone: 'neutral' };
  }
  return now - reportedAt <= AGENT_REPORT_STALE_MS
    ? { level: 'online', tone: 'success' }
    : { level: 'stale', tone: 'warning' };
}

export function agentHealthLabelKey(level: AgentHealthLevel): string {
  switch (level) {
    case 'online':
      return 'business.cmdb.agent.health.online';
    case 'stale':
      return 'business.cmdb.agent.health.stale';
    case 'never':
      return 'business.cmdb.agent.health.never';
    default:
      return 'business.cmdb.agent.health.disabled';
  }
}

export function agentHostStatusLabelKey(status: string): string {
  switch ((status || '').trim().toLowerCase()) {
    case 'pending':
      return 'business.cmdb.host.status.pending';
    case 'assigned':
      return 'business.cmdb.host.status.assigned';
    case 'online':
      return 'business.cmdb.host.status.online';
    case 'offline':
      return 'business.cmdb.host.status.offline';
    case 'maintenance':
      return 'business.cmdb.host.status.maintenance';
    default:
      return 'business.cmdb.host.reliability.unknown';
  }
}

function hasControlChars(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.codePointAt(index) ?? 0;
    if (code <= 31 || code === 127) {
      return true;
    }
  }
  return false;
}

export function validateAgentDraft(draft: { name?: string; hostId?: number }): string | null {
  const name = (draft.name || '').trim();
  if (!name) {
    return 'business.cmdb.agent.nameRequired';
  }
  if (hasControlChars(name)) {
    return 'business.cmdb.agent.nameInvalid';
  }
  if ([...name].length > AGENT_NAME_MAX_LENGTH) {
    return 'business.cmdb.agent.nameTooLong';
  }
  const hostId = Number(draft.hostId || 0);
  if (!Number.isFinite(hostId) || hostId <= 0) {
    return 'business.cmdb.agent.hostRequired';
  }
  return null;
}
