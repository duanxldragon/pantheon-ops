import { apiRequest } from '../../../../api/request';

export interface SystemNotification {
  id: number;
  tenantId: number;
  recipientId: number;
  category: string;
  severity: string;
  title: string;
  content: string;
  readAt?: string;
  createdBy: number;
  createdAt: string;
}

export interface NotificationListResp {
  items: SystemNotification[];
  unreadCount: number;
}

export interface SystemFileAsset {
  id: number;
  tenantId: number;
  ownerId: number;
  fileName: string;
  objectKey: string;
  storageDriver: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  createdAt: string;
}

export interface FileAssetListResp {
  items: SystemFileAsset[];
  total: number;
  totalBytes: number;
}

export interface SystemAPIKey {
  id: number;
  tenantId: number;
  userId: number;
  name: string;
  keyPrefix: string;
  scopes: string;
  expiresAt?: string;
  lastUsedAt?: string;
  revokedAt?: string;
  createdAt: string;
}

export interface CreateAPIKeyResp {
  key: SystemAPIKey;
  plaintext: string;
}

export interface SystemScheduledJob {
  id: number;
  tenantId: number;
  name: string;
  cronExpr: string;
  handlerKey: string;
  payloadJson?: string;
  enabled: number;
  lastRunAt?: string;
  lastStatus: string;
  createdAt: string;
  updatedAt: string;
}

export interface SystemScheduledJobLog {
  id: number;
  tenantId: number;
  jobId: number;
  status: string;
  durationMs: number;
  message?: string;
  startedAt: string;
}

export function listSystemNotifications(unreadOnly = false) {
  return apiRequest<NotificationListResp>({
    url: '/system/notifications',
    method: 'get',
    params: unreadOnly ? { unreadOnly: 'true' } : undefined,
  });
}

export function markSystemNotificationRead(id: number) {
  return apiRequest<{ read: boolean }>({
    url: `/system/notifications/${id}/read`,
    method: 'post',
  });
}

export function markAllSystemNotificationsRead() {
  return apiRequest<{ updatedCount: number }>({
    url: '/system/notifications/read-all',
    method: 'post',
  });
}

export function listSystemFileAssets(keyword?: string) {
  return apiRequest<FileAssetListResp>({
    url: '/system/files',
    method: 'get',
    params: keyword ? { keyword } : undefined,
  });
}

export function listSystemAPIKeys() {
  return apiRequest<{ items: SystemAPIKey[] }>({
    url: '/system/api-keys',
    method: 'get',
  });
}

export function createSystemAPIKey(data: {
  name: string;
  scopes?: string;
  expiresInDays?: number;
}) {
  return apiRequest<CreateAPIKeyResp>({
    url: '/system/api-keys',
    method: 'post',
    data,
  });
}

export function revokeSystemAPIKey(id: number) {
  return apiRequest<{ revoked: boolean }>({
    url: `/system/api-keys/${id}`,
    method: 'delete',
  });
}

export function listSystemScheduledJobs() {
  return apiRequest<{ items: SystemScheduledJob[] }>({
    url: '/system/jobs',
    method: 'get',
  });
}

export function triggerSystemScheduledJob(id: number) {
  return apiRequest<SystemScheduledJobLog>({
    url: `/system/jobs/${id}/trigger`,
    method: 'post',
  });
}
