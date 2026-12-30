import { apiRequest } from '../../../api/request';

export type DesiredState = 'enabled' | 'disabled';
export type RuntimeState =
  | 'starting'
  | 'active'
  | 'blocked'
  | 'failed'
  | 'restart_required'
  | 'disabled';

export interface ModuleStateRow {
  moduleId: string;
  desiredState: DesiredState;
  runtimeState: RuntimeState;
  configVersion: number;
  lastStartedAt?: string;
  lastErrorCode?: string;
  lastErrorMessage?: string;
  restartRequired: boolean;
  dependencyStatus: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface ModulePlanEntry {
  moduleId: string;
  desiredState: DesiredState;
  runtimeState: RuntimeState;
  entryMounted: boolean;
  dependents: string[];
  runningTasks: string[];
  inFlightTaskCount: number;
  blockReasons: string[];
  safeStopReady: boolean;
}

export interface IntegrationRow {
  integrationId: string;
  sourceModule: string;
  targetModule: string;
  capability: string;
  enabled: boolean;
  required: boolean;
  configSchemaVersion: number;
  configScope: string;
  validationStatus: string;
  lastValidationError?: string;
  changedBy?: string;
  changedAt?: string;
}

const TIMEOUT_MS = 15_000;

function normalizeModuleRow(raw: Partial<ModuleStateRow>): ModuleStateRow {
  return {
    moduleId: String(raw.moduleId || ''),
    desiredState: raw.desiredState === 'disabled' ? 'disabled' : 'enabled',
    runtimeState: (raw.runtimeState || 'active') as RuntimeState,
    configVersion: Number(raw.configVersion) || 1,
    lastStartedAt: raw.lastStartedAt ? String(raw.lastStartedAt) : undefined,
    lastErrorCode: raw.lastErrorCode ? String(raw.lastErrorCode) : undefined,
    lastErrorMessage: raw.lastErrorMessage ? String(raw.lastErrorMessage) : undefined,
    restartRequired: Boolean(raw.restartRequired),
    dependencyStatus: String(raw.dependencyStatus || 'ok'),
    updatedBy: raw.updatedBy ? String(raw.updatedBy) : undefined,
    updatedAt: raw.updatedAt ? String(raw.updatedAt) : undefined,
  };
}

function normalizeIntegrationRow(raw: Partial<IntegrationRow>): IntegrationRow {
  return {
    integrationId: String(raw.integrationId || ''),
    sourceModule: String(raw.sourceModule || ''),
    targetModule: String(raw.targetModule || ''),
    capability: String(raw.capability || ''),
    enabled: Boolean(raw.enabled),
    required: Boolean(raw.required),
    configSchemaVersion: Number(raw.configSchemaVersion) || 1,
    configScope: String(raw.configScope || 'instance'),
    validationStatus: String(raw.validationStatus || 'valid'),
    lastValidationError: raw.lastValidationError ? String(raw.lastValidationError) : undefined,
    changedBy: raw.changedBy ? String(raw.changedBy) : undefined,
    changedAt: raw.changedAt ? String(raw.changedAt) : undefined,
  };
}

export async function getModules(signal?: AbortSignal): Promise<ModuleStateRow[]> {
  const result = await apiRequest<Partial<ModuleStateRow>[]>({
    url: '/business/module-governance/modules',
    method: 'get',
    signal,
    timeout: TIMEOUT_MS,
  });
  return Array.isArray(result) ? result.map(normalizeModuleRow) : [];
}

function normalizePlanEntry(raw: Partial<ModulePlanEntry>): ModulePlanEntry {
  return {
    moduleId: String(raw.moduleId || ''),
    desiredState: raw.desiredState === 'disabled' ? 'disabled' : 'enabled',
    runtimeState: (raw.runtimeState || 'active') as RuntimeState,
    entryMounted: Boolean(raw.entryMounted),
    dependents: Array.isArray(raw.dependents) ? raw.dependents.map(String) : [],
    runningTasks: Array.isArray(raw.runningTasks) ? raw.runningTasks.map(String) : [],
    inFlightTaskCount: Number(raw.inFlightTaskCount) || 0,
    blockReasons: Array.isArray(raw.blockReasons) ? raw.blockReasons.map(String) : [],
    safeStopReady: Boolean(raw.safeStopReady),
  };
}

export async function getModulePlanEntries(signal?: AbortSignal): Promise<ModulePlanEntry[]> {
  const result = await apiRequest<{ planEntries?: Partial<ModulePlanEntry>[] }>({
    url: '/business/module-governance/diagnostics',
    method: 'get',
    signal,
    timeout: TIMEOUT_MS,
  });
  const entries = Array.isArray(result?.planEntries) ? result.planEntries : [];
  return entries.map(normalizePlanEntry);
}

export async function setModuleDesiredState(
  moduleId: string,
  desiredState: DesiredState,
): Promise<ModuleStateRow> {
  const result = await apiRequest<Partial<ModuleStateRow>>({
    url: `/business/module-governance/modules/${encodeURIComponent(moduleId)}/state`,
    method: 'put',
    data: { desiredState },
    skipErrorMessage: true,
  });
  return normalizeModuleRow(result);
}

export async function getIntegrations(signal?: AbortSignal): Promise<IntegrationRow[]> {
  const result = await apiRequest<Partial<IntegrationRow>[]>({
    url: '/business/module-governance/integrations',
    method: 'get',
    signal,
    timeout: TIMEOUT_MS,
  });
  return Array.isArray(result) ? result.map(normalizeIntegrationRow) : [];
}

export async function setIntegrationEnabled(
  integrationId: string,
  enabled: boolean,
): Promise<IntegrationRow> {
  const result = await apiRequest<Partial<IntegrationRow>>({
    url: `/business/module-governance/integrations/${encodeURIComponent(integrationId)}`,
    method: 'put',
    data: { enabled },
    skipErrorMessage: true,
  });
  return normalizeIntegrationRow(result);
}
