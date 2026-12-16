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
      pagePermission: 'business:deploy:task:view',
    },
  ],
  workspace: {
    key: 'ops',
    titleKey: 'app.workspace.ops',
    homePath: '/ops/workbench',
    matchPaths: ['/ops', '/business'],
    permission: 'business:deploy:task:view',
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
  i18nNamespaces: ['business.opsinit'],
});
