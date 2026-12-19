import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequest = vi.fn();

vi.mock('../../../../src/api/request', () => ({
  apiRequest: (...args: unknown[]) => apiRequest(...args),
  isRequestError: (error: unknown) => error instanceof Error,
}));

import { collectHostConfig } from '../../../../src/modules/business/cmdb/host/api';
import {
  HOST_KEY_MISMATCH_ERROR_KEY,
  isHostKeyMismatchError,
} from '../../../../src/modules/business/cmdb/host/collectError';

describe('CMDB host collection helpers', () => {
  beforeEach(() => {
    apiRequest.mockReset();
    apiRequest.mockResolvedValue({});
  });

  it('routes trustNewHostKey requests to the dedicated trust-key endpoint', async () => {
    await collectHostConfig(7, { credentialId: 3, trustNewHostKey: true });
    expect(apiRequest).toHaveBeenLastCalledWith(
      expect.objectContaining({
        url: '/business/cmdb/hosts/7/collect/trust-host-key',
        method: 'post',
      }),
    );

    await collectHostConfig(7, { credentialId: 3 });
    expect(apiRequest).toHaveBeenLastCalledWith(
      expect.objectContaining({
        url: '/business/cmdb/hosts/7/collect',
        method: 'post',
      }),
    );
  });

  it('recognizes only the canonical host-key mismatch error key', () => {
    expect(isHostKeyMismatchError({ message: HOST_KEY_MISMATCH_ERROR_KEY })).toBe(true);
    expect(isHostKeyMismatchError({ messageKey: HOST_KEY_MISMATCH_ERROR_KEY })).toBe(true);
    expect(isHostKeyMismatchError({ message: 'ssh_host_key_mismatch' })).toBe(false);
    expect(isHostKeyMismatchError(null)).toBe(false);
  });
});
