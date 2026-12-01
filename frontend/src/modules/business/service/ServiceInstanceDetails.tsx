import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Descriptions, List, Space, Tag, Typography } from '@arco-design/web-react';
import { usePermission } from '@duanxldragon/pantheon-base-ui';
import { AppDrawer, PageEmpty, PageLoading, PageRequestError } from '../../../components';
import FormSection from '../../../components/patterns/feedback/FormSection';
import { isForbiddenRequestError } from '../../../api/request';
import { formatDateTime } from '../../../core/format/dateTime';
import { getDeployTaskList, type DeployTaskRow } from '../deploy/api';
import { getServiceInstance, type ServiceInstanceDetail } from './api';

function InstanceDeployments({ id, canOpenTask }: Readonly<{ id: number; canOpenTask: boolean }>) {
  const { t } = useTranslation();
  const [tasks, setTasks] = useState<DeployTaskRow[]>();
  const [error, setError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    void getDeployTaskList({ serviceInstanceId: id, page: 1, pageSize: 5 })
      .then(({ items }) => { if (current) setTasks(items); })
      .catch((requestError: unknown) => { if (current) setError(requestError); });
    return () => { current = false; };
  }, [attempt, id]);

  const retry = () => {
    setError(undefined);
    setAttempt((value) => value + 1);
  };

  return (
    <FormSection title={t('business.cmdb.host.recentDeploys')}>
      {error ? (
        isForbiddenRequestError(error)
          ? <PageEmpty description={t('common.forbidden')} />
          : <PageRequestError error={error} description={t('business.cmdb.host.recentDeploysFailed')} onRetry={retry} />
      ) : tasks === undefined ? <PageLoading /> : tasks.length === 0 ? (
        <PageEmpty description={t('business.cmdb.host.recentDeploysEmpty')} />
      ) : (
        <List
          size="small"
          dataSource={tasks}
          render={(task) => (
            <List.Item key={task.id}>
              <Space wrap>
                {canOpenTask ? <Link to={`/business/deploy/task/${task.id}`}>{task.name}</Link> : <span>{task.name}</span>}
                <Tag>{t(`business.deploy.task.status.${task.status}`)}</Tag>
                {task.finishedAt && <Typography.Text type="secondary">{formatDateTime(task.finishedAt)}</Typography.Text>}
              </Space>
            </List.Item>
          )}
        />
      )}
    </FormSection>
  );
}

interface ServiceInstanceDetailsProps {
  readonly id: number;
  readonly serviceName?: string;
  readonly onClose: () => void;
}

export default function ServiceInstanceDetails({ id, serviceName, onClose }: ServiceInstanceDetailsProps) {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const canOpenWorkload = hasPerm('business:k8s:workload:list');
  const canOpenHost = hasPerm('business:cmdb:host:detail');
  const [instance, setInstance] = useState<ServiceInstanceDetail>();
  const [error, setError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void getServiceInstance(id, controller.signal)
      .then((row) => { if (!controller.signal.aborted) setInstance(row); })
      .catch((requestError: unknown) => { if (!controller.signal.aborted) setError(requestError); });
    return () => controller.abort();
  }, [attempt, id]);

  const retry = () => {
    setError(undefined);
    setAttempt((value) => value + 1);
  };

  // The instance keeps the stable identifiers for its runtime object. Links are
  // only rendered for a permission that can actually open the target page; a
  // missing target or permission falls back to plain text.
  const renderTarget = (row: ServiceInstanceDetail) => {
    if (row.targetType === 'vm') {
      const label = t('business.service.catalog.hostBinding', { id: row.hostId });
      return canOpenHost && row.hostId
        ? <Link to={`/business/cmdb/host/${row.hostId}`}>{label}</Link>
        : label;
    }
    const label = `${row.namespace}/${row.workloadKind}/${row.workloadName}`;
    if (!canOpenWorkload || !row.k8sClusterId || !row.namespace || !row.workloadName) {
      return label;
    }
    const query = new URLSearchParams({
      clusterId: String(row.k8sClusterId),
      namespace: row.namespace,
      kind: row.workloadKind,
      name: row.workloadName,
    });
    return <Link to={`/business/k8s/workload?${query.toString()}`}>{label}</Link>;
  };

  return (
    <AppDrawer visible title={`${t('business.service.instancesTitle')} #${id}`} width="min(720px, 100vw)" footer={null} onCancel={onClose}>
      {error ? (
        isForbiddenRequestError(error)
          ? <PageEmpty description={t('common.forbidden')} />
          : <PageRequestError error={error} description={t('business.service.instancesLoadFailed')} onRetry={retry} />
      ) : !instance ? <PageLoading /> : (
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <Descriptions column={1} data={[
            { label: t('business.service.instance.service'), value: serviceName || `#${instance.serviceId}` },
            { label: t('business.service.instance.environment'), value: instance.environment },
            { label: t('business.service.instance.target'), value: renderTarget(instance) },
            { label: t('business.service.instance.currentVersion'), value: instance.currentVersion || '-' },
            { label: t('business.service.instance.observed'), value: instance.observedState },
            { label: t('business.service.instance.health'), value: instance.healthState },
          ]} />
          {hasPerm('business:deploy:task:view') && <InstanceDeployments id={instance.id} canOpenTask={hasPerm('business:deploy:task:detail')} />}
        </Space>
      )}
    </AppDrawer>
  );
}
