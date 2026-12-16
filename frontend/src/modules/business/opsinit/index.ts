import { defineModule } from '@duanxldragon/pantheon-base-ui';

export const OpsInitModule = defineModule({
  name: 'opsinit',
  scope: 'business',
  routes: [
    {
      path: 'ops/workbench',
      routeName: 'ops-workbench',
      titleKey: 'business.opsinit.workbench.title',
      icon: 'dashboard',
      componentKey: 'business/opsinit/OpsWorkbench',
      pagePermission: 'business:opsinit:workbench:view',
    },
  ],
  workspace: {
    key: 'ops',
    titleKey: 'app.workspace.ops',
    homePath: '/ops/workbench',
    matchPaths: ['/ops', '/business'],
    permission: 'business:opsinit:workbench:view',
  },
  menus: [
    {
      path: '/ops/workbench',
      titleKey: 'business.opsinit.workbench.title',
      icon: 'dashboard',
      routeName: 'ops-workbench',
      module: 'business.opsinit',
    },
  ],
  permissions: ['business:opsinit:workbench:view'],
  i18nNamespaces: ['business.opsinit'],
});
