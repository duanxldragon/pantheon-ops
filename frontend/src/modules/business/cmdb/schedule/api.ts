import { apiRequest } from '../../../../api/request';
import {
  normalizeSchedulePreview,
  normalizeScheduleRow,
  normalizeScheduleRun,
  SCHEDULE_LIST_TIMEOUT_MS,
  SCHEDULE_PREVIEW_TIMEOUT_MS,
  SCHEDULE_RUN_TIMEOUT_MS,
  type ScheduleListQuery,
  type SchedulePayload,
  type SchedulePreviewPayload,
  type SchedulePreviewResponse,
  type ScheduleRow,
  type ScheduleRunRow,
} from './scheduleDsl';

export async function getScheduleList(
  params?: ScheduleListQuery,
  signal?: AbortSignal,
): Promise<ScheduleRow[]> {
  const result = await apiRequest<Partial<ScheduleRow>[]>({
    url: '/business/cmdb/schedules',
    method: 'get',
    params,
    signal,
    timeout: SCHEDULE_LIST_TIMEOUT_MS,
  });
  return Array.isArray(result) ? result.map((item) => normalizeScheduleRow(item)) : [];
}

export async function getScheduleDetail(id: number, signal?: AbortSignal): Promise<ScheduleRow> {
  const result = await apiRequest<Partial<ScheduleRow>>({
    url: `/business/cmdb/schedules/${id}`,
    method: 'get',
    signal,
    timeout: SCHEDULE_LIST_TIMEOUT_MS,
  });
  return normalizeScheduleRow(result);
}

export async function previewSchedule(
  data: SchedulePreviewPayload,
  signal?: AbortSignal,
): Promise<SchedulePreviewResponse> {
  const result = await apiRequest<Partial<SchedulePreviewResponse>>({
    url: '/business/cmdb/schedules/preview',
    method: 'post',
    data,
    signal,
    timeout: SCHEDULE_PREVIEW_TIMEOUT_MS,
    skipErrorMessage: true,
  });
  return normalizeSchedulePreview(result);
}

export function createSchedule(data: SchedulePayload) {
  return apiRequest<ScheduleRow>({
    url: '/business/cmdb/schedules',
    method: 'post',
    data,
    skipErrorMessage: true,
  });
}

export function updateSchedule(id: number, data: SchedulePayload) {
  return apiRequest<ScheduleRow>({
    url: `/business/cmdb/schedules/${id}`,
    method: 'put',
    data,
    skipErrorMessage: true,
  });
}

export function deleteSchedule(id: number) {
  return apiRequest<{ deleted: boolean }>({
    url: `/business/cmdb/schedules/${id}`,
    method: 'delete',
  });
}

export function setScheduleEnabled(id: number, enabled: boolean) {
  return apiRequest<ScheduleRow>({
    url: `/business/cmdb/schedules/${id}/state`,
    method: 'patch',
    data: { enabled },
    skipErrorMessage: true,
  });
}

export function runScheduleNow(id: number, signal?: AbortSignal) {
  return apiRequest<ScheduleRunRow>({
    url: `/business/cmdb/schedules/${id}/run`,
    method: 'post',
    signal,
    timeout: SCHEDULE_RUN_TIMEOUT_MS,
    skipErrorMessage: true,
  });
}

export async function listScheduleRuns(
  id: number,
  limit = 20,
  signal?: AbortSignal,
): Promise<ScheduleRunRow[]> {
  const result = await apiRequest<Partial<ScheduleRunRow>[]>({
    url: `/business/cmdb/schedules/${id}/runs`,
    method: 'get',
    params: { limit },
    signal,
    timeout: SCHEDULE_LIST_TIMEOUT_MS,
  });
  return Array.isArray(result) ? result.map((item) => normalizeScheduleRun(item)) : [];
}
