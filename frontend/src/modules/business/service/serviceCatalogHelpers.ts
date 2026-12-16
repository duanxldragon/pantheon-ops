import type { EnvironmentOption } from '../bizscope/api';
import type { ServiceInstanceRow } from './api';

// Scopes without environment definitions keep the legacy dev/test/prod
// vocabulary that instance creation shipped with.
export const legacyEnvironmentOptions: EnvironmentOption[] = ['dev', 'test', 'prod'].map((value) => ({
  value,
  label: value,
  code: value,
  name: value,
}));

export const instanceTargetTypeColor = (value: string) => (value === 'k8s' ? 'purple' : 'cyan');

export const instanceObservedStateStatus = (value: string): 'success' | 'error' | 'warning' => {
  if (value === 'running') {
    return 'success';
  }
  if (value === 'failed') {
    return 'error';
  }
  return 'warning';
};

export const instanceObservedStateColor = (value: string) => {
  const status = instanceObservedStateStatus(value);
  if (status === 'success') {
    return 'green';
  }
  if (status === 'error') {
    return 'red';
  }
  return 'orange';
};

export const instanceHealthStateStatus = (value: string): 'success' | 'error' | 'neutral' => {
  if (value === 'healthy') {
    return 'success';
  }
  if (value === 'unhealthy') {
    return 'error';
  }
  return 'neutral';
};

export const instanceHealthStateColor = (value: string) => {
  const status = instanceHealthStateStatus(value);
  if (status === 'success') {
    return 'green';
  }
  if (status === 'error') {
    return 'red';
  }
  return 'gray';
};

export const resolveAllowedTargetTypes = (runtimeType?: string): Array<'vm' | 'k8s'> => {
  if (runtimeType === 'vm') {
    return ['vm'];
  }
  if (runtimeType === 'k8s') {
    return ['k8s'];
  }
  return ['vm', 'k8s'];
};

export function canDeployInstance(row: ServiceInstanceRow) {
  return (
    row.targetType === 'vm' &&
    row.hostId > 0 &&
    row.status === 'active' &&
    row.desiredState !== 'retired' &&
    row.observedState !== 'retired'
  );
}

const KNOWN_RUNTIME_TYPES = new Set(['vm', 'k8s', 'hybrid']);
const KNOWN_OBSERVED_STATES = new Set([
  'running',
  'failed',
  'pending',
  'deploying',
  'stopped',
  'retired',
  'unknown',
]);
const KNOWN_HEALTH_STATES = new Set(['healthy', 'unhealthy', 'degraded', 'unknown']);

export function translateRuntimeType(t: (key: string) => string, value?: string) {
  const normalized = (value || '').trim().toLowerCase();
  return KNOWN_RUNTIME_TYPES.has(normalized)
    ? t(`business.service.catalog.runtime.${normalized}`)
    : value || '-';
}

export function translateObservedState(t: (key: string) => string, value?: string) {
  const normalized = (value || '').trim().toLowerCase();
  return KNOWN_OBSERVED_STATES.has(normalized)
    ? t(`business.service.instance.state.${normalized}`)
    : value || '-';
}

export function translateHealthState(t: (key: string) => string, value?: string) {
  const normalized = (value || '').trim().toLowerCase();
  return KNOWN_HEALTH_STATES.has(normalized)
    ? t(`business.service.instance.health.${normalized}`)
    : value || '-';
}

export interface CatalogQuery {
  page: number;
  pageSize: number;
  keyword?: string;
  applicationId?: number;
  serviceId?: number;
  environment?: string;
  targetType?: string;
  status?: string;
  businessScopeId?: number;
}

export const initialQuery: CatalogQuery = { page: 1, pageSize: 20 };

export interface ApplicationFormValues {
  code: string;
  name: string;
  businessScopeId: number;
  owner?: string;
  remark?: string;
}

export interface ServiceFormValues {
  applicationId: number;
  code: string;
  name: string;
  runtimeType: string;
  description?: string;
}

export interface InstanceFormValues {
  serviceId: number;
  environment: string;
  targetType: 'vm' | 'k8s';
  hostId?: number;
  k8sClusterId?: number;
  namespace?: string;
  workloadKind?: string;
  workloadName?: string;
  desiredVersion?: string;
}
