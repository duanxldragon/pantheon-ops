import { apiRequest } from '@duanxldragon/pantheon-base-ui';
import type { DeployTargetSelection } from '../deploy/api';

export interface FileRecordRow {
  id: number;
  storageId: number;
  storageName?: string;
  name: string;
  fileName?: string;
  displayName?: string;
  path?: string;
  filePath?: string;
  size: number;
  fileSize?: number;
  md5?: string;
  sha256?: string;
  contentType?: string;
  storageType?: string;
  status?: string;
  uploadedBy?: string;
  uploadedAt?: string;
  createdAt?: string;
  createdBy?: string;
}

export interface FileListResponse {
  items: FileRecordRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DistributionTaskRow {
  id: number;
  name: string;
  fileId: number;
  fileName?: string;
  status: string;
  progress: number;
  totalTargets: number;
  successCount: number;
  failedCount: number;
  error?: string;
  scheduledAt?: string;
  startedAt?: string;
  finishedAt?: string;
  createdAt?: string;
  createdBy?: string;
}

export interface DistributionTargetRow {
  id: number;
  taskId: number;
  host: string;
  port: number;
  targetPath: string;
  username: string;
  status: string;
  progress: number;
  error?: string;
  retryCount: number;
  maxRetries: number;
  startedAt?: string;
  finishedAt?: string;
}

export interface DistributionEventRow {
  id: number;
  taskId: number;
  targetId?: number;
  type: string;
  message: string;
  createdAt?: string;
}
export type TaskDetailResponse = DistributionTaskRow;

/**
 * One resolved, authorized distribution target. `hostId` and `stateVersion` must
 * match the CMDB target-selection resolution; the backend provider canonicalizes
 * `host`/`port` on create and refuses conflicts. Authentication is write-only:
 * existing backend response DTOs omit password/privateKey and parent snapshots.
 */
export interface DistributionTargetConfig {
  hostId: number;
  stateVersion: number;
  host: string;
  port?: number;
  targetPath: string;
  username: string;
  password?: string;
  privateKey?: string;
  hostFingerprint: string;
  maxRetries?: number;
}

export interface CreateTaskPayload {
  name: string;
  fileId: number;
  targets: DistributionTargetConfig[];
  selection: DeployTargetSelection;
  scopeVersion: string;
  scheduledAt?: string;
}

export function getFileList(
  params?: { keyword?: string; storageId?: number; page?: number; pageSize?: number },
  signal?: AbortSignal,
) {
  return apiRequest<FileListResponse>({
    url: '/business/filedist/files',
    method: 'get',
    params,
    signal,
  });
}

const CHUNK_UPLOAD_THRESHOLD = 4 * 1024 * 1024; // 4 MB chunks stay safely under the 10 MB global body limit

export async function uploadFile(
  file: File,
  storageId?: number,
  onProgress?: (percent: number) => void,
): Promise<FileRecordRow> {
  if (file.size <= CHUNK_UPLOAD_THRESHOLD) {
    const data = new FormData();
    data.append('file', file);
    if (storageId) data.append('storageId', String(storageId));
    const res = await apiRequest<FileRecordRow>({
      url: '/business/filedist/files/upload',
      method: 'post',
      data,
    });
    onProgress?.(100);
    return res;
  }

  const totalChunks = Math.ceil(file.size / CHUNK_UPLOAD_THRESHOLD);
  const initResp = await apiRequest<{ uploadId: string; chunkSize: number }>({
    url: '/business/filedist/files/upload/init',
    method: 'post',
    data: {
      storageId: storageId || 0,
      fileName: file.name,
      totalSize: file.size,
      totalChunks,
    },
  });
  const chunkSize = initResp.chunkSize > 0 ? initResp.chunkSize : CHUNK_UPLOAD_THRESHOLD;
  const actualChunks = Math.ceil(file.size / chunkSize);

  const uploadNext = async (idx: number): Promise<void> => {
    if (idx >= actualChunks) return;
    const start = idx * chunkSize;
    const end = Math.min(file.size, start + chunkSize);
    const slice = file.slice(start, end);
    const form = new FormData();
    form.append('uploadId', initResp.uploadId);
    form.append('chunkIndex', String(idx));
    form.append('file', slice, `${file.name}.part${idx}`);
    await apiRequest<{ chunkIndex: number; size: number }>({
      url: '/business/filedist/files/upload/chunk',
      method: 'post',
      data: form,
      timeout: 120000,
    });
    onProgress?.(Math.min(99, Math.round(((idx + 1) / actualChunks) * 100)));
    await uploadNext(idx + 1);
  };
  await uploadNext(0);

  const completed = await apiRequest<FileRecordRow>({
    url: '/business/filedist/files/upload/complete',
    method: 'post',
    data: { uploadId: initResp.uploadId },
    timeout: 180000,
  });
  onProgress?.(100);
  return completed;
}

export function deleteFile(id: number) {
  return apiRequest({ url: `/business/filedist/files/${id}`, method: 'delete' });
}

export function getTaskList(
  params?: { status?: string; fileId?: number; keyword?: string; page?: number; pageSize?: number },
  signal?: AbortSignal,
) {
  return apiRequest<{
    items: DistributionTaskRow[];
    total: number;
    page: number;
    pageSize: number;
  }>({ url: '/business/filedist/tasks', method: 'get', params, signal });
}

export function getTaskDetail(id: number, signal?: AbortSignal) {
  return apiRequest<TaskDetailResponse>({
    url: `/business/filedist/tasks/${id}`,
    method: 'get',
    signal,
    skipErrorMessage: true,
  });
}
export function getTaskTargets(id: number, signal?: AbortSignal) {
  return apiRequest<{ items: DistributionTargetRow[] }>({
    url: `/business/filedist/tasks/${id}/targets`,
    method: 'get',
    signal,
    skipErrorMessage: true,
  });
}
export function getTaskEvents(id: number, signal?: AbortSignal) {
  return apiRequest<DistributionEventRow[]>({
    url: `/business/filedist/tasks/${id}/events`,
    method: 'get',
    signal,
    skipErrorMessage: true,
  });
}
export function startTask(id: number) {
  return apiRequest({
    url: `/business/filedist/tasks/${id}/start`,
    method: 'post',
    skipErrorMessage: true,
  });
}
export function cancelTask(id: number) {
  return apiRequest({
    url: `/business/filedist/tasks/${id}/cancel`,
    method: 'post',
    skipErrorMessage: true,
  });
}
export function retryTask(id: number) {
  return apiRequest({
    url: `/business/filedist/tasks/${id}/retry`,
    method: 'post',
    skipErrorMessage: true,
  });
}
export function deleteTask(id: number) {
  return apiRequest({ url: `/business/filedist/tasks/${id}`, method: 'delete' });
}

/**
 * Creates a distribution task with an authorized target selection. The response
 * is the created task row so the UI can navigate to its detail for live progress.
 * `skipErrorMessage` keeps the failure surface inside the create modal.
 */
export function createTask(data: CreateTaskPayload) {
  return apiRequest<DistributionTaskRow>({
    url: '/business/filedist/tasks',
    method: 'post',
    data,
    skipErrorMessage: true,
  });
}

// --- Storage Configs (local / s3 / minio / oss) ---

export type FiledistStorageDriver = 'local' | 's3' | 'minio' | 'oss';

export interface FiledistStorageConfig {
  endpoint?: string;
  bucket?: string;
  region?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  useSSL?: boolean;
}

export interface FiledistStorageRow {
  id: number;
  name: string;
  type: string;
  basePath?: string;
  config?: FiledistStorageConfig;
  maxSize?: number;
  isDefault: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface FiledistStoragePayload {
  name: string;
  type: FiledistStorageDriver;
  basePath?: string;
  config?: FiledistStorageConfig;
  maxSize?: number;
  isDefault?: boolean;
}

export function getStorageList(signal?: AbortSignal) {
  return apiRequest<{ items: FiledistStorageRow[]; total?: number }>({
    url: '/business/filedist/storages',
    method: 'get',
    signal,
    skipErrorMessage: true,
  });
}

export function createStorage(data: FiledistStoragePayload) {
  return apiRequest<FiledistStorageRow>({
    url: '/business/filedist/storages',
    method: 'post',
    data,
  });
}

export function updateStorage(id: number, data: FiledistStoragePayload) {
  return apiRequest<FiledistStorageRow>({
    url: `/business/filedist/storages/${id}`,
    method: 'put',
    data,
  });
}

export function deleteStorage(id: number) {
  return apiRequest<{ deleted: boolean }>({
    url: `/business/filedist/storages/${id}`,
    method: 'delete',
  });
}
