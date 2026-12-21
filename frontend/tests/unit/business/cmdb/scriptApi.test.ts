import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequest = vi.fn();

vi.mock('../../../../src/api/request', () => ({
  apiRequest: (...args: unknown[]) => apiRequest(...args),
}));

import {
  createScript,
  deleteScript,
  getScriptDetail,
  getScriptList,
  runHostScriptCommand,
  runHostScriptInspection,
  updateScript,
} from '../../../../src/modules/business/cmdb/script/api';
import {
  SCRIPT_COMMAND_REQUEST_TIMEOUT_MS,
  SCRIPT_INSPECTION_REQUEST_TIMEOUT_MS,
  type ScriptPayload,
} from '../../../../src/modules/business/cmdb/script/scriptDsl';

const payload: ScriptPayload = {
  key: 'echo-demo',
  name: 'Echo',
  description: 'echo',
  kind: 'command',
  body: 'echo {{text}}',
  parameters: [{ key: 'text', type: 'string', required: true }],
  checks: [],
  timeoutSeconds: 15,
  status: 'active',
};

describe('CMDB script marketplace API', () => {
  beforeEach(() => {
    apiRequest.mockReset();
    apiRequest.mockResolvedValue([]);
  });

  it('lists and normalizes scripts with query filters and aborts', async () => {
    const controller = new AbortController();
    apiRequest.mockResolvedValue([
      {
        id: 4,
        key: 'disk-usage',
        name: 'Disk',
        kind: 'command',
        body: 'df -h -- {{path}}',
        parameters: [{ key: 'path', type: 'string', default: '/' }],
        timeoutSeconds: 0,
        builtin: true,
      },
    ]);
    const rows = await getScriptList(
      { keyword: 'disk', kind: 'command', status: 'active' },
      controller.signal,
    );
    expect(apiRequest).toHaveBeenCalledWith({
      url: '/business/cmdb/scripts',
      method: 'get',
      params: { keyword: 'disk', kind: 'command', status: 'active' },
      signal: controller.signal,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: 4,
      key: 'disk-usage',
      timeoutSeconds: 30,
      builtin: true,
    });
  });

  it('calls CRUD endpoints with normalized details and payloads', async () => {
    apiRequest.mockResolvedValueOnce({ id: 7, key: 'demo', name: 'Demo', kind: 'inspection', checks: [] });
    const detail = await getScriptDetail(7);
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/scripts/7',
      method: 'get',
      signal: undefined,
    });
    expect(detail.id).toBe(7);

    await createScript(payload);
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/scripts',
      method: 'post',
      data: payload,
    });

    await updateScript(7, payload);
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/scripts/7',
      method: 'put',
      data: payload,
    });

    await deleteScript(7);
    expect(apiRequest).toHaveBeenLastCalledWith({
      url: '/business/cmdb/scripts/7',
      method: 'delete',
    });
  });

  it('runs command and inspection scripts with explicit bounded timeouts', async () => {
    const controller = new AbortController();
    await runHostScriptCommand(5, 9, { path: '/' }, controller.signal);
    expect(SCRIPT_COMMAND_REQUEST_TIMEOUT_MS).toBeGreaterThan(60_000);
    expect(apiRequest).toHaveBeenLastCalledWith(
      expect.objectContaining({
        url: '/business/cmdb/hosts/5/scripts/commands/9',
        method: 'post',
        data: { params: { path: '/' } },
        signal: controller.signal,
        timeout: SCRIPT_COMMAND_REQUEST_TIMEOUT_MS,
        skipErrorMessage: true,
      }),
    );

    await runHostScriptInspection(5, 10, {}, controller.signal);
    expect(SCRIPT_INSPECTION_REQUEST_TIMEOUT_MS).toBeGreaterThan(5 * 30_000);
    expect(apiRequest).toHaveBeenLastCalledWith(
      expect.objectContaining({
        url: '/business/cmdb/hosts/5/scripts/inspections/10',
        method: 'post',
        data: { params: {} },
        signal: controller.signal,
        timeout: SCRIPT_INSPECTION_REQUEST_TIMEOUT_MS,
        skipErrorMessage: true,
      }),
    );
  });
});
