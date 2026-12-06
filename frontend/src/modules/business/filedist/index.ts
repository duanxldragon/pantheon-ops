import { defineModule } from '@duanxldragon/pantheon-base-ui';
import { filedistDashboardWidgets } from '../shared/OpsHomeWidgets';

export const FiledistModule = defineModule({
  name: 'filedist',
  scope: 'business',
  dashboardWidgets: filedistDashboardWidgets,
  routes: [
    {
      path: 'business/filedist/files',
      routeName: 'filedist-file-list',
      titleKey: 'operations.filedist.files.menu',
      icon: 'storage',
      pagePermission: 'business:filedist:list',
      componentKey: 'business/filedist/FileLibraryPage',
    },
    {
      path: 'business/filedist/tasks',
      routeName: 'filedist-task-list',
      titleKey: 'operations.filedist.tasks.menu',
      icon: 'file',
      // Only filedist-files owns business:filedist:list in system_menu so
      // RoleList pagePermissionTree never emits duplicate React keys.
      componentKey: 'business/filedist/DistributionTaskList',
    },
    {
      path: 'business/filedist/tasks/:id',
      routeName: 'filedist-task-detail',
      titleKey: 'operations.filedist.task.detail',
      icon: 'file',
      pagePermission: 'business:filedist:list',
      activeMenu: '/business/filedist/tasks',
      componentKey: 'business/filedist/FiledistDetail',
    },
  ],
  menus: [
    {
      path: '/business/filedist/files',
      titleKey: 'operations.filedist.files.menu',
      icon: 'storage',
      routeName: 'filedist-file-list',
      module: 'business.filedist',
    },
    {
      path: '/business/filedist/tasks',
      titleKey: 'operations.filedist.tasks.menu',
      icon: 'file',
      routeName: 'filedist-task-list',
      module: 'business.filedist',
    },
  ],
  permissions: ['business:filedist:list', 'business:filedist:create', 'business:filedist:update', 'business:filedist:delete'],
  i18nNamespaces: ['business.filedist'],
});
