import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequest = vi.fn();

vi.mock('../../../../src/api/request', () => ({
  apiRequest: (...args: unknown[]) => apiRequest(...args),
}));

import {
  batchExecuteHostCommands,
  batchRunHostInspections,
} from '../../../../src/modules/business/cmdb/host/api';
import { BATCH_REQUEST_TIMEOUT_MS } from '../../../../src/modules/business/cmdb/host/hostBatch';

describe('CMDB batch API requests', () => {
  beforeEach(() => {
    apiRequest.mockReset();
    apiRequest.mockResolvedValue({});
  });

  it('sets an explicit bounded timeout and modal-owned error surface for batch commands', async () => {
    const controller = new AbortController();
    const payload = { hostIds: [1, 2], command: 'uptime', timeoutSeconds: 15 };
    await batchExecuteHostCommands(payload, controller.signal);
    expect(BATCH_REQUEST_TIMEOUT_MS).toBeGreaterThanOrEqual(11 * 60 * 1000);
    expect(apiRequest).toHaveBeenLastCalledWith(
      expect.objectContaining({
        url: '/business/cmdb/hosts/batch/commands',
        method: 'post',
        data: payload,
        signal: controller.signal,
        timeout: BATCH_REQUEST_TIMEOUT_MS,
        skipErrorMessage: true,
      }),
    );
  });

  it('sets an explicit bounded timeout and modal-owned error surface for batch inspections', async () => {
    const controller = new AbortController();
    await batchRunHostInspections([3, 4], controller.signal);
    expect(apiRequest).toHaveBeenLastCalledWith(
      expect.objectContaining({
        url: '/business/cmdb/hosts/batch/inspections',
        method: 'post',
        data: { hostIds: [3, 4] },
        signal: controller.signal,
        timeout: BATCH_REQUEST_TIMEOUT_MS,
        skipErrorMessage: true,
      }),
    );
  });
});
