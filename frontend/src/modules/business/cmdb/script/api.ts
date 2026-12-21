import { apiRequest } from '../../../../api/request';
import type { HostCommandResponse, HostInspectionRun } from '../host/api';
import {
  SCRIPT_COMMAND_REQUEST_TIMEOUT_MS,
  SCRIPT_INSPECTION_REQUEST_TIMEOUT_MS,
  normalizeScriptRow,
  type ScriptListQuery,
  type ScriptPayload,
  type ScriptRow,
} from './scriptDsl';

export interface ScriptCommandRunResponse extends HostCommandResponse {
  scriptId: number;
  scriptKey: string;
}

export type ScriptInspectionRunResponse = HostInspectionRun;

export async function getScriptList(
  params?: ScriptListQuery,
  signal?: AbortSignal,
): Promise<ScriptRow[]> {
  const result = await apiRequest<Partial<ScriptRow>[]>({
    url: '/business/cmdb/scripts',
    method: 'get',
    params,
    signal,
  });
  return Array.isArray(result) ? result.map((item) => normalizeScriptRow(item)) : [];
}

export async function getScriptDetail(id: number, signal?: AbortSignal): Promise<ScriptRow> {
  const result = await apiRequest<Partial<ScriptRow>>({
    url: `/business/cmdb/scripts/${id}`,
    method: 'get',
    signal,
  });
  return normalizeScriptRow(result);
}

export function createScript(data: ScriptPayload) {
  return apiRequest<ScriptRow>({
    url: '/business/cmdb/scripts',
    method: 'post',
    data,
  });
}

export function updateScript(id: number, data: ScriptPayload) {
  return apiRequest<ScriptRow>({
    url: `/business/cmdb/scripts/${id}`,
    method: 'put',
    data,
  });
}

export function deleteScript(id: number) {
  return apiRequest<{ deleted: boolean }>({
    url: `/business/cmdb/scripts/${id}`,
    method: 'delete',
  });
}

export function runHostScriptCommand(
  hostId: number,
  scriptId: number,
  params: Record<string, string | number | boolean>,
  signal?: AbortSignal,
) {
  return apiRequest<ScriptCommandRunResponse>({
    url: `/business/cmdb/hosts/${hostId}/scripts/commands/${scriptId}`,
    method: 'post',
    data: { params },
    signal,
    timeout: SCRIPT_COMMAND_REQUEST_TIMEOUT_MS,
    skipErrorMessage: true,
  });
}

export function runHostScriptInspection(
  hostId: number,
  scriptId: number,
  params: Record<string, string | number | boolean>,
  signal?: AbortSignal,
) {
  return apiRequest<ScriptInspectionRunResponse>({
    url: `/business/cmdb/hosts/${hostId}/scripts/inspections/${scriptId}`,
    method: 'post',
    data: { params },
    signal,
    timeout: SCRIPT_INSPECTION_REQUEST_TIMEOUT_MS,
    skipErrorMessage: true,
  });
}
