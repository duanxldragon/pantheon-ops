import { apiRequest } from '../../../../api/request';
import { downloadFile } from '../../../../api/file';
import { uploadImportFile } from '../../../../api/importExport';
import { readStoredCsrfToken } from '../../../../core/auth/clientSession';
import { businessTenantIdForHeader } from '../../../../core/tenant/viewpoint';
import { BATCH_REQUEST_TIMEOUT_MS } from './hostBatch';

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
  status: 'success' | 'failed' | (string & {});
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
  type: 'file' | 'directory' | 'symlink' | 'other' | (string & {});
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

export interface HostBatchCommandPayload {
  hostIds: number[];
  command: string;
  timeoutSeconds?: number;
}

export interface HostBatchCommandHostResult {
  hostId: number;
  result: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  truncated: boolean;
  outputBytes: number;
  durationMs: number;
  errorKey?: string;
}

export interface HostBatchCommandResponse {
  requested: number;
  succeeded: number;
  failed: number;
  results: HostBatchCommandHostResult[];
}

export interface HostBatchInspectionHostResult {
  hostId: number;
  result: string;
  runId?: number;
  overallStatus?: string;
  errorKey?: string;
  checkCount: number;
  passCount: number;
  warnCount: number;
  failCount: number;
  unknownCount: number;
  durationMs: number;
  checks: HostInspectionCheck[];
}

export interface HostBatchInspectionResponse {
  requested: number;
  succeeded: number;
  failed: number;
  results: HostBatchInspectionHostResult[];
}

export function batchExecuteHostCommands(
  payload: HostBatchCommandPayload,
  signal?: AbortSignal,
) {
  return apiRequest<HostBatchCommandResponse>({
    url: '/business/cmdb/hosts/batch/commands',
    method: 'post',
    data: payload,
    signal,
    timeout: BATCH_REQUEST_TIMEOUT_MS,
    skipErrorMessage: true,
  });
}

export function batchRunHostInspections(hostIds: number[], signal?: AbortSignal) {
  return apiRequest<HostBatchInspectionResponse>({
    url: '/business/cmdb/hosts/batch/inspections',
    method: 'post',
    data: { hostIds },
    signal,
    timeout: BATCH_REQUEST_TIMEOUT_MS,
    skipErrorMessage: true,
  });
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

export interface HostRecordingRow {
  id: number;
  hostId: number;
  hostName: string;
  sessionId: string;
  actor: string;
  status: string;
  format: string;
  cols: number;
  rows: number;
  eventCount: number;
  bytes: number;
  startedAt: string;
  endedAt?: string;
  expiresAt?: string;
}

export interface HostRecordingReplay {
  id: number;
  sessionId: string;
  status: string;
  format: string;
  cols: number;
  rows: number;
  eventCount: number;
  bytes: number;
  startedAt: string;
  endedAt?: string;
  content: string;
}

export function listHostRecordings(hostId: number, limit = 50, signal?: AbortSignal) {
  return apiRequest<HostRecordingRow[]>({
    url: `/business/cmdb/hosts/${hostId}/recordings`,
    method: 'get',
    params: { limit },
    signal,
  });
}

export function getHostRecordingReplay(hostId: number, recordingId: number, signal?: AbortSignal) {
  return apiRequest<HostRecordingReplay>({
    url: `/business/cmdb/hosts/${hostId}/recordings/${recordingId}/replay`,
    method: 'get',
    signal,
  });
}

export interface RecordingPolicy {
  enabled: boolean;
  retentionDays: number;
}

export function getRecordingPolicy(signal?: AbortSignal) {
  return apiRequest<RecordingPolicy>({
    url: '/business/cmdb/recording/policy',
    method: 'get',
    signal,
  });
}

export function updateRecordingPolicy(data: RecordingPolicy) {
  return apiRequest<RecordingPolicy>({
    url: '/business/cmdb/recording/policy',
    method: 'put',
    data,
  });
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

function hostFileDownloadUrl(hostId: number, path: string): string {
  return `/api/v1/business/cmdb/hosts/${hostId}/files/download?path=${encodeURIComponent(path)}`;
}

function hostFileName(path: string): string {
  return path.split('/').findLast((segment) => segment !== '') || 'download';
}

function isAbortLikeError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || error.message === FILE_TRANSFER_CANCELLED_KEY)
  );
}

async function rejectHostFileResponse(response: Response): Promise<never> {
  let messageKey = 'request.failed';
  try {
    const payload = (await response.json()) as { message?: unknown };
    if (typeof payload?.message === 'string' && payload.message.trim()) {
      messageKey = resolveEnvelopeError(payload);
    }
  } catch {
    // Non-JSON error body keeps the generic stable error key.
  }
  throw new Error(messageKey);
}

async function copyStreamToWritable(
  reader: ReadableStreamDefaultReader<Uint8Array<ArrayBuffer>>,
  writable: FileSystemWritableFileStream,
  totalHint: number,
  options: FileTransferOptions,
): Promise<boolean> {
  let loaded = 0;
  let reported = false;
  for (;;) {
    if (options.signal?.aborted) {
      throw new Error(FILE_TRANSFER_CANCELLED_KEY);
    }
    const { value, done } = await reader.read();
    if (done) {
      return reported;
    }
    if (!value || value.byteLength === 0) {
      continue;
    }
    await writable.write(value);
    loaded += value.byteLength;
    reported = true;
    options.onProgress?.({ loaded, total: totalHint });
  }
}

async function abortStream(
  reader: ReadableStreamDefaultReader<Uint8Array<ArrayBuffer>>,
  writable: FileSystemWritableFileStream,
): Promise<void> {
  try {
    await reader.cancel();
  } catch {
    // Reader may already be closed after fetch abort.
  }
  try {
    await writable.abort();
  } catch {
    // The browser may already have discarded the writable stream.
  }
}

async function streamResponseToWritable(
  response: Response,
  writable: FileSystemWritableFileStream,
  totalHint: number,
  options: FileTransferOptions,
): Promise<void> {
  const reader = response.body?.getReader();
  if (!reader) {
    await writable.close();
    return;
  }
  try {
    const reported = await copyStreamToWritable(reader, writable, totalHint, options);
    await writable.close();
    if (!reported) {
      options.onProgress?.({ loaded: 0, total: totalHint });
    }
  } catch (error) {
    await abortStream(reader, writable);
    if (options.signal?.aborted || isAbortLikeError(error)) {
      throw new Error(FILE_TRANSFER_CANCELLED_KEY, { cause: error });
    }
    throw new Error('request.failed', { cause: error });
  }
}

export type HostFileDownloadMode = 'streamed' | 'browser';

interface SaveFilePickerWindow {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
  }) => Promise<FileSystemFileHandle>;
}

function triggerNativeBrowserDownload(hostId: number, path: string): HostFileDownloadMode {
  const anchor = document.createElement('a');
  anchor.href = hostFileDownloadUrl(hostId, path);
  anchor.download = hostFileName(path);
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return 'browser';
}

// Super-admin pinned tenant viewpoint requires the X-Tenant-Id header, which a
// native anchor download cannot attach. Keep the header-aware path for that
// compatibility edge while all normal browser downloads avoid Blob buffering.
function downloadHostFileWithHeaders(
  hostId: number,
  path: string,
  options: FileTransferOptions,
): Promise<HostFileDownloadMode> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new Error(FILE_TRANSFER_CANCELLED_KEY));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open('GET', hostFileDownloadUrl(hostId, path));
    xhr.responseType = 'blob';
    xhr.withCredentials = true;
    for (const [key, value] of Object.entries(buildTransferHeaders(false))) {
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
      if (
        xhr.status < 400 &&
        xhr.response instanceof Blob &&
        !contentType.includes('application/json')
      ) {
        const blob = xhr.response;
        options.onProgress?.({ loaded: blob.size, total: blob.size });
        const objectUrl = globalThis.URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = hostFileName(path);
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        globalThis.URL.revokeObjectURL(objectUrl);
        resolve('streamed');
        return;
      }
      const blob =
        xhr.response instanceof Blob ? xhr.response : new Blob([String(xhr.response ?? '')]);
      void blob
        .text()
        .then((text) => {
          try {
            reject(new Error(resolveEnvelopeError(JSON.parse(text))));
          } catch {
            reject(new Error('request.failed'));
          }
        })
        .catch(() => reject(new Error('request.failed')));
    };
    xhr.send();
  });
}

function fallbackDownloadHostFile(
  hostId: number,
  path: string,
  options: FileTransferOptions,
): Promise<HostFileDownloadMode> {
  if (businessTenantIdForHeader() !== null) {
    return downloadHostFileWithHeaders(hostId, path, options);
  }
  return Promise.resolve(triggerNativeBrowserDownload(hostId, path));
}

async function downloadHostFileStreaming(
  hostId: number,
  path: string,
  options: FileTransferOptions,
): Promise<HostFileDownloadMode> {
  const picker = (globalThis as unknown as SaveFilePickerWindow).showSaveFilePicker;
  let handle: FileSystemFileHandle;
  try {
    handle = await picker!.call(globalThis, { suggestedName: hostFileName(path) });
  } catch (error) {
    if (isAbortLikeError(error)) {
      throw new Error(FILE_TRANSFER_CANCELLED_KEY, { cause: error });
    }
    return fallbackDownloadHostFile(hostId, path, options);
  }
  if (options.signal?.aborted) {
    throw new Error(FILE_TRANSFER_CANCELLED_KEY);
  }
  let response: Response;
  try {
    response = await globalThis.fetch(hostFileDownloadUrl(hostId, path), {
      method: 'GET',
      credentials: 'include',
      headers: buildTransferHeaders(false),
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted || isAbortLikeError(error)) {
      throw new Error(FILE_TRANSFER_CANCELLED_KEY, { cause: error });
    }
    throw new Error('request.failed', { cause: error });
  }
  const contentType = (response.headers.get('Content-Type') || '').toLowerCase();
  if (!response.ok || contentType.includes('application/json')) {
    return rejectHostFileResponse(response);
  }
  let writable: FileSystemWritableFileStream;
  try {
    writable = await handle.createWritable();
  } catch (error) {
    try {
      await response.body?.cancel();
    } catch {
      // Response body may already be closed.
    }
    if (options.signal?.aborted || isAbortLikeError(error)) {
      throw new Error(FILE_TRANSFER_CANCELLED_KEY, { cause: error });
    }
    throw new Error('request.failed', { cause: error });
  }
  const totalHeader = Number.parseInt(response.headers.get('Content-Length') || '', 10);
  const totalHint = Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : 0;
  await streamResponseToWritable(response, writable, totalHint, options);
  return 'streamed';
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

export function downloadHostFile(
  hostId: number,
  path: string,
  options: FileTransferOptions = {},
): Promise<HostFileDownloadMode> {
  if (options.signal?.aborted) {
    return Promise.reject(new Error(FILE_TRANSFER_CANCELLED_KEY));
  }
  const picker = (globalThis as unknown as SaveFilePickerWindow).showSaveFilePicker;
  const hasFetch = typeof globalThis.fetch === 'function';
  const hasStreams = globalThis.ReadableStream !== undefined;
  if (typeof picker === 'function' && hasFetch && hasStreams) {
    return downloadHostFileStreaming(hostId, path, options);
  }
  return fallbackDownloadHostFile(hostId, path, options);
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
