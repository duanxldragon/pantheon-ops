import { apiRequest } from '../../../../api/request';

// --- Server ---

export interface ArgoCDServerRow {
  id: number;
  name: string;
  clusterId: number;
  endpoint: string;
  status: string;
  version?: string;
  installed: boolean;
  hasCaCert: boolean;
  lastChecked?: string;
  createdAt: string;
  createdBy: string;
}

export interface ArgoCDServerListResp {
  items: ArgoCDServerRow[];
  total: number;
}

export function getArgoCDServerList() {
  return apiRequest<ArgoCDServerListResp>({ url: '/business/cicd/argocd/servers', method: 'get' });
}

// caCert is the optional PEM bundle of a private certificate authority. Server certificate
// verification is always on; the bundle is how a self-hosted Argo CD with a private CA is trusted.
export function addArgoCDServer(data: {
  name: string;
  clusterId?: number;
  endpoint: string;
  authToken: string;
  caCert?: string;
}) {
  return apiRequest<ArgoCDServerRow>({ url: '/business/cicd/argocd/servers', method: 'post', data });
}

// The auth token and CA bundle keep/replace semantics match the backend: an omitted
// authToken keeps the stored token, and caCert is tri-state — omitted keeps the bundle,
// an empty string clears it back to system trust, a value replaces it.
export function updateArgoCDServer(id: number, data: {
  name: string;
  endpoint: string;
  authToken?: string;
  caCert?: string;
}) {
  return apiRequest<{ updated: boolean }>({ url: `/business/cicd/argocd/servers/${id}`, method: 'put', data });
}

export function deleteArgoCDServer(id: number) {
  return apiRequest<{ deleted: boolean }>({ url: `/business/cicd/argocd/servers/${id}`, method: 'delete' });
}

export function testArgoCDServer(id: number) {
  return apiRequest<{ connected: boolean }>({ url: `/business/cicd/argocd/servers/${id}/test`, method: 'post' });
}

// --- Repository ---

export interface ArgoCDRepositoryRow {
  id: number;
  serverId: number;
  repoUrl: string;
  name: string;
  branch: string;
  type: string;
  username?: string;
  status: string;
  createdAt: string;
  createdBy: string;
}

export interface ArgoCDRepositoryListResp {
  items: ArgoCDRepositoryRow[];
  total: number;
}

export function getArgoCDRepositoryList(serverId?: number) {
  return apiRequest<ArgoCDRepositoryListResp>({
    url: '/business/cicd/argocd/repositories',
    method: 'get',
    params: serverId ? { serverId } : undefined,
  });
}

export function addArgoCDRepository(data: { serverId: number; repoUrl: string; name?: string; branch?: string; type: string; username?: string; password?: string }) {
  return apiRequest<ArgoCDRepositoryRow>({ url: '/business/cicd/argocd/repositories', method: 'post', data });
}

export function updateArgoCDRepository(id: number, data: { serverId: number; repoUrl: string; name?: string; branch?: string; type: string; username?: string; password?: string }) {
  return apiRequest<{ updated: boolean }>({ url: `/business/cicd/argocd/repositories/${id}`, method: 'put', data });
}

export function deleteArgoCDRepository(id: number) {
  return apiRequest<{ deleted: boolean }>({ url: `/business/cicd/argocd/repositories/${id}`, method: 'delete' });
}

// --- Application ---

export interface ArgoCDApplicationRow {
  id: number;
  serverId: number;
  name: string;
  project: string;
  sourceRepoUrl: string;
  sourcePath: string;
  sourceTargetRev: string;
  destinationServer: string;
  destinationNamespace: string;
  status: string;
  healthStatus: string;
  syncStatus: string;
  lastError?: string;
  lastSyncedAt?: string;
  createdAt: string;
  createdBy: string;
}

export interface ArgoCDApplicationListResp {
  items: ArgoCDApplicationRow[];
  total: number;
}

export function getArgoCDApplicationList(serverId?: number) {
  return apiRequest<ArgoCDApplicationListResp>({
    url: '/business/cicd/argocd/applications',
    method: 'get',
    params: serverId ? { serverId } : undefined,
  });
}

export function createArgoCDApplication(data: {
  serverId: number;
  name: string;
  project?: string;
  sourceRepoUrl: string;
  sourcePath?: string;
  sourceTargetRev?: string;
  destinationServer?: string;
  destinationNamespace?: string;
}) {
  return apiRequest<ArgoCDApplicationRow>({ url: '/business/cicd/argocd/applications', method: 'post', data });
}

export function updateArgoCDApplication(id: number, data: {
  project?: string;
  sourceRepoUrl?: string;
  sourcePath?: string;
  sourceTargetRev?: string;
  destinationServer?: string;
  destinationNamespace?: string;
}) {
  return apiRequest<{ updated: boolean }>({ url: `/business/cicd/argocd/applications/${id}`, method: 'put', data });
}

export function deleteArgoCDApplication(id: number) {
  return apiRequest<{ deleted: boolean }>({ url: `/business/cicd/argocd/applications/${id}`, method: 'delete' });
}

export interface ArgoCDSyncOptions {
  revision?: string;
  prune?: boolean;
  dryRun?: boolean;
}

export function syncArgoCDApplication(id: number, options?: string | ArgoCDSyncOptions) {
  const data: ArgoCDSyncOptions =
    typeof options === 'string' ? { revision: options } : (options ?? {});
  return apiRequest<{ id: number; status: string }>({
    url: `/business/cicd/argocd/applications/${id}/sync`,
    method: 'post',
    data,
  });
}

export interface ArgoCDResourceTreeNode {
  group?: string;
  version?: string;
  kind: string;
  namespace?: string;
  name: string;
  uid?: string;
  parentRefs?: Array<{ kind?: string; name?: string; uid?: string }>;
  health?: { status?: string; message?: string };
  syncStatus?: string;
  status?: string;
}

export interface ArgoCDResourceTreeResp {
  nodes: ArgoCDResourceTreeNode[];
}

export function getArgoCDResourceTree(appId: number) {
  return apiRequest<ArgoCDResourceTreeResp>({
    url: `/business/cicd/argocd/applications/${appId}/resource-tree`,
    method: 'get',
  });
}

export interface ArgoCDDiffItem {
  group?: string;
  kind: string;
  namespace?: string;
  name: string;
  liveState?: string;
  targetState?: string;
  normalizedLiveState?: string;
  predictedLiveState?: string;
  modified?: boolean;
}

export interface ArgoCDDiffResp {
  applicationName?: string;
  revision?: string;
  items: ArgoCDDiffItem[];
}

export function getArgoCDApplicationDiff(appId: number) {
  return apiRequest<ArgoCDDiffResp>({
    url: `/business/cicd/argocd/applications/${appId}/diff`,
    method: 'get',
  });
}

export interface ArgoCDSyncStatusResp {
  applicationId?: number;
  applicationName?: string;
  syncStatus?: string;
  healthStatus?: string;
  revision?: string;
  operationPhase?: string;
  operationMessage?: string;
  startedAt?: string;
}

export function getArgoCDSyncStatus(appId: number) {
  return apiRequest<ArgoCDSyncStatusResp>({
    url: `/business/cicd/argocd/applications/${appId}/sync-status`,
    method: 'get',
    skipErrorMessage: true,
  });
}

export function refreshArgoCDApplication(id: number) {
  return apiRequest<{ refreshed: boolean }>({ url: `/business/cicd/argocd/applications/${id}/refresh`, method: 'post' });
}

export function rollbackArgoCDApplication(id: number, revision: string) {
  return apiRequest<{ id: number; status: string }>({
    url: `/business/cicd/argocd/applications/${id}/rollback`,
    method: 'post',
    data: { revision },
  });
}

export interface ArgoCDSyncHistoryRow {
  id: number;
  revision: string;
  status: string;
  message?: string;
  startedAt: string;
  finishedAt?: string;
}

export function getArgoCDSyncHistory(appId: number) {
  return apiRequest<ArgoCDSyncHistoryRow[]>({ url: `/business/cicd/argocd/applications/${appId}/history`, method: 'get' });
}
