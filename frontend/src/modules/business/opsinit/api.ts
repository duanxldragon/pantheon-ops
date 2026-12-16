import { apiRequest } from '@duanxldragon/pantheon-base-ui';

export interface OpsWorkbenchTaskRow {
  id: number;
  name: string;
  status: string;
  serviceName?: string;
  businessScopeName?: string;
  createdAt?: string;
}

export interface OpsWorkbenchTaskList {
  items: OpsWorkbenchTaskRow[];
  total: number;
}

const FAILED_TASK_LIMIT = 5;

/** Failed deployment tasks that need operator attention on the workbench. */
export function getFailedDeployTasks() {
  return apiRequest<OpsWorkbenchTaskList>({
    url: '/business/deploy/tasks',
    method: 'get',
    params: { page: 1, pageSize: FAILED_TASK_LIMIT, status: 'failed' },
    skipErrorMessage: true,
  });
}
