import { defineModule } from '@duanxldragon/pantheon-base-ui';

export const ApplicationsModule = defineModule({
  name: 'applications',
  scope: 'business',
  routes: [
    {
      path: 'business/service-catalog',
      routeName: 'service-list',
      titleKey: 'operations.service.menu',
      icon: 'apps',
      pagePermission: 'business:service:list',
      componentKey: 'business/applications/ServiceCatalog',
    },
    {
      path: 'business/service-catalog/applications',
      routeName: 'service-applications',
      titleKey: 'operations.service.application.menu',
      icon: 'apps',
      // Each child route owns the menu highlight so the sidebar entry stays
      // selected (and its group open) after navigation; the parent route owns
      // business:service:list.
      componentKey: 'business/applications/ServiceCatalog',
    },
    {
      path: 'business/service-catalog/services',
      routeName: 'service-services',
      titleKey: 'operations.service.service.menu',
      icon: 'apps',
      componentKey: 'business/applications/ServiceCatalog',
    },
    {
      path: 'business/service-catalog/instances',
      routeName: 'service-instances',
      titleKey: 'operations.service.instance.menu',
      icon: 'apps',
      componentKey: 'business/applications/ServiceCatalog',
    },
  ],
  menus: [
    {
      path: '/business/service-catalog',
      titleKey: 'operations.service.menu',
      icon: 'apps',
      routeName: 'service-list',
      module: 'business.applications',
    },
    {
      path: '/business/service-catalog/applications',
      titleKey: 'operations.service.application.menu',
      icon: 'apps',
      routeName: 'service-applications',
      module: 'business.applications',
    },
    {
      path: '/business/service-catalog/services',
      titleKey: 'operations.service.service.menu',
      icon: 'apps',
      routeName: 'service-services',
      module: 'business.applications',
    },
    {
      path: '/business/service-catalog/instances',
      titleKey: 'operations.service.instance.menu',
      icon: 'apps',
      routeName: 'service-instances',
      module: 'business.applications',
    },
  ],
  permissions: [
    'business:service:list',
    'business:service:view',
    'business:service:create',
    'business:service:update',
    'business:service:delete',
  ],
  i18nNamespaces: ['business.service'],
});
