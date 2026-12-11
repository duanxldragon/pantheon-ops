import {
  getDeployComponentTemplateEntry,
  getDeployFixedTemplateCatalogEntry,
  isDeployComponentStepType,
  type DeployComponentStepType,
} from '../catalog';
import type { DeployPackageRow } from '../api';

export type TemplateStepType = 'package' | 'script' | DeployComponentStepType;

export const PLATFORM_SCRIPT_KEYS = ['linux', 'redhat', 'debian', 'ubuntu'] as const;

export type TemplateVariableEntry = {
  key?: string;
  value?: string;
};

export type TemplateFormValues = {
  name: string;
  version: string;
  category?: string;
  status: 'enabled' | 'disabled';
  executionMode: 'fixed' | 'orchestrated';
  defaultAction: 'install' | 'uninstall' | 'upgrade' | 'reinstall';
  packageId?: number;
  description?: string;
  parameterValues?: Record<string, string>;
  variableEntries?: TemplateVariableEntry[];
  parameterSchemaJson?: string;
  steps?: Array<{
    stepCode?: string;
    stepName?: string;
    stepType?: TemplateStepType;
    packageId?: number;
    savedPackage?: { id: number; name?: string; version?: string; params?: Record<string, unknown> };
    action?: 'install' | 'uninstall' | 'upgrade' | 'reinstall';
    parameterValues?: Record<string, string>;
    scriptContent?: string;
    precheckCommand?: string;
    postcheckCommand?: string;
    dependencies?: string[];
    conditionType?: string;
    conditionParamKey?: string;
    conditionParamValue?: string;
    failurePolicy?: string;
    continueOnHostFailure?: boolean;
    platformScripts?: Record<string, string>;
    platformScriptsJson?: string;
  }>;
};

export function stringifyValue(value: unknown, fallback: string): string {
  if (value == null) {
    return fallback;
  }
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

export function buildTemplateDefaultParams(values?: Record<string, string>) {
  const result: Record<string, unknown> = {};
  Object.entries(values || {}).forEach(([key, value]) => {
    if ((value || '').trim()) {
      result[key] = value.trim();
    }
  });
  return result;
}

export type TemplateJsonObjectResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; error: string };

export function parseTemplateJsonObject(value: unknown, allowEmpty: boolean): TemplateJsonObjectResult {
  if (value != null && typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
    return { ok: false, error: 'must be a JSON object' };
  }
  const raw = (value == null ? '' : String(value)).trim();
  if (!raw) {
    return allowEmpty ? { ok: true, value: {} } : { ok: false, error: 'JSON is required' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'must be a JSON object' };
  }
  return { ok: true, value: parsed as Record<string, unknown> };
}

export function platformScriptsShapeValid(value: Record<string, unknown>) {
  return Object.entries(value).every(([key, script]) => (
    key.trim() !== '' && key.trim() !== '_invalid' && typeof script === 'string' && script.trim() !== ''
  ));
}

export function parseTemplateVariables(value?: string): Record<string, unknown> {
  const parsed = parseTemplateJsonObject(value, true);
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }
  return parsed.value;
}

export function buildTemplateStepParams(
  step: NonNullable<TemplateFormValues['steps']>[number],
  pkg: DeployPackageRow | undefined,
  defaults: Record<string, unknown>,
  savedPackageParams?: Record<string, unknown>,
) {
  const stepType = step.stepType || 'package';
  if (stepType === 'script') {
    return { ...defaults };
  }
  const entry = isDeployComponentStepType(stepType)
    ? getDeployComponentTemplateEntry(stepType)
    : getDeployFixedTemplateCatalogEntry(pkg?.templateCode);
  if (!entry) {
    return stepType === 'package' ? savedPackageParams ?? {} : {};
  }
  const result: Record<string, unknown> = { ...defaults };
  Object.entries(step.parameterValues || {}).forEach(([key, value]) => {
    if ((value || '').trim()) {
      result[key] = value.trim();
    }
  });
  return result;
}

export function toTemplateVariableEntries(schema?: Record<string, unknown>): TemplateVariableEntry[] {
  return Object.entries(schema || {}).map(([key, value]) => ({
    key,
    value: stringifyValue(value, ''),
  }));
}

export function serializeTemplateVariableEntries(entries?: TemplateVariableEntry[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const entry of entries || []) {
    const key = (entry?.key || '').trim();
    if (!key) continue;
    result[key] = (entry?.value ?? '').trim();
  }
  return result;
}

export function extractPlatformScripts(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const trimmedKey = key.trim();
    if (!trimmedKey || trimmedKey === '_invalid' || typeof value !== 'string') continue;
    result[trimmedKey] = value;
  }
  return result;
}

export function serializePlatformScripts(scripts?: Record<string, string>): Record<string, string> | undefined {
  if (!scripts) return undefined;
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(scripts)) {
    const trimmedKey = key.trim();
    const trimmedVal = (value || '').trim();
    if (!trimmedKey || trimmedKey === '_invalid' || !trimmedVal) continue;
    result[trimmedKey] = trimmedVal;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

export function buildTemplateStepConfig(
  step: NonNullable<TemplateFormValues['steps']>[number],
  stepType: TemplateStepType,
) {
  if (stepType !== 'script') {
    return {};
  }
  const result: Record<string, unknown> = {};
  if ((step.scriptContent || '').trim()) {
    result.script = step.scriptContent?.trim();
  }
  if ((step.precheckCommand || '').trim()) {
    result.precheckCommand = step.precheckCommand?.trim();
  }
  if ((step.postcheckCommand || '').trim()) {
    result.postcheckCommand = step.postcheckCommand?.trim();
  }
  const structuredScripts = serializePlatformScripts(step.platformScripts);
  if (structuredScripts) {
    result.platformScripts = structuredScripts;
  } else if ((step.platformScriptsJson || '').trim()) {
    const parsed = parseTemplateJsonObject(step.platformScriptsJson, false);
    if (!parsed.ok || !platformScriptsShapeValid(parsed.value)) {
      throw new Error(parsed.ok ? 'platformScripts values must be non-empty strings' : parsed.error);
    }
    result.platformScripts = parsed.value;
  }
  return result;
}

export function buildTemplateStepCondition(step: NonNullable<TemplateFormValues['steps']>[number]) {
  const type = (step.conditionType || 'always').trim();
  const condition: Record<string, unknown> = { type };
  if (type === 'param_equals') {
    condition.key = (step.conditionParamKey || '').trim();
    condition.value = (step.conditionParamValue || '').trim();
  }
  return condition;
}

export function stringArrayValue(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String).filter(Boolean) : [];
}

export function readConfigField(value: unknown, key: string): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  return (value as Record<string, unknown>)[key];
}

export function buildInitialTemplateValues(values: Record<string, unknown>) {
  const result: Record<string, string> = {};
  Object.entries(values || {}).forEach(([key, value]) => {
    if (value == null) {
      return;
    }
    result[key] = stringifyValue(value, '');
  });
  return result;
}
