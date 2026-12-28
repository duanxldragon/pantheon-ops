import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button, Card, Grid, Space, Typography } from '@arco-design/web-react';
import {
  IconArrowRight,
  IconBranch,
  IconExclamationCircle,
  IconRefresh,
  IconTool,
  IconDesktop,
} from '@arco-design/web-react/icon';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  PageContainer,
  PageEmpty,
  PageLoading,
  PageRequestError,
  Status,
  formatDateTime,
  usePermission,
} from '@duanxldragon/pantheon-base-ui';
import { getFailedDeployTasks, type OpsWorkbenchTaskRow } from './api';
import ServiceOverviewPanel from './ServiceOverviewPanel';
import './ops-workbench.css';

const Row = Grid.Row;
const Col = Grid.Col;

interface WorkbenchEntry {
  key: string;
  titleKey: string;
  descriptionKey: string;
  path: string;
  permission: string;
  icon: ReactNode;
}

const ENTRIES: WorkbenchEntry[] = [
  {
    key: 'deploy',
    titleKey: 'business.opsinit.entry.deploy',
    descriptionKey: 'business.opsinit.entry.deployDesc',
    path: '/business/deploy/task',
    permission: 'business:deploy:task:view',
    icon: <IconTool />,
  },
  {
    key: 'k8s',
    titleKey: 'business.opsinit.entry.k8s',
    descriptionKey: 'business.opsinit.entry.k8sDesc',
    path: '/business/k8s/workload',
    permission: 'business:k8s:workload:list',
    icon: <IconBranch />,
  },
  {
    key: 'alerts',
    titleKey: 'business.opsinit.entry.alerts',
    descriptionKey: 'business.opsinit.entry.alertsDesc',
    path: '/business/observability/alerts',
    permission: 'business:observability:alert_rule:view',
    icon: <IconExclamationCircle />,
  },
  {
    key: 'cmdb',
    titleKey: 'business.opsinit.entry.cmdb',
    descriptionKey: 'business.opsinit.entry.cmdbDesc',
    path: '/business/cmdb/host',
    permission: 'business:cmdb:host:view',
    icon: <IconDesktop />,
  },
];

function FailedTaskList({
  canOpen,
  error,
  loading,
  onOpen,
  onRetry,
  tasks,
}: Readonly<{
  canOpen: boolean;
  error: unknown;
  loading: boolean;
  onOpen: (task: OpsWorkbenchTaskRow) => void;
  onRetry: () => void;
  tasks: OpsWorkbenchTaskRow[];
}>) {
  const { t } = useTranslation();
  if (loading) {
    return <PageLoading />;
  }
  if (error) {
    return (
      <PageRequestError
        error={error}
        description={t('business.opsinit.workbench.loadError')}
        onRetry={onRetry}
      />
    );
  }
  if (tasks.length === 0) {
    return <PageEmpty description={t('business.opsinit.workbench.failedTasksEmpty')} />;
  }
  return (
    <ul className="ops-workbench__task-list">
      {tasks.map((task) => {
        const content = (
          <>
            <span className="ops-workbench__task-head">
              <span className="ops-workbench__task-name">
                <Status
                  status="error"
                  label={t('business.opsinit.workbench.failedBadge')}
                  size="small"
                />
                #{task.id} {task.name}
              </span>
              {canOpen ? (
                <span className="ops-workbench__task-open">
                  {t('business.opsinit.workbench.openTask')}
                  <IconArrowRight aria-hidden="true" />
                </span>
              ) : null}
            </span>
            <span className="ops-workbench__task-meta">
              {task.serviceName || t('business.opsinit.workbench.unassignedService')}
              {' · '}
              {task.businessScopeName || t('business.opsinit.workbench.unassignedScope')}
              {task.createdAt ? ` · ${formatDateTime(task.createdAt)}` : ''}
            </span>
          </>
        );
        return (
          <li key={task.id}>
            {canOpen ? (
              <button type="button" className="ops-workbench__task" onClick={() => onOpen(task)}>
                {content}
              </button>
            ) : (
              <div className="ops-workbench__task ops-workbench__task--readonly">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default function OpsWorkbench() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hasPerm } = usePermission();
  const [tasks, setTasks] = useState<OpsWorkbenchTaskRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const canViewDeployTasks = hasPerm('business:deploy:task:view');
  const canViewServices = hasPerm('business:service:list') || hasPerm('business:service:view');
  const canViewDeployTaskDetail = hasPerm('business:deploy:task:detail');
  const visibleEntries = useMemo(
    () => ENTRIES.filter((entry) => hasPerm(entry.permission)),
    [hasPerm],
  );

  const load = useCallback(async () => {
    if (!canViewDeployTasks) {
      setTasks([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await getFailedDeployTasks();
      setTasks(result.items ?? []);
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, [canViewDeployTasks]);

  useEffect(() => {
    const timer = globalThis.setTimeout(() => {
      void load();
    }, 0);
    return () => globalThis.clearTimeout(timer);
  }, [load, reloadKey]);

  return (
    <PageContainer className="ops-workbench">
      <div className="ops-workbench__header">
        <div className="ops-workbench__heading">
          <Typography.Title heading={6} className="ops-workbench__title">
            {t('business.opsinit.workbench.title')}
          </Typography.Title>
          <Typography.Text type="secondary">
            {t('business.opsinit.workbench.subtitle')}
          </Typography.Text>
        </div>
        <Button
          icon={<IconRefresh />}
          loading={loading || overviewLoading}
          onClick={() => setReloadKey((value) => value + 1)}
        >
          {t('business.opsinit.workbench.refresh')}
        </Button>
      </div>

      {visibleEntries.length > 0 ? (
        <Row gutter={[12, 12]}>
          {visibleEntries.map((entry) => (
            <Col xs={24} sm={12} xl={6} key={entry.key}>
              <button
                type="button"
                className="ops-workbench__entry"
                aria-label={t(entry.titleKey)}
                onClick={() => navigate(entry.path)}
              >
                <span className="ops-workbench__entry-icon">{entry.icon}</span>
                <span className="ops-workbench__entry-body">
                  <span className="ops-workbench__entry-title">{t(entry.titleKey)}</span>
                  <span className="ops-workbench__entry-desc">{t(entry.descriptionKey)}</span>
                </span>
                <IconArrowRight className="ops-workbench__entry-arrow" aria-hidden="true" />
              </button>
            </Col>
          ))}
        </Row>
      ) : null}

      <ServiceOverviewPanel refreshToken={reloadKey} onLoadingChange={setOverviewLoading} />

      {canViewDeployTasks ? (
        <Card
          className="ops-workbench__panel"
          title={
            <Space size={8}>
              <IconExclamationCircle />
              <span>{t('business.opsinit.workbench.failedTasks')}</span>
            </Space>
          }
          extra={
            <Typography.Text type="secondary">
              {t('business.opsinit.workbench.failedTasksDesc')}
            </Typography.Text>
          }
        >
          <FailedTaskList
            canOpen={canViewDeployTaskDetail}
            error={error}
            loading={loading}
            onOpen={(task) => navigate(`/business/deploy/task/${task.id}`)}
            onRetry={() => setReloadKey((value) => value + 1)}
            tasks={tasks}
          />
        </Card>
      ) : null}

      {!canViewDeployTasks && visibleEntries.length === 0 && !canViewServices ? (
        <Card className="ops-workbench__panel">
          <PageEmpty description={t('business.opsinit.workbench.emptyEntries')} />
        </Card>
      ) : null}
    </PageContainer>
  );
}
