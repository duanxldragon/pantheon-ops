import { isForbiddenRequestError, isRequestError } from '../../../../api/request';
import type { EnvironmentOption } from '../../bizscope/api';
import type { HostRow } from '../../cmdb/host/api';
import type { ServiceInstanceRow } from '../../applications/api';
import { deployFixedTemplateCatalog } from '../catalog';
import type {
  DeployTargetResolution,
  DeployTaskPayload,
  DeployTaskRow,
  StartDeployTaskPayload,
} from '../api';

const TEMPLATE_PARAM_LABEL_KEY_MAP: Record<string, string> = Object.fromEntries(
  deployFixedTemplateCatalog.flatMap((entry) => entry.parameters.map((param) => [param.key, param.labelKey])),
);

export function stringifyParamValue(value: unknown, fallback: string): string {
  if (value == null) return fallback;
  if (typeof value === 'object' || typeof value === 'function') {
    return JSON.stringify(value) ?? fallback;
  }
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint' ||
    typeof value === 'symbol'
  ) {
    return String(value);
  }
  return fallback;
}

export function buildInitialTaskTemplateParams(schema: Record<string, unknown>) {
  const result: Record<string, string> = {};
  Object.entries(schema || {}).forEach(([key, value]) => {
    if (value == null) return;
    result[key] = stringifyParamValue(value, '');
  });
  return result;
}

export function buildTemplateParamLabel(t: (key: string) => string, key: string) {
  const labelKey = TEMPLATE_PARAM_LABEL_KEY_MAP[key];
  return labelKey ? t(labelKey) : key;
}

export type HostContextStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'unassigned'
  | 'ineligible'
  | 'out-of-scope'
  | 'forbidden'
  | 'not-found'
  | 'error';

export type VerifiedEnvironmentStatus = 'unique' | 'ambiguous' | 'missing';

export interface VerifiedEnvironmentState {
  status: VerifiedEnvironmentStatus;
  value?: string;
  label?: string;
  source?: 'bizscope-env' | 'bizscope-default' | 'service-instance' | 'manual';
  options: Array<{ code: string; name: string }>;
}

export interface HostDeployContext {
  status: HostContextStatus;
  hostId?: number;
  host?: HostRow;
  businessScopeId?: number;
  businessScopeName?: string;
  resolution?: DeployTargetResolution | null;
  environment: VerifiedEnvironmentState;
  linkedInstances: ServiceInstanceRow[];
}

export interface PendingStartIntent {
  taskId: number;
  taskStateVersion?: string;
  requestKey: string;
  intentVersion: string;
  expiresAt: string;
  payload: StartDeployTaskPayload;
  savedAt: string;
}

export interface PendingMonitoringIntent {
  taskId: number;
  hostId: number;
  hostIp: string;
  hostname: string;
  businessScopeId: number;
  port: number;
  metricsPath: string;
}

const HOST_FINGERPRINT_STORAGE_PREFIX = 'pantheon.cmdb.host.fingerprint.';
const PENDING_START_STORAGE_PREFIX = 'pantheon.deploy.pendingStart.';
const PENDING_MONITORING_STORAGE_PREFIX = 'pantheon.deploy.pendingMonitoring.';

export function readRememberedHostFingerprint(hostId?: number): string {
  if (!hostId || hostId <= 0) return '';
  try {
    return globalThis.sessionStorage?.getItem(`${HOST_FINGERPRINT_STORAGE_PREFIX}${hostId}`) || '';
  } catch {
    return '';
  }
}

export function writeRememberedHostFingerprint(hostId?: number, fingerprint?: string): void {
  if (!hostId || hostId <= 0) return;
  const trimmed = (fingerprint || '').trim();
  if (!trimmed) return;
  try {
    globalThis.sessionStorage?.setItem(`${HOST_FINGERPRINT_STORAGE_PREFIX}${hostId}`, trimmed);
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}

export function readPendingStartIntent(taskId: number): PendingStartIntent | null {
  if (!Number.isSafeInteger(taskId) || taskId <= 0) return null;
  try {
    const raw = globalThis.sessionStorage?.getItem(`${PENDING_START_STORAGE_PREFIX}${taskId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingStartIntent>;
    if (
      parsed.taskId !== taskId ||
      typeof parsed.requestKey !== 'string' ||
      !parsed.requestKey.trim() ||
      typeof parsed.intentVersion !== 'string' ||
      !parsed.intentVersion.trim()
    ) {
      return null;
    }
    return {
      taskId: parsed.taskId,
      taskStateVersion: typeof parsed.taskStateVersion === 'string' ? parsed.taskStateVersion : undefined,
      requestKey: parsed.requestKey,
      intentVersion: parsed.intentVersion,
      expiresAt: typeof parsed.expiresAt === 'string' ? parsed.expiresAt : '',
      payload: parsed.payload && typeof parsed.payload === 'object' ? parsed.payload : {},
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
    };
  } catch {
    return null;
  }
}

export function writePendingStartIntent(intent: PendingStartIntent): void {
  try {
    globalThis.sessionStorage?.setItem(
      `${PENDING_START_STORAGE_PREFIX}${intent.taskId}`,
      JSON.stringify(intent),
    );
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}

export function clearPendingStartIntent(taskId: number): void {
  try {
    globalThis.sessionStorage?.removeItem(`${PENDING_START_STORAGE_PREFIX}${taskId}`);
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}

export function readPendingMonitoringIntent(taskId: number): PendingMonitoringIntent | null {
  if (!Number.isSafeInteger(taskId) || taskId <= 0) return null;
  try {
    const raw = globalThis.sessionStorage?.getItem(`${PENDING_MONITORING_STORAGE_PREFIX}${taskId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingMonitoringIntent>;
    if (
      parsed.taskId !== taskId ||
      typeof parsed.hostId !== 'number' ||
      parsed.hostId <= 0 ||
      typeof parsed.hostIp !== 'string' ||
      !parsed.hostIp.trim()
    ) {
      return null;
    }
    return {
      taskId: parsed.taskId,
      hostId: parsed.hostId,
      hostIp: parsed.hostIp.trim(),
      hostname: typeof parsed.hostname === 'string' ? parsed.hostname : '',
      businessScopeId: typeof parsed.businessScopeId === 'number' ? parsed.businessScopeId : 0,
      port: typeof parsed.port === 'number' && parsed.port > 0 ? parsed.port : 9100,
      metricsPath: typeof parsed.metricsPath === 'string' && parsed.metricsPath.trim() ? parsed.metricsPath.trim() : '/metrics',
    };
  } catch {
    return null;
  }
}

export function writePendingMonitoringIntent(intent: PendingMonitoringIntent): void {
  if (!Number.isSafeInteger(intent.taskId) || intent.taskId <= 0) return;
  try {
    globalThis.sessionStorage?.setItem(
      `${PENDING_MONITORING_STORAGE_PREFIX}${intent.taskId}`,
      JSON.stringify(intent),
    );
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}

export function clearPendingMonitoringIntent(taskId: number): void {
  try {
    globalThis.sessionStorage?.removeItem(`${PENDING_MONITORING_STORAGE_PREFIX}${taskId}`);
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}

export function isHostDeployableStatus(status?: string): boolean {
  return status === 'online' || status === 'assigned';
}

export function isUnknownTransportError(error: unknown): boolean {
  if (!isRequestError(error)) return false;
  if (error.kind === 'network' || error.kind === 'timeout') return true;
  return error.status !== undefined && error.status >= 502 && error.status <= 504;
}

export function classifyPreviewStartError(error: unknown): 'forbidden' | 'unknown' | 'stale' {
  if (isForbiddenRequestError(error)) return 'forbidden';
  if (isUnknownTransportError(error)) return 'unknown';
  return 'stale';
}

function normalizeUniqueEnvOptions(
  envOptions?: EnvironmentOption[],
): Array<{ code: string; name: string }> {
  const normalizedOptions = (envOptions || [])
    .map((item) => ({
      code: (item.code || item.value || '').trim(),
      name: (item.name || item.label || item.code || item.value || '').trim(),
    }))
    .filter((item) => item.code !== '');

  const uniqueOptionMap = new Map<string, { code: string; name: string }>();
  for (const option of normalizedOptions) {
    if (!uniqueOptionMap.has(option.code)) {
      uniqueOptionMap.set(option.code, option);
    }
  }
  return [...uniqueOptionMap.values()];
}

function extractActiveInstanceEnvs(hostInstances?: ServiceInstanceRow[]): string[] {
  return [
    ...new Set(
      (hostInstances || [])
        .filter((inst) => inst.status !== 'retired' && inst.status !== 'disabled')
        .map((inst) => (inst.environment || '').trim())
        .filter(Boolean),
    ),
  ];
}

function extractHostEnvLabels(host?: Pick<HostRow, 'labelValues'> | null): string[] {
  return [
    ...new Set(
      (host?.labelValues || [])
        .filter((entry) => ['env', 'environment'].includes(entry.key.trim().toLowerCase()))
        .map((entry) => entry.val.trim())
        .filter(Boolean),
    ),
  ];
}

function resolveMultiOptionEnvironment(
  options: Array<{ code: string; name: string }>,
  activeInstanceEnvs: string[],
  hostEnvLabels: string[],
): VerifiedEnvironmentState {
  if (activeInstanceEnvs.length === 1) {
    const matched = options.find((opt) => opt.code === activeInstanceEnvs[0]);
    if (matched) {
      return {
        status: 'unique',
        value: matched.code,
        label: matched.name,
        source: 'service-instance',
        options,
      };
    }
  }

  if (hostEnvLabels.length === 1) {
    const matched = options.find((opt) => opt.code === hostEnvLabels[0]);
    if (matched) {
      return {
        status: 'unique',
        value: matched.code,
        label: matched.name,
        source: 'bizscope-env',
        options,
      };
    }
  }

  return {
    status: 'ambiguous',
    options,
  };
}

function resolveFallbackEnvironment(
  activeInstanceEnvs: string[],
  scopeEnvironment?: string,
): VerifiedEnvironmentState {
  if (activeInstanceEnvs.length === 1) {
    const code = activeInstanceEnvs[0];
    return {
      status: 'unique',
      value: code,
      label: code,
      source: 'service-instance',
      options: [{ code, name: code }],
    };
  }

  if (activeInstanceEnvs.length > 1) {
    return {
      status: 'ambiguous',
      options: activeInstanceEnvs.map((code) => ({ code, name: code })),
    };
  }

  const scopeEnv = (scopeEnvironment || '').trim();
  if (scopeEnv) {
    return {
      status: 'unique',
      value: scopeEnv,
      label: scopeEnv,
      source: 'bizscope-default',
      options: [{ code: scopeEnv, name: scopeEnv }],
    };
  }

  return {
    status: 'missing',
    options: [],
  };
}

export function deriveVerifiedEnvironment(args: {
  envOptions?: EnvironmentOption[];
  scopeEnvironment?: string;
  host?: Pick<HostRow, 'labelValues'> | null;
  hostInstances?: ServiceInstanceRow[];
}): VerifiedEnvironmentState {
  const options = normalizeUniqueEnvOptions(args.envOptions);
  const activeInstanceEnvs = extractActiveInstanceEnvs(args.hostInstances);

  if (options.length === 1) {
    return {
      status: 'unique',
      value: options[0].code,
      label: options[0].name,
      source: 'bizscope-env',
      options,
    };
  }

  if (options.length > 1) {
    return resolveMultiOptionEnvironment(
      options,
      activeInstanceEnvs,
      extractHostEnvLabels(args.host),
    );
  }

  return resolveFallbackEnvironment(activeInstanceEnvs, args.scopeEnvironment);
}

function sameSortedIds(left: number[] | undefined, right: number[] | undefined): boolean {
  const a = [...new Set(left || [])].sort((x, y) => x - y);
  const b = [...new Set(right || [])].sort((x, y) => x - y);
  if (a.length !== b.length) return false;
  return a.every((value, idx) => value === b[idx]);
}

function isCreatedOnOrAfter(createdAt: string | undefined, minCreatedAtMs: number | undefined): boolean {
  if (minCreatedAtMs === undefined || !createdAt) return true;
  const createdMs = Date.parse(createdAt);
  return !Number.isFinite(createdMs) || createdMs >= minCreatedAtMs;
}

function matchesSubmittedArtifact(row: DeployTaskRow, submitted: DeployTaskPayload): boolean {
  if (submitted.templateId) {
    return row.templateId === submitted.templateId;
  }
  if (submitted.packageId) {
    return row.packageId === submitted.packageId;
  }
  return true;
}

function isMatchingSavedDraft(
  row: DeployTaskRow,
  submitted: DeployTaskPayload,
  minCreatedAtMs?: number,
): boolean {
  const matchesBaseFields =
    row.status === 'draft' &&
    row.name === submitted.name &&
    row.targetType === submitted.targetType &&
    row.executorType === submitted.executorType &&
    (row.action || 'install') === (submitted.action || 'install') &&
    (row.remark || '') === (submitted.remark || '');
  if (!matchesBaseFields) return false;
  if (!isCreatedOnOrAfter(row.createdAt, minCreatedAtMs)) return false;
  if (submitted.targetType === 'host' && row.businessScopeId !== (submitted.businessScopeId || 0)) {
    return false;
  }
  if (!matchesSubmittedArtifact(row, submitted)) return false;
  return sameSortedIds(row.targetIds, submitted.targetIds);
}

export function findMatchingDraftAfterUnknownSave(
  items: DeployTaskRow[],
  submitted: DeployTaskPayload,
  minCreatedAtMs?: number,
): DeployTaskRow | null {
  const matches = items.filter((row) => isMatchingSavedDraft(row, submitted, minCreatedAtMs));
  return matches.length === 1 ? matches[0] : null;
}

export function isPayloadEqualForStart(
  left: StartDeployTaskPayload,
  right: StartDeployTaskPayload,
): boolean {
  return (
    (left.credentialRefId || 0) === (right.credentialRefId || 0) &&
    (left.timeoutSeconds || 0) === (right.timeoutSeconds || 0) &&
    (left.hostFingerprint || '').trim() === (right.hostFingerprint || '').trim() &&
    Boolean(left.autoPinHostKey) === Boolean(right.autoPinHostKey)
  );
}
