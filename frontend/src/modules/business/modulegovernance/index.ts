import { defineModule } from '@duanxldragon/pantheon-base-ui';

export const ModuleGovernanceModule = defineModule({
  name: 'modulegovernance',
  scope: 'business',
  routes: [
    {
      path: 'business/module-governance',
      routeName: 'module-governance',
      titleKey: 'business.module_governance.menu.title',
      icon: 'settings',
      componentKey: 'business/modulegovernance/ModuleGovernancePage',
      pagePermission: 'business:module-governance:view',
    },
  ],
  menus: [
    {
      path: '/business/module-governance',
      titleKey: 'business.module_governance.menu.title',
      icon: 'settings',
      routeName: 'module-governance',
      module: 'business.module_governance',
    },
  ],
  permissions: [
    'business:module-governance:view',
    'business:module-governance:module:update',
    'business:module-governance:integration:update',
    'business:module-governance:diagnose:view',
  ],
  i18nNamespaces: ['business.module_governance'],
});
