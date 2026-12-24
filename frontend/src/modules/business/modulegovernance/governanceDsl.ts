import type { StatusTone } from '../../../components';
import type { DesiredState, IntegrationRow, ModuleStateRow, RuntimeState } from './api';

export function moduleStatusTone(state: RuntimeState): StatusTone {
  switch (state) {
    case 'active':
      return 'success';
    case 'failed':
    case 'blocked':
      return 'error';
    case 'restart_required':
    case 'starting':
      return 'warning';
    default:
      return 'neutral';
  }
}

export function moduleRuntimeLabelKey(state: RuntimeState): string {
  return `business.module_governance.runtime.${state}`;
}

export function moduleDesiredLabelKey(state: DesiredState): string {
  return state === 'disabled'
    ? 'business.module_governance.desired.disabled'
    : 'business.module_governance.desired.enabled';
}

export function moduleDependencyOk(row: ModuleStateRow): boolean {
  return !row.dependencyStatus || row.dependencyStatus === 'ok';
}

export function integrationStatusLabelKey(row: IntegrationRow): string {
  return row.enabled
    ? 'business.module_governance.integration.enabled'
    : 'business.module_governance.integration.disabled';
}

export function integrationStatusTone(row: IntegrationRow): StatusTone {
  if (row.required) {
    return 'info';
  }
  return row.enabled ? 'success' : 'neutral';
}

export function integrationCanToggle(row: IntegrationRow): boolean {
  return !row.required;
}
