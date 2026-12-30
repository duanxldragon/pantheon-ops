import type { ModuleConfig } from '../core/router/types';
import { CmdbModule } from './business/cmdb';
import { BizScopeModule } from './business/bizscope';
import { ApplicationsModule } from './business/applications';
import { DeployModule } from './business/deploy';
import { FiledistModule } from './business/filedist';
import { K8sModule } from './business/k8s';
import { CICDModule } from './business/cicd';
import { ObservabilityModule } from './business/observability';
import { OpsInitModule } from './business/opsinit';
import { ModuleGovernanceModule } from './business/modulegovernance';
import { applyBusinessModuleRouteGuards } from './business/modulegovernance/routeGuardRegistry';

export const overlayBusinessModules: ModuleConfig[] = [
  CmdbModule,
  BizScopeModule,
  ApplicationsModule,
  DeployModule,
  FiledistModule,
  K8sModule,
  CICDModule,
  ObservabilityModule,
  OpsInitModule,
  ModuleGovernanceModule,
];

// Overlay-owned extension point: enforce module activation on business routes
// without editing Base-owned App.tsx or RoutePermissionGuard.tsx.
applyBusinessModuleRouteGuards(overlayBusinessModules);
