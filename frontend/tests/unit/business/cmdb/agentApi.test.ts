import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequest = vi.fn();

vi.mock('../../../../src/api/request', () => ({
  apiRequest: (...args: unknown[]) => apiRequest(...args),
}));

import {
  createAgent,
  deleteAgent,
  getAgentDetail,
  getAgentList,
  rotateAgentToken,
  setAgentStatus,
  updateAgent,
} from '../../../../src/modules/business/cmdb/agent/api';
import type { AgentPayload } from '../../../../src/modules/business/cmdb/agent/agentDsl';

const payload: AgentPayload = { name: 'agent-one', hostId: 11 };

describe('CMDB agent API', () => {
  beforeEach(() => {
    apiRequest.mockReset();
    apiRequest.mockResolvedValue([]);
  });

  it('lists/normalizes agents and reads detail', async () => {
    const controller = new AbortController();
    apiRequest.mockResolvedValueOnce([
      {
        id: 4,
        name: 'agent-one',
        hostId: 11,
        hostName: 'web-01',
        status: 'active',
        reportCount: 2,
      },
    ]);
    const rows = await getAgentList({ keyword: 'agent', status: 'active' }, controller.signal);
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/agents',
      method: 'get',
      params: { keyword: 'agent', status: 'active' },
      signal: controller.signal,
      timeout: expect.any(Number),
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 4, hostName: 'web-01', reportCount: 2 });

    apiRequest.mockResolvedValueOnce({ id: 4, name: 'agent-one', hostId: 11 });
    const detail = await getAgentDetail(4);
    expect(detail.id).toBe(4);
    expect(apiRequest).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: '/business/cmdb/agents/4', method: 'get' }),
    );
  });

  it('calls create/update/state/rotate/delete endpoints and preserves one-time token', async () => {
    apiRequest.mockResolvedValueOnce({
      id: 5,
      name: 'agent-one',
      hostId: 11,
      token: 'pantheon_ca_secret-once',
      tokenHint: 'pantheon_ca_abcd...wxyz',
    });
    const created = await createAgent(payload);
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/agents',
      method: 'post',
      data: payload,
      skipErrorMessage: true,
    });
    expect(created.token).toBe('pantheon_ca_secret-once');

    apiRequest.mockResolvedValueOnce({ id: 5, name: 'agent-renamed', hostId: 12 });
    const updated = await updateAgent(5, { name: 'agent-renamed', hostId: 12 });
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/agents/5',
      method: 'put',
      data: { name: 'agent-renamed', hostId: 12 },
      skipErrorMessage: true,
    });
    expect(updated.name).toBe('agent-renamed');

    apiRequest.mockResolvedValueOnce({ id: 5, status: 'disabled' });
    const disabled = await setAgentStatus(5, 'disabled');
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/agents/5/state',
      method: 'patch',
      data: { status: 'disabled' },
      skipErrorMessage: true,
    });
    expect(disabled.status).toBe('disabled');

    apiRequest.mockResolvedValueOnce({
      id: 5,
      token: 'pantheon_ca_rotated-once',
      tokenHint: 'pantheon_ca_wxyz...abcd',
    });
    const rotated = await rotateAgentToken(5);
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/agents/5/rotate',
      method: 'post',
      skipErrorMessage: true,
    });
    expect(rotated.token).toBe('pantheon_ca_rotated-once');

    apiRequest.mockResolvedValueOnce({ deleted: true });
    await deleteAgent(5);
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/agents/5',
      method: 'delete',
    });
  });
});
