import { apiRequest } from '../../../../api/request';
import { downloadFile } from '../../../../api/file';
import { uploadImportFile } from '../../../../api/importExport';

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
