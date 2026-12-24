import { createElement, lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { RouteContentFallback } from '../../../components';
import { getRegisteredComponent } from '../../../core/router/componentRegistry';
import type { ModuleConfig, ModuleRouteConfig } from '../../../core/router/types';
import { BusinessModuleRouteGuard } from './RouteGuard';

function guardedComponent(
  route: ModuleRouteConfig,
  moduleId: string,
): LazyExoticComponent<ComponentType> {
  return lazy(() => {
    const Target = route.component ?? getRegisteredComponent(route.componentKey);
    const Guarded: ComponentType = () =>
      createElement(BusinessModuleRouteGuard, {
        moduleId,
        children: Target ? createElement(Target) : createElement(RouteContentFallback),
      });
    return Promise.resolve({ default: Guarded });
  });
}

/**
 * Overlay-owned route activation enforcement. Base's App.tsx and
 * RoutePermissionGuard stay untouched; business modules wrap their route
 * component here so disabled modules fail closed in the UI as well as the API.
 */
export function applyBusinessModuleRouteGuards(modules: ModuleConfig[]): void {
  const guarded = modules.map((module) => ({
    ...module,
    routes: module.routes.map((route) => ({
      ...route,
      component: guardedComponent(route, `business.${module.name}`),
    })) as ModuleRouteConfig[],
  }));
  modules.splice(0, modules.length, ...guarded);
}
