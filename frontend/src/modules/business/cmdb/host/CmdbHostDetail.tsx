import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Card,
  Descriptions,
  Tag,
  Space,
  Button,
  Form,
  Input,
  Select,
  Message,
  Typography,
} from '@arco-design/web-react';
import { IconLeft, IconCode } from '@arco-design/web-react/icon';
import { AppModal, AppTable, PageEmpty, PageError, PageLoading } from '../../../../components';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import PageContainer from '../../../../components/patterns/layout/PageContainer';
import BusinessPageHeader from '../../shared/BusinessPageHeader';
import FormSection from '../../../../components/patterns/feedback/FormSection';
import SubmitBar from '../../../../components/patterns/actions/SubmitBar';
import { getHostDetail, collectHostConfig } from './api';
import type { HostRow } from './api';
import { getServiceInstanceList } from '../../service/api';
import type { ServiceInstanceRow } from '../../service/api';
import { getDeployTaskList } from '../../deploy/api';
import type { DeployTaskRow } from '../../deploy/api';
import { usePermission } from '../../../../hooks/usePermission';
import { formatDateTime } from '../../../../core/format/dateTime';
import { hostReliability } from './reliability';
import PasswordInput from '../../../../components/patterns/forms/PasswordInput';
import SecretTextArea from '../../shared/SecretTextArea';
import '../../../../assets/list-page.css';
import '../cmdb.css';

export default function CmdbHostDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const [searchParams] = useSearchParams();

  const [host, setHost] = useState<HostRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [collectVisible, setCollectVisible] = useState(searchParams.get('collect') === '1');
  const [collecting, setCollecting] = useState(false);
  const [collectForm] = Form.useForm();

  const [instances, setInstances] = useState<ServiceInstanceRow[]>([]);
  const [instancesLoading, setInstancesLoading] = useState(false);
  const [instancesError, setInstancesError] = useState<unknown>(null);
  const [recentTasks, setRecentTasks] = useState<DeployTaskRow[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [tasksError, setTasksError] = useState<unknown>(null);

  const canCollect = hasPerm('business:cmdb:host:collect');
  const canViewInstances = hasPerm('business:service:list') || hasPerm('business:service:view');
  const canViewTasks = hasPerm('business:deploy:task:view');

  const hostStats = useMemo(
    () =>
      host
        ? [
            {
              key: 'status',
              label: t('business.cmdb.host.status'),
              value: t(`business.cmdb.host.status.${host.status}`),
              hint: t('business.cmdb.host.hero.statusHint'),
            },
            {
              key: 'os',
              label: t('business.cmdb.host.os'),
              value: t(`business.cmdb.host.os.${host.os}`),
              hint: t('business.cmdb.host.hero.osHint'),
            },
            {
              key: 'labels',
              label: t('business.cmdb.host.labels'),
              value: host.labelValues?.length || 0,
              hint: t('business.cmdb.host.hero.labelsHint'),
            },
            {
              key: 'components',
              label: t('business.cmdb.host.installedComponents'),
              value: host.installedComponents?.length || 0,
              hint: t('business.cmdb.host.hero.componentsHint'),
            },
            {
              key: 'reliability',
              label: t('business.cmdb.host.reliability'),
              value: t(`business.cmdb.host.reliability.${hostReliability(host).level}`),
              hint: host.connectivityObservedAt
                ? `${t('business.cmdb.host.lastObserved')}: ${formatDateTime(host.connectivityObservedAt)}`
                : t('business.cmdb.host.reliabilityHint'),
            },
            {
              key: 'groups',
              label: t('business.cmdb.host.matchedGroups'),
              value: host.matchedGroupCount || 0,
              hint: t('business.cmdb.host.matchedGroupsHint'),
            },
          ]
        : [],
    [host, t],
  );

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const result = await getHostDetail(Number(id));
      setHost(result);
    } catch (err) {
      setError(err);
      setHost(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadDetail();
    });
  }, [loadDetail]);

  const loadRelations = useCallback(async () => {
    if (!id) return;
    const hostId = Number(id);
    if (canViewInstances) {
      setInstancesLoading(true);
      setInstancesError(null);
      try {
        const result = await getServiceInstanceList({ hostId, page: 1, pageSize: 50 });
        setInstances(result.items);
      } catch (err) {
        setInstancesError(err);
        setInstances([]);
      } finally {
        setInstancesLoading(false);
      }
    }
    if (canViewTasks) {
      setTasksLoading(true);
      setTasksError(null);
      try {
        const result = await getDeployTaskList({ hostId, page: 1, pageSize: 5 });
        setRecentTasks(result.items);
      } catch (err) {
        setTasksError(err);
        setRecentTasks([]);
      } finally {
        setTasksLoading(false);
      }
    }
  }, [canViewInstances, canViewTasks, id]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadRelations();
    });
  }, [loadRelations]);

  const instanceColumns = useMemo<ColumnProps<ServiceInstanceRow>[]>(
    () => [
      {
        title: t('business.cmdb.host.relatedInstanceService'),
        dataIndex: 'serviceName',
        width: 220,
        render: (_: unknown, row) => (
          <Link to={`/business/service-catalog/instances?serviceId=${row.serviceId}`}>
            {row.serviceName || row.serviceCode}
          </Link>
        ),
      },
      {
        title: t('business.cmdb.host.relatedInstanceEnvironment'),
        dataIndex: 'environment',
        width: 120,
      },
      {
        title: t('business.cmdb.host.relatedInstanceVersion'),
        dataIndex: 'currentVersion',
        width: 140,
        render: (value: string) => value || '-',
      },
      {
        title: t('business.cmdb.host.relatedInstanceState'),
        dataIndex: 'observedState',
        width: 140,
      },
    ],
    [t],
  );

  const handleCollect = async () => {
    if (!id) return;
    const values = await collectForm.validate();
    setCollecting(true);
    try {
      const result = await collectHostConfig(Number(id), values);
      setHost(result);
      setCollectVisible(false);
      Message.success(t('business.cmdb.host.collectSuccess'));
    } catch {
      // handled by request interceptor
    } finally {
      setCollecting(false);
    }
  };

  if (loading) {
    return (
      <PageContainer>
        <PageLoading />
      </PageContainer>
    );
  }

  if (error || !host) {
    return (
      <PageContainer>
        <BusinessPageHeader title={t('operations.cmdb.host.detail')} />
        <PageError description={t('common.loadFailedDesc')} onRetry={loadDetail} />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <BusinessPageHeader
        title={host.hostname}
        extra={
          <Space>
            {canCollect && host.os === 'linux' && (
              <Button icon={<IconCode />} onClick={() => setCollectVisible(true)}>
                {t('business.cmdb.host.collect')}
              </Button>
            )}
            <Button icon={<IconLeft />} onClick={() => navigate('/business/cmdb/host')}>
              {t('common.back')}
            </Button>
          </Space>
        }
      />
      <Space direction="vertical" size={16} className="system-page-template">
        <Card className="page-panel system-page-hero cmdb-page__hero">
          <div className="system-page-hero__top">
            <div className="system-page-hero__copy">
              <span className="system-page-hero__eyebrow">
                {t('business.cmdb.host.hero.eyebrow')}
              </span>
              <Typography.Title
                heading={5}
                className="system-page-hero__title cmdb-page__hero-title"
              >
                {host.hostname}
              </Typography.Title>
            </div>
          </div>
          <div className="cmdb-page__hero-grid">
            {hostStats.map((item) => (
              <div key={item.key} className="cmdb-page__hero-metric">
                <span className="cmdb-page__hero-label">{item.label}</span>
                <span className="cmdb-page__hero-value">{item.value}</span>
                <span className="cmdb-page__hero-hint">{item.hint}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card className="page-panel">
          <FormSection title={t('business.cmdb.host.baseInfo')}>
            <Descriptions
              column={2}
              data={[
                { label: t('business.cmdb.host.hostname'), value: host.hostname },
                { label: t('business.cmdb.host.ip'), value: host.ip },
                { label: t('business.cmdb.host.sshPort'), value: host.sshPort || 22 },
                { label: t('business.cmdb.host.os'), value: t(`business.cmdb.host.os.${host.os}`) },
                {
                  label: t('business.cmdb.host.status'),
                  value: t(`business.cmdb.host.status.${host.status}`),
                },
                {
                  label: t('business.cmdb.host.businessScope'),
                  value: host.businessScopeName || '-',
                },
                {
                  label: t('business.cmdb.host.source'),
                  value: t(`business.cmdb.host.source.${host.sourceType === 'import' ? 'import' : 'manual'}`),
                },
                {
                  label: t('business.cmdb.host.lastObserved'),
                  value: host.connectivityObservedAt ? formatDateTime(host.connectivityObservedAt) : '-',
                },
                { label: t('business.cmdb.host.owner'), value: host.owner || '-' },
                { label: t('business.cmdb.host.remark'), value: host.remark || '-' },
              ]}
            />
          </FormSection>
        </Card>
        {canViewInstances ? (
          <Card className="page-panel">
            <FormSection title={t('business.cmdb.host.relatedInstances')}>
              {instancesLoading ? (
                <PageLoading />
              ) : instancesError ? (
                <PageError
                  description={t('business.cmdb.host.relatedInstancesFailed')}
                  onRetry={() => void loadRelations()}
                />
              ) : instances.length === 0 ? (
                <PageEmpty description={t('business.cmdb.host.relatedInstancesEmpty')} />
              ) : (
                <AppTable
                  rowKey="id"
                  className="system-list__table"
                  columns={instanceColumns}
                  data={instances}
                  pagination={false}
                  scroll={{ x: 'max-content' }}
                />
              )}
            </FormSection>
          </Card>
        ) : null}
        {canViewTasks ? (
          <Card className="page-panel">
            <FormSection title={t('business.cmdb.host.recentDeploys')}>
              {tasksLoading ? (
                <PageLoading />
              ) : tasksError ? (
                <PageError
                  description={t('business.cmdb.host.recentDeploysFailed')}
                  onRetry={() => void loadRelations()}
                />
              ) : recentTasks.length === 0 ? (
                <PageEmpty description={t('business.cmdb.host.recentDeploysEmpty')} />
              ) : (
                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                  {recentTasks.map((task) => (
                    <Card key={task.id} className="page-panel" style={{ padding: 12 }}>
                      <Space wrap>
                        <Link to={`/business/deploy/task/${task.id}`}>{task.name}</Link>
                        <Tag>{t(`business.deploy.task.status.${task.status}`)}</Tag>
                        <span style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                          {task.finishedAt ? formatDateTime(task.finishedAt) : '-'}
                        </span>
                      </Space>
                    </Card>
                  ))}
                </Space>
              )}
            </FormSection>
          </Card>
        ) : null}
        <Card className="page-panel">
          <FormSection title={t('business.cmdb.host.systemConfig')}>
            <Descriptions
              column={2}
              data={[
                { label: t('business.cmdb.host.os'), value: t(`business.cmdb.host.os.${host.os}`) },
                { label: t('business.cmdb.host.osVersion'), value: host.osVersion || '-' },
                { label: t('business.cmdb.host.cpuCores'), value: host.cpuCores || '-' },
                {
                  label: t('business.cmdb.host.memoryGb'),
                  value: host.memoryGb ? `${host.memoryGb}` : '-',
                },
                {
                  label: t('business.cmdb.host.diskGb'),
                  value: host.diskGb ? `${host.diskGb}` : '-',
                },
                { label: t('business.cmdb.host.sshPort'), value: host.sshPort || 22 },
              ]}
            />
          </FormSection>
        </Card>
        <Card className="page-panel">
          <FormSection title={t('business.cmdb.host.labels')}>
            {host.labelValues?.length ? (
              <Space wrap>
                {host.labelValues.map((l) => (
                  <Tag key={`${l.key}-${l.val}`}>
                    {l.key}={l.val}
                  </Tag>
                ))}
              </Space>
            ) : (
              <PageEmpty description={t('business.cmdb.host.labelsEmpty')} />
            )}
          </FormSection>
        </Card>
        <Card className="page-panel">
          <FormSection title={t('business.cmdb.host.installedComponents')}>
            {host.installedComponents?.length ? (
              <Space direction="vertical" size={8} style={{ width: '100%' }}>
                {host.installedComponents.map((c) => (
                  <Card
                    key={`${c.name}-${c.version}`}
                    className="page-panel"
                    style={{ padding: 12 }}
                  >
                    <Space direction="vertical" size={4}>
                      <Space>
                        <Tag color="arcoblue">
                          {c.name} {c.version}
                        </Tag>
                        {c.executorType ? (
                          <Tag>{t(`business.deploy.task.executorType.${c.executorType}`)}</Tag>
                        ) : null}
                      </Space>
                      <div style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                        {c.deployTaskName || '-'} ·{' '}
                        {c.deployedAt ? formatDateTime(c.deployedAt) : '-'}
                      </div>
                    </Space>
                  </Card>
                ))}
              </Space>
            ) : (
              <PageEmpty description={t('business.cmdb.host.componentsEmpty')} />
            )}
          </FormSection>
        </Card>
        <Card className="page-panel">
          <FormSection title={t('business.cmdb.host.matchedGroups')}>
            {host.matchedGroups?.length ? (
              <Space direction="vertical" size={8} style={{ width: '100%' }}>
                {host.matchedGroups.map((group) => (
                  <Card key={group.id} className="page-panel" style={{ padding: 12 }}>
                    <Space direction="vertical" size={2}>
                      <span>{group.name}</span>
                      <span style={{ color: 'var(--text-tertiary)', fontSize: 12 }}>
                        {group.fullPath}
                      </span>
                    </Space>
                  </Card>
                ))}
              </Space>
            ) : (
              <PageEmpty description={t('business.cmdb.host.matchedGroupsEmpty')} />
            )}
          </FormSection>
        </Card>
      </Space>
      <AppModal
        visible={collectVisible}
        onCancel={() => setCollectVisible(false)}
        title={t('business.cmdb.collect.modalTitle')}
        footer={null}
      >
        <Form form={collectForm} layout="vertical" onSubmit={handleCollect}>
          <Form.Item
            label={t('business.cmdb.host.collectSshUser')}
            field="sshUser"
            rules={[{ required: true }]}
          >
            <Input placeholder={t('business.cmdb.host.collectSshUserPlaceholder')} />
          </Form.Item>
          <Form.Item
            label={t('business.cmdb.host.collectAuthMode')}
            field="authMode"
            rules={[{ required: true }]}
            initialValue="password"
          >
            <Select>
              <Select.Option value="password">
                {t('business.cmdb.collect.authMode.password')}
              </Select.Option>
              <Select.Option value="private_key">
                {t('business.cmdb.collect.authMode.privateKey')}
              </Select.Option>
            </Select>
          </Form.Item>
          <Form.Item
            label={t('business.cmdb.collect.hostFingerprint')}
            field="hostFingerprint"
            rules={[{ required: true }]}
          >
            <Input placeholder={t('business.cmdb.collect.hostFingerprintPlaceholder')} />
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(prev, next) => prev.authMode !== next.authMode}>
            {(values) =>
              values.authMode === 'private_key' ? (
                <Form.Item
                  label={t('business.cmdb.host.collectPrivateKey')}
                  field="sshPrivateKey"
                  rules={[{ required: true }]}
                >
                  <SecretTextArea
                    rows={4}
                    placeholder={t('business.cmdb.host.collectPrivateKeyPlaceholder')}
                  />
                </Form.Item>
              ) : (
                <Form.Item
                  label={t('business.cmdb.host.collectPassword')}
                  field="sshPassword"
                  rules={[{ required: true }]}
                >
                  <PasswordInput />
                </Form.Item>
              )
            }
          </Form.Item>
          <div style={{ color: 'var(--text-tertiary)', marginBottom: 16 }}>
            {t('business.cmdb.collect.hint')}
          </div>
          <SubmitBar
            onCancel={() => setCollectVisible(false)}
            loading={collecting}
            submitText={t('business.cmdb.collect.start')}
          />
        </Form>
      </AppModal>
    </PageContainer>
  );
}
