import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequestMock = vi.fn();
vi.mock('@duanxldragon/pantheon-base-ui', () => ({
  apiRequest: (...args: unknown[]) => apiRequestMock(...args),
  downloadFile: vi.fn(),
  uploadImportFile: vi.fn(),
}));

import { getEnvironmentSelection } from '@/modules/business/bizscope/api';

describe('getEnvironmentSelection API client', () => {
  beforeEach(() => {
    apiRequestMock.mockReset();
    apiRequestMock.mockResolvedValue([]);
  });

  it('requests the environment selection route with environmentId and code params', async () => {
    await getEnvironmentSelection(42, { environmentId: 7, code: 'prod-a' });
    expect(apiRequestMock).toHaveBeenCalledTimes(1);
    expect(apiRequestMock).toHaveBeenCalledWith({
      url: '/business/bizscope/42/environments/selection',
      method: 'get',
      params: { environmentId: 7, code: 'prod-a' },
    });
  });

  it('passes undefined params for full active list and preserves keys without code-based value', async () => {
    await getEnvironmentSelection(9);
    expect(apiRequestMock).toHaveBeenCalledWith({
      url: '/business/bizscope/9/environments/selection',
      method: 'get',
      params: undefined,
    });
  });
});
