import type { StatusTone } from '../../../../components';
import type {
  ScriptKind,
  ScriptParamValues,
  ScriptParameterDef,
  ScriptRow,
} from '../script/scriptDsl';

export const SCHEDULE_MAX_HOSTS = 20;
export const SCHEDULE_PARAMS_MAX_BYTES = 16 * 1024;
export const SCHEDULE_PREVIEW_TIMEOUT_MS = 10_000;
// Backend run-now covers at most 10 minutes of execution plus response buffer.
export const SCHEDULE_RUN_TIMEOUT_MS = 11 * 60 * 1000 + 5_000;
export const SCHEDULE_LIST_TIMEOUT_MS = 15_000;

export const SCHEDULE_RUN_STATUSES = [
  'running',
  'success',
  'partial',
  'failed',
  'cancelled',
  'timeout',
] as const;

export type ScheduleRunStatus = (typeof SCHEDULE_RUN_STATUSES)[number];

export type ScheduleParamValues = ScriptParamValues;
export type ScheduleParamPayload = Record<string, string | number | boolean>;

export interface ScheduleRow {
  id: number;
  name: string;
  description: string;
  scriptId: number;
  scriptKey: string;
  scriptName: string;
  scriptKind: ScriptKind;
  scriptBuiltin: boolean;
  hostIds: number[];
  params: ScheduleParamValues;
  cronExpr: string;
  timezone: string;
  enabled: boolean;
  nextFireAt?: string;
  lastRunAt?: string;
  lastRunId: number;
  lastRunStatus: string;
  lastErrorKey: string;
  lastDurationMs: number;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SchedulePayload {
  name: string;
  description: string;
  scriptId: number;
  hostIds: number[];
  params: ScheduleParamPayload;
  cronExpr: string;
  timezone: string;
  enabled: boolean;
}

export interface ScheduleListQuery {
  keyword?: string;
  enabled?: string;
  scriptKind?: string;
}

export interface SchedulePreviewPayload {
  cronExpr: string;
  timezone: string;
}

export interface SchedulePreviewResponse {
  cronExpr: string;
  timezone: string;
  nextFireAt: string[];
}

export interface ScheduleHostResult {
  hostId: number;
  result: string;
  errorKey?: string;
  durationMs: number;
  exitCode?: number;
  outputBytes?: number;
  recordId?: number;
  inspectionOverallStatus?: string;
  checkCount?: number;
  passCount?: number;
  warnCount?: number;
  failCount?: number;
  unknownCount?: number;
}

export interface ScheduleRunRow {
  id: number;
  jobId: number;
  triggerSource: string;
  scheduledFor?: string;
  status: ScheduleRunStatus;
  hostCount: number;
  successCount: number;
  failedCount: number;
  errorKey: string;
  durationMs: number;
  operatorId?: number;
  hostResults: ScheduleHostResult[];
  startedAt: string;
  finishedAt?: string;
}

export function normalizeCronExpression(value: string): string {
  return value.trim().split(/\s+/).filter(Boolean).join(' ');
}

function normalizeScheduleParams(raw: unknown): ScheduleParamValues {
  const result: ScheduleParamValues = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return result;
  }
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      result[key] = value;
    }
  }
  return result;
}

function finiteNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function normalizeScheduleRow(raw: Partial<ScheduleRow>): ScheduleRow {
  const scriptKind: ScriptKind = raw.scriptKind === 'inspection' ? 'inspection' : 'command';
  return {
    id: finiteNumber(raw.id),
    name: String(raw.name || ''),
    description: String(raw.description || ''),
    scriptId: finiteNumber(raw.scriptId),
    scriptKey: String(raw.scriptKey || ''),
    scriptName: String(raw.scriptName || ''),
    scriptKind,
    scriptBuiltin: Boolean(raw.scriptBuiltin),
    hostIds: Array.isArray(raw.hostIds)
      ? raw.hostIds.map((item) => finiteNumber(item)).filter((item) => item > 0)
      : [],
    params: normalizeScheduleParams(raw.params),
    cronExpr: String(raw.cronExpr || ''),
    timezone: String(raw.timezone || 'UTC'),
    enabled: Boolean(raw.enabled),
    nextFireAt: raw.nextFireAt ? String(raw.nextFireAt) : undefined,
    lastRunAt: raw.lastRunAt ? String(raw.lastRunAt) : undefined,
    lastRunId: finiteNumber(raw.lastRunId),
    lastRunStatus: String(raw.lastRunStatus || ''),
    lastErrorKey: String(raw.lastErrorKey || ''),
    lastDurationMs: finiteNumber(raw.lastDurationMs),
    createdBy: String(raw.createdBy || ''),
    updatedBy: String(raw.updatedBy || ''),
    createdAt: String(raw.createdAt || ''),
    updatedAt: String(raw.updatedAt || ''),
  };
}

export function normalizeScheduleHostResult(raw: Partial<ScheduleHostResult>): ScheduleHostResult {
  return {
    hostId: finiteNumber(raw.hostId),
    result: String(raw.result || 'failed'),
    errorKey: raw.errorKey ? String(raw.errorKey) : undefined,
    durationMs: finiteNumber(raw.durationMs),
    exitCode:
      typeof raw.exitCode === 'number' && Number.isFinite(raw.exitCode) ? raw.exitCode : undefined,
    outputBytes:
      typeof raw.outputBytes === 'number' && Number.isFinite(raw.outputBytes)
        ? raw.outputBytes
        : undefined,
    recordId:
      typeof raw.recordId === 'number' && Number.isFinite(raw.recordId) ? raw.recordId : undefined,
    inspectionOverallStatus: raw.inspectionOverallStatus
      ? String(raw.inspectionOverallStatus)
      : undefined,
    checkCount:
      typeof raw.checkCount === 'number' && Number.isFinite(raw.checkCount)
        ? raw.checkCount
        : undefined,
    passCount:
      typeof raw.passCount === 'number' && Number.isFinite(raw.passCount) ? raw.passCount : undefined,
    warnCount:
      typeof raw.warnCount === 'number' && Number.isFinite(raw.warnCount) ? raw.warnCount : undefined,
    failCount:
      typeof raw.failCount === 'number' && Number.isFinite(raw.failCount) ? raw.failCount : undefined,
    unknownCount:
      typeof raw.unknownCount === 'number' && Number.isFinite(raw.unknownCount)
        ? raw.unknownCount
        : undefined,
  };
}

export function normalizeScheduleRun(raw: Partial<ScheduleRunRow>): ScheduleRunRow {
  const statusCandidate = String(raw.status || 'failed') as ScheduleRunStatus;
  const status = (SCHEDULE_RUN_STATUSES as readonly string[]).includes(statusCandidate)
    ? statusCandidate
    : 'failed';
  return {
    id: finiteNumber(raw.id),
    jobId: finiteNumber(raw.jobId),
    triggerSource: String(raw.triggerSource || 'cron'),
    scheduledFor: raw.scheduledFor ? String(raw.scheduledFor) : undefined,
    status,
    hostCount: finiteNumber(raw.hostCount),
    successCount: finiteNumber(raw.successCount),
    failedCount: finiteNumber(raw.failedCount),
    errorKey: String(raw.errorKey || ''),
    durationMs: finiteNumber(raw.durationMs),
    operatorId:
      typeof raw.operatorId === 'number' && Number.isFinite(raw.operatorId)
        ? raw.operatorId
        : undefined,
    hostResults: Array.isArray(raw.hostResults)
      ? raw.hostResults.map((item) => normalizeScheduleHostResult(item || {}))
      : [],
    startedAt: String(raw.startedAt || ''),
    finishedAt: raw.finishedAt ? String(raw.finishedAt) : undefined,
  };
}

export function normalizeSchedulePreview(raw: Partial<SchedulePreviewResponse>): SchedulePreviewResponse {
  return {
    cronExpr: String(raw.cronExpr || ''),
    timezone: String(raw.timezone || 'UTC'),
    nextFireAt: Array.isArray(raw.nextFireAt) ? raw.nextFireAt.map((item) => String(item)) : [],
  };
}

export function scriptAllowedForSchedule(
  script: Pick<ScriptRow, 'kind' | 'builtin' | 'status'>,
  canCommand: boolean,
  canInspect: boolean,
): boolean {
  if (script.status !== 'active') {
    return false;
  }
  if (script.kind === 'command') {
    return canCommand;
  }
  if (script.kind === 'inspection') {
    return canInspect && (canCommand || script.builtin);
  }
  return false;
}

export function filterScriptParamsForValues(
  defs: ScriptParameterDef[],
  values: ScheduleParamValues,
): ScheduleParamValues {
  const allowed = new Set(defs.map((def) => def.key));
  const filtered: ScheduleParamValues = {};
  for (const [key, value] of Object.entries(values)) {
    if (allowed.has(key) && value !== undefined) {
      filtered[key] = value;
    }
  }
  return filtered;
}

export function validateScheduleDraft(draft: {
  name: string;
  description: string;
  scriptId: number | undefined;
  hostIds: number[];
  cronExpr: string;
  timezone: string;
}): string | null {
  const name = draft.name.trim();
  if (!name) {
    return 'business.cmdb.schedule.nameRequired';
  }
  if ([...name].length > 100) {
    return 'business.cmdb.schedule.nameTooLong';
  }
  if ([...draft.description.trim()].length > 500) {
    return 'business.cmdb.schedule.descriptionTooLong';
  }
  if (!draft.scriptId || draft.scriptId <= 0) {
    return 'business.cmdb.schedule.scriptRequired';
  }
  if (draft.hostIds.length === 0) {
    return 'business.cmdb.schedule.hostsRequired';
  }
  if (draft.hostIds.length > SCHEDULE_MAX_HOSTS) {
    return 'business.cmdb.schedule.tooManyHosts';
  }
  const seen = new Set<number>();
  for (const id of draft.hostIds) {
    if (!Number.isFinite(id) || id <= 0 || seen.has(id)) {
      return 'business.cmdb.schedule.invalidHost';
    }
    seen.add(id);
  }
  const cron = normalizeCronExpression(draft.cronExpr);
  if (!cron || cron.split(' ').length !== 5) {
    return 'business.cmdb.schedule.cronInvalid';
  }
  const timezone = draft.timezone.trim();
  if (timezone.length > 64 || /[\0\r\n\t]/.test(timezone)) {
    return 'business.cmdb.schedule.timezoneInvalid';
  }
  return null;
}

export function scheduleEnabledTone(enabled: boolean): StatusTone {
  return enabled ? 'success' : 'neutral';
}

export function scheduleRunStatusTone(status: string): StatusTone {
  switch (status) {
    case 'success':
      return 'success';
    case 'partial':
    case 'timeout':
    case 'cancelled':
      return 'warning';
    case 'failed':
      return 'error';
    case 'running':
      return 'pending';
    default:
      return 'neutral';
  }
}

export function scheduleRunStatusLabelKey(status: string): string {
  return `business.cmdb.schedule.runStatus.${status || 'failed'}`;
}

export function scheduleTriggerLabelKey(trigger: string): string {
  return `business.cmdb.schedule.trigger.${trigger === 'manual' ? 'manual' : 'cron'}`;
}
