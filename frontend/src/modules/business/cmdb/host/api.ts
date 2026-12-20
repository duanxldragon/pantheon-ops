import { apiRequest } from '../../../../api/request';
import { downloadFile } from '../../../../api/file';
import { uploadImportFile } from '../../../../api/importExport';
import { readStoredCsrfToken } from '../../../../core/auth/clientSession';
import { businessTenantIdForHeader } from '../../../../core/tenant/viewpoint';

export interface LabelEntry {
  key: string;
  val: string;
}

export interface ComponentEntry {
  name: string;
  version: string;
  deployedAt?: string;
  deployTaskId?: number;
  deployTaskName?: string;
  executorType?: string;
}

export interface MatchedGroupEntry {
  id: number;
  parentId: number;
  name: string;
  fullPath: string;
}

export interface HostRow {
  id: number;
  hostname: string;
  ip: string;
  sshPort: number;
  sshHostFingerprint?: string;
  defaultCredentialRefId?: number;
  os: string;
  osVersion: string;
  cpuCores: number;
  memoryGb: number;
  diskGb: number;
  labelValues: LabelEntry[];
  installedComponents: ComponentEntry[];
  matchedGroups: MatchedGroupEntry[];
  matchedGroupCount: number;
  status: string;
  lifecycleState?: string;
  connectivityState?: string;
  connectivityObservedAt?: string;
  sourceType?: 'manual' | 'import';
  stateVersion: number;
  businessScopeId: number;
  businessScopeCode: string;
  businessScopeName: string;
  deptId: number;
  owner: string;
  remark: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
}

export type HostSortOrder = 'asc' | 'desc';

export interface HostListQuery {
  page?: number;
  pageSize?: number;
  keyword?: string;
  status?: string;
  lifecycleState?: string;
  connectivityState?: string;
  sourceType?: string;
  os?: string;
  businessScopeId?: number;
  deptId?: number;
  groupId?: number;
  labelKey?: string;
  labelValue?: string;
  sortBy?: string;
  sortOrder?: HostSortOrder;
}

export interface HostListResp {
  items: HostRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CreateHostPayload {
  hostname: string;
  ip: string;
  sshPort?: number;
  defaultCredentialRefId?: number;
  os: string;
  osVersion?: string;
  cpuCores?: number;
  memoryGb?: number;
  diskGb?: number;
  labels?: LabelEntry[];
  businessScopeId?: number;
  deptId?: number;
  owner?: string;
  remark?: string;
}

export interface UpdateHostPayload {
  expectedStateVersion?: number;
  hostname?: string;
  ip?: string;
  sshPort?: number;
  defaultCredentialRefId?: number;
  os?: string;
  osVersion?: string;
  cpuCores?: number;
  memoryGb?: number;
  diskGb?: number;
  labels?: LabelEntry[];
  businessScopeId?: number;
  deptId?: number;
  owner?: string;
  remark?: string;
}

export interface CollectPayload {
  credentialId?: number;
  sshUser?: string;
  sshPassword?: string;
  sshPrivateKey?: string;
  hostFingerprint?: string;
  autoPinHostKey?: boolean;
  trustNewHostKey?: boolean;
  saveDefaultCredential?: boolean;
  authMode?: 'password' | 'private_key';
}

export interface UpdateStatusPayload {
  status: string;
}

export interface HostStateTransitionPayload {
  action: 'assign' | 'maintenance' | 'retire' | 'restore' | 'connectivity';
  expectedStateVersion?: number;
  connectivityState?: 'unknown' | 'reachable' | 'unreachable';
  observedAt?: string;
}

export interface HostCollectionRunRow {
  id: number;
  hostId: number;
  status: 'success' | 'failed' | string;
  errorKey?: string;
  durationMs: number;
  actor?: string;
  trustedNewHostKey?: boolean;
  collectedAt: string;
}

export interface HostCollectionRunListResp {
  items: HostCollectionRunRow[];
}

export interface HostBatchLabelPayload {
  hostIds: number[];
  addLabels?: LabelEntry[];
  removeLabelKeys?: string[];
}

export interface HostBatchLabelItem {
  hostId: number;
  success: boolean;
  stateVersion?: number;
  errorKey?: string;
}

export interface HostBatchLabelResp {
  successCount: number;
  failedCount: number;
  items: HostBatchLabelItem[];
}

export interface HostImportRowError {
  row: number;
  field: string;
  message: string;
}

export interface HostImportPreview {
  total: number;
  create: number;
  update: number;
  failed: number;
  applied: boolean;
  errors: HostImportRowError[];
}

function normalizeHostRow(row: HostRow): HostRow {
  return {
    ...row,
    os: row.os?.trim().toLowerCase() || '',
  };
}

export async function getHostList(params?: HostListQuery, signal?: AbortSignal) {
  const result = await apiRequest<HostListResp>({
    url: '/business/cmdb/hosts',
    method: 'get',
    params,
    signal,
  });
  return { ...result, items: result.items.map(normalizeHostRow) };
}

export async function getHostDetail(id: number, signal?: AbortSignal, skipErrorMessage = false) {
  const result = await apiRequest<HostRow>({
    url: `/business/cmdb/hosts/${id}`,
    method: 'get',
    signal,
    skipErrorMessage,
  });
  return normalizeHostRow(result);
}

export function createHost(data: CreateHostPayload) {
  return apiRequest<HostRow>({
    url: '/business/cmdb/hosts',
    method: 'post',
    data,
  });
}

export function updateHost(id: number, data: UpdateHostPayload) {
  return apiRequest<HostRow>({
    url: `/business/cmdb/hosts/${id}`,
    method: 'put',
    data,
  });
}

export function deleteHost(id: number) {
  return apiRequest<void>({
    url: `/business/cmdb/hosts/${id}`,
    method: 'delete',
  });
}

export function collectHostConfig(id: number, data: CollectPayload) {
  const url = data.trustNewHostKey
    ? `/business/cmdb/hosts/${id}/collect/trust-host-key`
    : `/business/cmdb/hosts/${id}/collect`;
  return apiRequest<HostRow>({
    url,
    method: 'post',
    data,
  });
}

export function getHostCollectionRuns(id: number, limit = 5, signal?: AbortSignal) {
  return apiRequest<HostCollectionRunListResp>({
    url: `/business/cmdb/hosts/${id}/collection-runs`,
    method: 'get',
    params: { limit },
    signal,
  });
}

export function batchUpdateHostLabels(data: HostBatchLabelPayload) {
  return apiRequest<HostBatchLabelResp>({
    url: '/business/cmdb/hosts/batch/labels',
    method: 'post',
    data,
  });
}

export function exportHosts(params?: HostListQuery) {
  return downloadFile({
    url: '/business/cmdb/hosts/export',
    method: 'get',
    params: params as Record<string, unknown> | undefined,
    filename: 'cmdb-host-export.csv',
  });
}

export function downloadHostImportTemplate() {
  return downloadFile({
    url: '/business/cmdb/hosts/import-template',
    method: 'get',
    filename: 'cmdb-host-import-template.csv',
  });
}

export function previewHosts(file: File) {
  const formData = new FormData();
  formData.append('file', file);
  return apiRequest<HostImportPreview>({
    url: '/business/cmdb/hosts/import/preview',
    method: 'post',
    data: formData,
    headers: {
      'Content-Type': 'multipart/form-data',
    },
    timeout: 30000,
  });
}

export function importHosts(file: File) {
  return uploadImportFile('/business/cmdb/hosts/import', file);
}

export function transitionHostState(id: number, data: HostStateTransitionPayload) {
  return apiRequest<HostRow>({
    url: `/business/cmdb/hosts/${id}/state`,
    method: 'patch',
    data,
  });
}

export interface WebshellSessionResponse {
  sessionId: string;
  hostId: number;
  hostName: string;
  state: string;
  createdAt: string;
  expiresAt: string;
  websocketPath: string;
}

export interface HostFileEntry {
  name: string;
  path: string;
  type: 'file' | 'directory' | 'symlink' | 'other' | string;
  size: number;
  modifiedAt: string;
  mode: string;
}

export interface HostFileList {
  path: string;
  entries: HostFileEntry[];
  truncated: boolean;
}

export interface HostFileInfo {
  path: string;
  name: string;
  type: string;
  size: number;
  modifiedAt: string;
  mode: string;
}

export interface HostCommandResponse {
  id: number;
  hostId: number;
  result: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  truncated: boolean;
  outputBytes: number;
  durationMs: number;
  occurredAt: string;
}

export interface HostInspectionCheck {
  id: string;
  status: string;
  summary: string;
}

export interface HostInspectionRun {
  id: number;
  hostId: number;
  actor: string;
  profile: string;
  result: string;
  overallStatus: string;
  errorKey?: string;
  checkCount: number;
  passCount: number;
  warnCount: number;
  failCount: number;
  unknownCount: number;
  durationMs: number;
  occurredAt: string;
  checks: HostInspectionCheck[];
}

export interface HostOperationHistoryItem {
  id: string;
  category: string;
  kind: string;
  operation?: string;
  result: string;
  errorKey?: string;
  actor?: string;
  durationMs?: number;
  occurredAt: string;
  exitCode?: number;
  outputBytes?: number;
  truncated?: boolean;
  path?: string;
  targetPath?: string;
  bytes?: number;
  inspectionRunId?: number;
  overallStatus?: string;
  checkCount?: number;
  passCount?: number;
  warnCount?: number;
  failCount?: number;
  unknownCount?: number;
}

export interface HostOperationHistoryResponse {
  items: HostOperationHistoryItem[];
}

export interface HostCommandPayload {
  command: string;
  timeoutSeconds?: number;
}

export interface FileTransferProgress {
  loaded: number;
  total: number;
}

export interface FileTransferOptions {
  signal?: AbortSignal;
  onProgress?: (progress: FileTransferProgress) => void;
}

export const FILE_TRANSFER_CANCELLED_KEY = 'business.cmdb.remote.cancelled';

export function createWebshellSession(hostId: number, signal?: AbortSignal) {
  return apiRequest<WebshellSessionResponse>({
    url: `/business/cmdb/hosts/${hostId}/webshell/sessions`,
    method: 'post',
    data: {},
    signal,
  });
}

export function buildWebshellWebSocketUrl(websocketPath: string): string {
  const normalized = websocketPath.startsWith('/') ? websocketPath : `/${websocketPath}`;
  const loc = globalThis.location;
  const protocol = loc?.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = loc?.host || '127.0.0.1';
  return `${protocol}//${host}${normalized}`;
}

export function listHostFiles(hostId: number, path = '/', signal?: AbortSignal) {
  return apiRequest<HostFileList>({
    url: `/business/cmdb/hosts/${hostId}/files`,
    method: 'get',
    params: { path },
    signal,
  });
}

export function createHostDirectory(hostId: number, path: string) {
  return apiRequest<void>({
    url: `/business/cmdb/hosts/${hostId}/files/directories`,
    method: 'post',
    data: { path },
  });
}

export function renameHostPath(hostId: number, from: string, to: string) {
  return apiRequest<void>({
    url: `/business/cmdb/hosts/${hostId}/files/rename`,
    method: 'post',
    data: { from, to },
  });
}

export function deleteHostPath(hostId: number, path: string) {
  return apiRequest<void>({
    url: `/business/cmdb/hosts/${hostId}/files`,
    method: 'delete',
    params: { path },
  });
}

export function executeHostCommand(
  hostId: number,
  payload: HostCommandPayload,
  signal?: AbortSignal,
) {
  return apiRequest<HostCommandResponse>({
    url: `/business/cmdb/hosts/${hostId}/commands`,
    method: 'post',
    data: payload,
    signal,
  });
}

export function runHostInspection(hostId: number, signal?: AbortSignal) {
  return apiRequest<HostInspectionRun>({
    url: `/business/cmdb/hosts/${hostId}/inspections`,
    method: 'post',
    data: {},
    signal,
  });
}

export function getHostInspectionRun(hostId: number, runId: number, signal?: AbortSignal) {
  return apiRequest<HostInspectionRun>({
    url: `/business/cmdb/hosts/${hostId}/inspections/${runId}`,
    method: 'get',
    signal,
  });
}

export function getHostOperationHistory(
  hostId: number,
  params?: { limit?: number; category?: string },
  signal?: AbortSignal,
) {
  return apiRequest<HostOperationHistoryResponse>({
    url: `/business/cmdb/hosts/${hostId}/operations/history`,
    method: 'get',
    params,
    signal,
  });
}

function parseDownloadFilename(disposition: string, fallbackName: string): string {
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      return fallbackName;
    }
  }
  const plainMatch = /filename="?([^";]+)"?/i.exec(disposition);
  if (plainMatch?.[1]) {
    return plainMatch[1];
  }
  return fallbackName;
}

function buildTransferHeaders(includeCsrf: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    'Accept-Language': globalThis.localStorage?.getItem('pantheon_lang') || 'zh-CN',
  };
  if (includeCsrf) {
    const csrfToken = readStoredCsrfToken();
    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }
  }
  try {
    const rawValue = globalThis.sessionStorage?.getItem('pantheon_op_token');
    if (rawValue) {
      const parsed = JSON.parse(rawValue) as { token?: string };
      if (typeof parsed.token === 'string' && parsed.token.trim()) {
        headers['X-Operation-Token'] = parsed.token.trim();
      }
    }
  } catch {
    // Missing or malformed secondary-verification token: backend decides.
  }
  const viewpointTenantId = businessTenantIdForHeader();
  if (viewpointTenantId !== null) {
    headers['X-Tenant-Id'] = String(viewpointTenantId);
  }
  return headers;
}

function resolveEnvelopeError(payload: unknown): string {
  if (payload && typeof payload === 'object' && 'message' in payload) {
    const message = (payload as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) {
      return message;
    }
  }
  return 'request.failed';
}

function saveBlobAsFile(blob: Blob, filename: string) {
  const objectUrl = globalThis.URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename || 'download';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  globalThis.URL.revokeObjectURL(objectUrl);
}

export function downloadHostFile(
  hostId: number,
  path: string,
  options: FileTransferOptions = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new Error(FILE_TRANSFER_CANCELLED_KEY));
      return;
    }
    const xhr = new XMLHttpRequest();
    const url = `/api/v1/business/cmdb/hosts/${hostId}/files/download?path=${encodeURIComponent(path)}`;
    xhr.open('GET', url);
    xhr.responseType = 'blob';
    xhr.withCredentials = true;
    const headers = buildTransferHeaders(false);
    for (const [key, value] of Object.entries(headers)) {
      xhr.setRequestHeader(key, value);
    }
    const abortHandler = () => xhr.abort();
    options.signal?.addEventListener('abort', abortHandler, { once: true });
    const cleanup = () => options.signal?.removeEventListener('abort', abortHandler);
    xhr.onprogress = (event) => {
      options.onProgress?.({
        loaded: event.loaded,
        total: event.lengthComputable ? event.total : 0,
      });
    };
    xhr.onerror = () => {
      cleanup();
      reject(new Error('request.failed'));
    };
    xhr.onabort = () => {
      cleanup();
      reject(new Error(FILE_TRANSFER_CANCELLED_KEY));
    };
    xhr.onload = () => {
      cleanup();
      const contentType = xhr.getResponseHeader('Content-Type') || '';
      if (xhr.status < 400 && xhr.response instanceof Blob && !contentType.includes('application/json')) {
        const blob = xhr.response;
        options.onProgress?.({ loaded: blob.size, total: blob.size });
        const fallbackName = path.split('/').filter(Boolean).pop() || 'download';
        const filename = parseDownloadFilename(
          xhr.getResponseHeader('Content-Disposition') || '',
          fallbackName,
        );
        saveBlobAsFile(blob, filename);
        resolve();
        return;
      }
      const blob = xhr.response instanceof Blob ? xhr.response : new Blob([String(xhr.response ?? '')]);
      void blob.text().then((text) => {
        try {
          reject(new Error(resolveEnvelopeError(JSON.parse(text))));
        } catch {
          reject(new Error('request.failed'));
        }
      });
    };
    xhr.send();
  });
}

export function uploadHostFile(
  hostId: number,
  path: string,
  file: File,
  overwrite: boolean,
  options: FileTransferOptions = {},
): Promise<HostFileInfo> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new Error(FILE_TRANSFER_CANCELLED_KEY));
      return;
    }
    const xhr = new XMLHttpRequest();
    const url = `/api/v1/business/cmdb/hosts/${hostId}/files/upload?path=${encodeURIComponent(path)}&overwrite=${overwrite ? 'true' : 'false'}`;
    xhr.open('POST', url);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    const headers = buildTransferHeaders(true);
    for (const [key, value] of Object.entries(headers)) {
      xhr.setRequestHeader(key, value);
    }
    const abortHandler = () => xhr.abort();
    options.signal?.addEventListener('abort', abortHandler, { once: true });
    const cleanup = () => options.signal?.removeEventListener('abort', abortHandler);
    xhr.upload.onprogress = (event) => {
      options.onProgress?.({
        loaded: event.loaded,
        total: event.lengthComputable ? event.total : file.size,
      });
    };
    xhr.onerror = () => {
      cleanup();
      reject(new Error('request.failed'));
    };
    xhr.onabort = () => {
      cleanup();
      reject(new Error(FILE_TRANSFER_CANCELLED_KEY));
    };
    xhr.onload = () => {
      cleanup();
      try {
        const payload = JSON.parse(xhr.responseText) as {
          code?: number;
          message?: string;
          data?: HostFileInfo;
        };
        if (payload.code !== 200) {
          reject(new Error(payload.message || 'request.failed'));
          return;
        }
        resolve(payload.data as HostFileInfo);
      } catch {
        reject(new Error('request.failed'));
      }
    };
    xhr.send(file);
  });
}
