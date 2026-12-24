import { apiRequest } from '../../../../api/request';
import {
  AGENT_LIST_TIMEOUT_MS,
  normalizeAgentRow,
  type AgentListQuery,
  type AgentPayload,
  type AgentRow,
} from './agentDsl';

export const AGENT_REPORT_ENDPOINT = '/api/v1/business/cmdb/agent/report';

export const AGENT_REPORT_SAMPLE_PAYLOAD = JSON.stringify(
  {
    agentVersion: '1.0.0',
    hostname: 'web-01',
    os: 'linux',
    osVersion: 'Ubuntu 24.04',
    cpuCores: 4,
    memoryGb: 8,
    diskGb: 100,
    installedComponents: [{ name: 'nginx', version: '1.25.3' }],
  },
  null,
  2,
);

export async function getAgentList(params?: AgentListQuery, signal?: AbortSignal): Promise<AgentRow[]> {
  const result = await apiRequest<Partial<AgentRow>[]>({
    url: '/business/cmdb/agents',
    method: 'get',
    params,
    signal,
    timeout: AGENT_LIST_TIMEOUT_MS,
  });
  return Array.isArray(result) ? result.map((item) => normalizeAgentRow(item)) : [];
}

export async function getAgentDetail(id: number, signal?: AbortSignal): Promise<AgentRow> {
  const result = await apiRequest<Partial<AgentRow>>({
    url: `/business/cmdb/agents/${id}`,
    method: 'get',
    signal,
    timeout: AGENT_LIST_TIMEOUT_MS,
  });
  return normalizeAgentRow(result);
}

export async function createAgent(data: AgentPayload): Promise<AgentRow> {
  const result = await apiRequest<Partial<AgentRow>>({
    url: '/business/cmdb/agents',
    method: 'post',
    data,
    skipErrorMessage: true,
  });
  return normalizeAgentRow(result);
}

export async function updateAgent(id: number, data: AgentPayload): Promise<AgentRow> {
  const result = await apiRequest<Partial<AgentRow>>({
    url: `/business/cmdb/agents/${id}`,
    method: 'put',
    data,
    skipErrorMessage: true,
  });
  return normalizeAgentRow(result);
}

export async function setAgentStatus(id: number, status: 'active' | 'disabled'): Promise<AgentRow> {
  const result = await apiRequest<Partial<AgentRow>>({
    url: `/business/cmdb/agents/${id}/state`,
    method: 'patch',
    data: { status },
    skipErrorMessage: true,
  });
  return normalizeAgentRow(result);
}

export async function rotateAgentToken(id: number): Promise<AgentRow> {
  const result = await apiRequest<Partial<AgentRow>>({
    url: `/business/cmdb/agents/${id}/rotate`,
    method: 'post',
    skipErrorMessage: true,
  });
  return normalizeAgentRow(result);
}

export function deleteAgent(id: number) {
  return apiRequest<{ deleted: boolean }>({
    url: `/business/cmdb/agents/${id}`,
    method: 'delete',
  });
}
