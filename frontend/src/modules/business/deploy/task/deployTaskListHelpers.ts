import { Message } from '@arco-design/web-react';
import type { TFunction } from 'i18next';
import type { GroupRow } from '../../cmdb/group/api';
import type {
  DeployTaskPayload,
  DeployTaskRow,
  DeployTargetResolution,
} from '../api';
import type { PostDeployLinkageState, TaskFormValues } from './DeployTaskWorkbenchModal';
import { buildTaskSecretSubmission } from './deployTaskSecretParams';
import { stringifyParamValue, type HostDeployContext } from './deployWorkbenchState';

export const IDLE_HOST_CONTEXT: HostDeployContext = {
  status: 'idle',
  environment: { status: 'missing', options: [] },
  linkedInstances: [],
};

export const DEFAULT_POST_DEPLOY_LINKAGE: PostDeployLinkageState = {
  linkServiceEnabled: false,
  serviceMode: 'existing',
  existingInstanceId: undefined,
  applicationId: undefined,
  newServiceName: '',
  enrollMonitoringEnabled: false,
  monitoringPort: 9100,
  monitoringMetricsPath: '/metrics',
};

export function buildSafeServiceCode(name: string): string {
  let slug = name
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-');
  while (slug.startsWith('-')) {
    slug = slug.slice(1);
  }
  slug = slug.slice(0, 32);
  while (slug.endsWith('-')) {
    slug = slug.slice(0, -1);
  }
  return `${slug || 'svc'}-${Date.now().toString(36)}`;
}

export function buildTaskTemplateParams(
  params: Record<string, string> | undefined,
  schema: Record<string, unknown>,
) {
  const result: Record<string, string> = {};
  Object.entries(schema || {}).forEach(([key, value]) => {
    const currentValue = params?.[key];
    if (typeof currentValue === 'string' && currentValue.trim()) {
      result[key] = currentValue.trim();
      return;
    }
    if (value != null) {
      const trimmed = stringifyParamValue(value, '').trim();
      if (trimmed) {
        result[key] = trimmed;
      }
    }
  });
  return result;
}

export function flattenGroups(groups: GroupRow[]): GroupRow[] {
  return groups.flatMap((group) => [group, ...flattenGroups(group.children || [])]);
}

export interface BuildTaskPayloadOptions {
  readonly values: TaskFormValues;
  readonly targetType: 'host' | 'group';
  readonly selectedBusinessScopeId?: number;
  readonly hostContext: HostDeployContext;
  readonly targetResolution: DeployTargetResolution | null;
  readonly activeDraft: DeployTaskRow | null;
  readonly runtimeParameterSchema: Record<string, unknown>;
  readonly runtimeSecretFieldMap: Record<string, string>;
  readonly t: TFunction;
}

function resolveTargetIds(
  values: TaskFormValues,
  resolvedTargetType: 'host' | 'group',
  targetResolution: DeployTargetResolution | null,
  hostContext: HostDeployContext,
): number[] {
  if (Array.isArray(values.targetIds) && values.targetIds.length > 0) {
    return values.targetIds;
  }
  if (resolvedTargetType !== 'host') {
    return [];
  }
  if (targetResolution) {
    return targetResolution.hosts.map((item) => item.id);
  }
  if (
    hostContext?.status === 'ready' &&
    typeof hostContext.hostId === 'number' &&
    hostContext.hostId > 0
  ) {
    return [hostContext.hostId];
  }
  return [];
}

function isHostTargetResolutionReady(
  targetResolution: DeployTargetResolution | null,
  resolvedBusinessScopeId: number | undefined,
  resolvedTargetIds: number[],
): boolean {
  if (!targetResolution || !resolvedBusinessScopeId) {
    return false;
  }
  if (targetResolution.selection.businessScopeId !== resolvedBusinessScopeId) {
    return false;
  }
  if (targetResolution.unavailableCount > 0 || targetResolution.ineligibleCount > 0) {
    return false;
  }
  return targetResolution.hosts.length > 0 && resolvedTargetIds.length > 0;
}

function applyTaskRuntimeParameters(
  payload: DeployTaskPayload,
  values: TaskFormValues,
  runtimeParameterSchema: Record<string, unknown>,
  runtimeSecretFieldMap: Record<string, string>,
  activeDraft: DeployTaskRow | null,
): void {
  if (Object.keys(runtimeParameterSchema).length > 0) {
    payload.templateParams = {
      action: values.action || 'install',
      ...buildTaskTemplateParams(values.templateParams, runtimeParameterSchema),
    };
  } else if (activeDraft) {
    payload.templateParams = {};
  }
  if (!payload.templateParams) {
    return;
  }

  const secretSubmission = buildTaskSecretSubmission(
    values.templateParams,
    runtimeSecretFieldMap,
    activeDraft,
  );
  for (const key of Object.keys(runtimeSecretFieldMap)) {
    delete payload.templateParams[key];
  }
  for (const [key, val] of Object.entries(secretSubmission.templateParams)) {
    payload.templateParams[key] = val;
  }
  if (Object.keys(secretSubmission.secretParams).length > 0) {
    payload.secretParams = secretSubmission.secretParams;
  }
}

export function buildTaskPayloadFromValidatedValues({
  values,
  targetType,
  selectedBusinessScopeId,
  hostContext,
  targetResolution,
  activeDraft,
  runtimeParameterSchema,
  runtimeSecretFieldMap,
  t,
}: BuildTaskPayloadOptions): DeployTaskPayload | null {
  const resolvedTargetType: 'host' | 'group' = values.targetType ?? targetType;
  const isHostTarget = resolvedTargetType === 'host';
  const resolvedBusinessScopeId = isHostTarget
    ? (values.businessScopeId ?? selectedBusinessScopeId ?? hostContext?.businessScopeId)
    : undefined;
  const resolvedTargetIds = resolveTargetIds(
    values,
    resolvedTargetType,
    targetResolution,
    hostContext,
  );
  if (
    isHostTarget &&
    !isHostTargetResolutionReady(targetResolution, resolvedBusinessScopeId, resolvedTargetIds)
  ) {
    Message.warning(t('business.deploy.selection.required'));
    return null;
  }
  const payload: DeployTaskPayload = {
    name: values.name,
    action: values.action,
    targetType: resolvedTargetType,
    targetIds: resolvedTargetIds,
    executorType: values.executorType,
    targetSelection: isHostTarget ? targetResolution?.selection : undefined,
    scopeVersion: isHostTarget ? targetResolution?.scopeVersion : undefined,
    businessScopeId: isHostTarget ? resolvedBusinessScopeId : undefined,
    remark: values.remark,
  };
  if (values.sourceKind === 'template') {
    payload.templateId = values.templateId;
  } else {
    payload.packageId = values.packageId as number;
  }
  applyTaskRuntimeParameters(
    payload,
    values,
    runtimeParameterSchema,
    runtimeSecretFieldMap,
    activeDraft,
  );
  return payload;
}
