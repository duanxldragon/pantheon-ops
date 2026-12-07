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
  InputNumber,
  Select,
  Checkbox,
  Alert,
  Message,
  Typography,
} from '@arco-design/web-react';
import { IconLeft, IconCode, IconTool } from '@arco-design/web-react/icon';
import { AppModal, AppTable, PageEmpty, PageError, PageLoading } from '../../../../components';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import PageContainer from '../../../../components/patterns/layout/PageContainer';
import BusinessPageHeader from '../../shared/BusinessPageHeader';
import BusinessDetailError from '../../shared/BusinessDetailError';
import { isMissingDetail } from '../../shared/detailRequestError';
import FormSection from '../../../../components/patterns/feedback/FormSection';
import SubmitBar from '../../../../components/patterns/actions/SubmitBar';
import { getHostDetail, collectHostConfig } from './api';
import type { HostRow } from './api';
import { getServiceInstanceList } from '../../service/api';
import type { ServiceInstanceRow } from '../../service/api';
import { getDeployCredentialList, getDeployTaskList } from '../../deploy/api';
import type { DeployCredentialRow, DeployTaskRow } from '../../deploy/api';
import { credentialsForTask } from '../../deploy/task/taskCredentials';
import {
  createMonitoringTarget,
  getMonitoringTargetList,
  probeMonitoringTarget,
  type MonitoringTargetRow,
} from '../../observability/api';
import { isRequestError } from '../../../../api/request';
import { usePermission } from '../../../../hooks/usePermission';
import { formatDateTime } from '../../../../core/format/dateTime';
import { hostReliability, type HostReliabilityTone } from './reliability';
import PasswordInput from '../../../../components/patterns/forms/PasswordInput';
import SecretTextArea from '../../shared/SecretTextArea';
import '../../../../assets/list-page.css';
import '../../shared/ops-shared.css';
import '../cmdb.css';

const reliabilityColorMap: Record<HostReliabilityTone, string> = {
  success: 'green',
  warning: 'orange',
  danger: 'red',
  gray: 'gray',
};

const hostFingerprintStorageKey = (hostId: number) => `pantheon.cmdb.host.fingerprint.${hostId}`;

function readRememberedFingerprint(hostId: number): string {
  try {
    return globalThis.sessionStorage?.getItem(hostFingerprintStorageKey(hostId)) || '';
  } catch {
    return '';
  }
}

function writeRememberedFingerprint(hostId: number, fingerprint: string) {
  try {
    const trimmed = fingerprint.trim();
    if (trimmed) {
      globalThis.sessionStorage?.setItem(hostFingerprintStorageKey(hostId), trimmed);
    }
  } catch {
    // Ignore storage errors in restricted browser contexts.
  }
}

export default function CmdbHostDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { hasPerm, isAdmin } = usePermission();
  const [searchParams] = useSearchParams();

  const hostId = Number(id);
  const validId = Number.isSafeInteger(hostId) && hostId > 0;
  const [host, setHost] = useState<HostRow | null>(null);
  const [loading, setLoading] = useState(validId);
  const [error, setError] = useState<unknown>(null);
  const [collectVisible, setCollectVisible] = useState(searchParams.get('collect') === '1');
  const [collecting, setCollecting] = useState(false);
  const [collectCredentialId, setCollectCredentialId] = useState<number | undefined>();
  const [saveDefaultCredential, setSaveDefaultCredential] = useState(true);
  const [showManualFingerprint, setShowManualFingerprint] = useState(false);
  const [fingerprintMismatch, setFingerprintMismatch] = useState(false);
  const [trustNewHostKey, setTrustNewHostKey] = useState(false);
  const [credentials, setCredentials] = useState<DeployCredentialRow[]>([]);
  const [collectForm] = Form.useForm();

  const [monitoringTargets, setMonitoringTargets] = useState<MonitoringTargetRow[]>([]);
  const [monitoringModalVisible, setMonitoringModalVisible] = useState(false);
  const [monitoringSubmitting, setMonitoringSubmitting] = useState(false);
  const [probingTargetId, setProbingTargetId] = useState<number | null>(null);
  const [monitoringForm] = Form.useForm();

  const [instances, setInstances] = useState<ServiceInstanceRow[]>([]);
  const [instancesLoading, setInstancesLoading] = useState(false);
  const [instancesError, setInstancesError] = useState<unknown>(null);
  const [recentTasks, setRecentTasks] = useState<DeployTaskRow[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [tasksError, setTasksError] = useState<unknown>(null);

  const canCollect = hasPerm('business:cmdb:host:collect');
  const canViewList = hasPerm('business:cmdb:host:view');
  const canViewInstances = hasPerm('business:service:list') || hasPerm('business:service:view');
  const canViewTasks = hasPerm('business:deploy:task:view');
  const canViewTaskDetail = hasPerm('business:deploy:task:detail');
  const canCreateDeploy = hasPerm('business:deploy:task:create') && canViewTasks;
  const canListCredentials = hasPerm('business:deploy:credential:list');
  const canViewMonitoring = hasPerm('business:observability:metric_source:view');
  const canCreateMonitoring = hasPerm('business:observability:metric_source:create');
  const canProbeMonitoring = hasPerm('business:observability:metric_source:update');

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

  const loadDetail = useCallback(async (signal?: AbortSignal) => {
    if (!validId || signal?.aborted) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await getHostDetail(hostId, signal, true);
      if (signal?.aborted) return;
      setHost(result);
    } catch (err) {
      if (!signal?.aborted) {
        setError(err);
        setHost(null);
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [hostId, validId]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      void loadDetail(controller.signal);
    });
    return () => controller.abort();
  }, [loadDetail]);

  const openCollectModal = useCallback(() => {
    setFingerprintMismatch(false);
    setTrustNewHostKey(false);
    setShowManualFingerprint(false);
    collectForm.resetFields();
    const defaultCredId =
      canListCredentials && host?.defaultCredentialRefId && host.defaultCredentialRefId > 0
        ? host.defaultCredentialRefId
        : undefined;
    setCollectCredentialId(defaultCredId);
    const remembered = host?.sshHostFingerprint || readRememberedFingerprint(hostId);
    if (remembered) {
      collectForm.setFieldValue('hostFingerprint', remembered);
    }
    setCollectVisible(true);
  }, [canListCredentials, collectForm, host, hostId]);

  useEffect(() => {
    if (!validId) return;
    queueMicrotask(() => {
      setFingerprintMismatch(false);
      setTrustNewHostKey(false);
      setShowManualFingerprint(false);
      setCollectCredentialId(undefined);
      collectForm.resetFields();
    });
  }, [collectForm, hostId, validId]);

  useEffect(() => {
    if (!collectVisible || !validId || !canListCredentials || !host) return;
    let active = true;
    void getDeployCredentialList()
      .then((items) => {
        if (!active) return;
        const activeItems = (items || []).filter((item) => item.status === 'active');
        const scopedItems = credentialsForTask(activeItems, host.businessScopeId, isAdmin);
        setCredentials(scopedItems);
        const defaultCredId =
          host.defaultCredentialRefId &&
          host.defaultCredentialRefId > 0 &&
          scopedItems.some((item) => item.id === host.defaultCredentialRefId)
            ? host.defaultCredentialRefId
            : undefined;
        if (defaultCredId) {
          setCollectCredentialId(defaultCredId);
        } else if (scopedItems.length === 1) {
          setCollectCredentialId(scopedItems[0].id);
        } else {
          setCollectCredentialId((prev) => (prev && scopedItems.some((item) => item.id === prev) ? prev : undefined));
        }
      })
      .catch(() => {
        if (active) {
          setCredentials([]);
          setCollectCredentialId(undefined);
        }
      });
    return () => { active = false; };
  }, [canListCredentials, collectVisible, host, isAdmin, validId]);

  const loadMonitoringTargets = useCallback(async () => {
    if (!validId || !canViewMonitoring) return;
    try {
      const resp = await getMonitoringTargetList(undefined, true, hostId);
      setMonitoringTargets((resp.items || []).filter((item) => item.hostId === hostId));
    } catch {
      setMonitoringTargets([]);
    }
  }, [canViewMonitoring, hostId, validId]);

  const loadRelations = useCallback(async () => {
    if (!validId) return;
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
  }, [canViewInstances, canViewTasks, hostId, validId]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadRelations();
      void loadMonitoringTargets();
    });
  }, [loadMonitoringTargets, loadRelations]);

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
    if (!validId) return;
    const useManagedCredential = credentials.length > 0 && Boolean(collectCredentialId);
    const values = useManagedCredential ? collectForm.getFieldsValue() : await collectForm.validate();
    setCollecting(true);
    setFingerprintMismatch(false);
    try {
      const manualFingerprint = showManualFingerprint ? String(values.hostFingerprint || '').trim() : '';
      const payload = useManagedCredential
        ? {
            credentialId: collectCredentialId,
            hostFingerprint: manualFingerprint || undefined,
            autoPinHostKey: true,
            trustNewHostKey,
            saveDefaultCredential,
          }
        : {
            sshUser: values.sshUser,
            authMode: values.authMode || 'password',
            sshPassword: values.sshPassword,
            sshPrivateKey: values.sshPrivateKey,
            hostFingerprint: manualFingerprint || undefined,
            autoPinHostKey: true,
            trustNewHostKey,
          };
      const result = await collectHostConfig(hostId, payload);
      if (result.sshHostFingerprint) {
        writeRememberedFingerprint(hostId, result.sshHostFingerprint);
      }
      setHost(result);
      setCollectVisible(false);
      setTrustNewHostKey(false);
      Message.success(t('business.cmdb.host.collectSuccess'));
    } catch (err) {
      if (isRequestError(err) && String(err.message || '').includes('ssh_host_key_mismatch')) {
        setFingerprintMismatch(true);
      }
    } finally {
      setCollecting(false);
    }
  };

  const handleCreateHostMonitoring = async () => {
    if (!host) return;
    const values = await monitoringForm.validate();
    const port = Number(values.port || 9100);
    const metricsPath = String(values.metricsPath || '/metrics').trim() || '/metrics';
    setMonitoringSubmitting(true);
    try {
      const created = await createMonitoringTarget({
        businessScopeId: host.businessScopeId || undefined,
        hostId: host.id,
        targetType: 'host',
        targetName: `${host.hostname}-exporter`,
        endpoint: `http://${host.ip}:${port}`,
        metricsPath,
      });
      if (canProbeMonitoring) {
        try {
          const probe = await probeMonitoringTarget(created.id);
          if (probe.healthStatus === 'up' || probe.healthStatus === 'healthy') {
            Message.success(t('business.cmdb.host.monitoringRegisteredUp'));
          } else {
            Message.warning(t('business.cmdb.host.monitoringRegisteredProbePending'));
          }
        } catch {
          Message.warning(t('business.cmdb.host.monitoringRegisteredProbePending'));
        }
      } else {
        Message.success(t('business.cmdb.host.monitoringRegisteredProbePending'));
      }
      setMonitoringModalVisible(false);
      await loadMonitoringTargets();
    } catch {
      // handled by request interceptor
    } finally {
      setMonitoringSubmitting(false);
    }
  };

  const handleProbeTarget = async (targetId: number) => {
    setProbingTargetId(targetId);
    try {
      const probe = await probeMonitoringTarget(targetId);
      if (probe.healthStatus === 'up' || probe.healthStatus === 'healthy') {
        Message.success(t('business.cmdb.host.monitoringProbeUp'));
      } else {
        Message.warning(t('business.cmdb.host.monitoringProbeUnreachable'));
      }
      await loadMonitoringTargets();
    } catch {
      // handled by request interceptor
    } finally {
      setProbingTargetId(null);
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
        <BusinessDetailError
          error={error}
          missing={!validId || isMissingDetail(error, 'cmdbhost.not_found')}
          missingText={t('business.cmdb.host.notFound')}
          listPath={canViewList ? '/business/cmdb/host' : '/system/profile'}
          listLabel={t(canViewList ? 'common.back' : 'system.profile.title')}
          onRetry={() => void loadDetail()}
        />
      </PageContainer>
    );
  }

  const reliability = hostReliability(host);
  const canDirectDeploy = Boolean(
    host.businessScopeId &&
    host.businessScopeId > 0 &&
    (host.status === 'online' || host.status === 'assigned'),
  );
  const handleDeployFromHost = () => {
    const params = new URLSearchParams({
      createFor: 'cmdb-host',
      hostId: String(host.id),
    });
    if (host.businessScopeId && host.businessScopeId > 0) {
      params.set('businessScopeId', String(host.businessScopeId));
    }
    navigate(`/business/deploy/task?${params.toString()}`);
  };

  return (
    <PageContainer>
      <BusinessPageHeader
        title={host.hostname}
        extra={
          <Space wrap>
            {canCreateDeploy && (
              <Button
                type={canDirectDeploy ? 'primary' : 'secondary'}
                icon={<IconTool />}
                onClick={handleDeployFromHost}
              >
                {t('business.cmdb.host.deployAction')}
              </Button>
            )}
            {canCollect && host.os === 'linux' && (
              <Button icon={<IconCode />} onClick={openCollectModal}>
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
                  value: host.businessScopeName ? (
                    host.businessScopeId ? (
                      <Link to={`/business/business-scope/${host.businessScopeId}`}>{host.businessScopeName}</Link>
                    ) : (
                      host.businessScopeName
                    )
                  ) : (
                    '-'
                  ),
                },
                {
                  label: t('business.cmdb.host.reliability'),
                  value: (
                    <Tag color={reliabilityColorMap[reliability.tone] || 'gray'}>
                      {t(`business.cmdb.host.reliability.${reliability.level}`)}
                    </Tag>
                  ),
                },
                {
                  label: t('business.cmdb.host.source'),
                  value: t(`business.cmdb.host.source.${host.sourceType === 'import' ? 'import' : 'manual'}`),
                },
                {
                  label: t('business.cmdb.host.lastObserved'),
                  value: host.connectivityObservedAt ? formatDateTime(host.connectivityObservedAt) : '-',
                },
                {
                  label: t('business.cmdb.collect.hostKeyStatus'),
                  value: host.sshHostFingerprint ? (
                    <Tag color="green">{t('business.cmdb.collect.hostKeyPinned')}</Tag>
                  ) : (
                    <Tag color="arcoblue">{t('business.cmdb.collect.hostKeyAutoPin')}</Tag>
                  ),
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
                <Space direction="vertical" size={8} className="ops-full-width">
                  {recentTasks.map((task) => (
                    <Card key={task.id} className="page-panel" size="small">
                      <Space wrap>
                        <Link to={`/business/deploy/task/${task.id}`}>{task.name}</Link>
                        <Tag>{t(`business.deploy.task.status.${task.status}`)}</Tag>
                        <span className="ops-text-caption">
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
              <Space direction="vertical" size={8} className="ops-full-width">
                {host.installedComponents.map((c) => (
                  <Card
                    key={`${c.name}-${c.version}`}
                    className="page-panel"
                    size="small"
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
                      <div className="ops-text-caption">
                        {canViewTaskDetail && c.deployTaskId ? (
                          <Link to={`/business/deploy/task/${c.deployTaskId}`}>
                            {c.deployTaskName || `#${c.deployTaskId}`}
                          </Link>
                        ) : (
                          c.deployTaskName || '-'
                        )}{' '}
                        · {c.deployedAt ? formatDateTime(c.deployedAt) : '-'}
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
              <Space direction="vertical" size={8} className="ops-full-width">
                {host.matchedGroups.map((group) => (
                  <Card key={group.id} className="page-panel" size="small">
                    <Space direction="vertical" size={2}>
                      <span>{group.name}</span>
                      <span className="ops-text-caption">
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
        <Card className="page-panel" size="small">
          <Space direction="vertical" size={12} className="ops-full-width">
            {canViewMonitoring ? (
              <Space wrap size={8} align="center">
                <Typography.Text>{t('business.cmdb.host.monitoringStatus')}:</Typography.Text>
                {monitoringTargets.length > 0 ? (
                  monitoringTargets.map((target) => (
                    <Space key={target.id} size={6} wrap>
                      <Tag color={target.healthStatus === 'up' || target.healthStatus === 'healthy' ? 'green' : 'orange'}>
                        {`${target.endpoint}${target.metricsPath || '/metrics'} · ${target.healthStatus || target.status}`}
                      </Tag>
                      {canProbeMonitoring ? (
                        <Button
                          size="mini"
                          loading={probingTargetId === target.id}
                          onClick={() => void handleProbeTarget(target.id)}
                        >
                          {t('business.cmdb.host.monitoringProbeNow')}
                        </Button>
                      ) : null}
                    </Space>
                  ))
                ) : (
                  <Tag color="gray">{t('business.cmdb.host.monitoringNotManaged')}</Tag>
                )}
                {canCreateMonitoring && monitoringTargets.length === 0 ? (
                  <Button
                    size="small"
                    type="primary"
                    onClick={() => {
                      monitoringForm.setFieldsValue({ port: 9100, metricsPath: '/metrics' });
                      setMonitoringModalVisible(true);
                    }}
                  >
                    {t('business.cmdb.host.monitoringEnrollOneClick')}
                  </Button>
                ) : null}
              </Space>
            ) : null}
            <Space wrap size={8}>
              <Link to={`/business/observability/monitoring?host=${encodeURIComponent(host.hostname)}&ip=${encodeURIComponent(host.ip)}`}>
                <Button size="small">{t('business.observability.alertCenter.eventDetail.openMonitoring')}</Button>
              </Link>
              <Link to={`/business/observability/logs?keyword=${encodeURIComponent(host.hostname)}`}>
                <Button size="small">{t('business.observability.alertCenter.eventDetail.openLogs')}</Button>
              </Link>
              <Link to={`/business/observability/alerts?keyword=${encodeURIComponent(host.hostname)}`}>
                <Button size="small">{t('operations.observability.alertCenter.menu')}</Button>
              </Link>
            </Space>
          </Space>
        </Card>
      </Space>
      <AppModal
        visible={collectVisible}
        onCancel={() => setCollectVisible(false)}
        title={t('business.cmdb.collect.modalTitle')}
        footer={null}
      >
        <Form form={collectForm} layout="vertical" onSubmit={handleCollect}>
          <Space direction="vertical" size={12} className="ops-full-width">
            <Alert
              type={host.sshHostFingerprint ? 'success' : 'info'}
              content={
                host.sshHostFingerprint
                  ? t('business.cmdb.collect.hostKeyPinnedDesc')
                  : t('business.cmdb.collect.hostKeyAutoPinDesc')
              }
            />
            {fingerprintMismatch ? (
              <Alert
                type="warning"
                content={
                  <Space direction="vertical" size={6}>
                    <span>{t('business.cmdb.collect.hostKeyMismatchHint')}</span>
                    <Checkbox checked={trustNewHostKey} onChange={(checked) => setTrustNewHostKey(Boolean(checked))}>
                      {t('business.cmdb.collect.trustNewHostKey')}
                    </Checkbox>
                  </Space>
                }
              />
            ) : null}
          </Space>
          {credentials.length > 0 ? (
            <Form.Item
              label={t('business.cmdb.collect.credentialPreset')}
              extra={t('business.cmdb.collect.credentialPresetDirectHint')}
            >
              <Select
                allowClear
                value={collectCredentialId}
                placeholder={t('business.cmdb.collect.credentialPresetPlaceholder')}
                onChange={(credentialId) => {
                  setCollectCredentialId(credentialId as number | undefined);
                }}
              >
                {credentials.map((item) => (
                  <Select.Option key={item.id} value={item.id}>
                    {`${item.name} (${item.username})`}
                  </Select.Option>
                ))}
              </Select>
            </Form.Item>
          ) : null}
          {credentials.length > 0 && collectCredentialId ? (
            <Form.Item>
              <Checkbox checked={saveDefaultCredential} onChange={(checked) => setSaveDefaultCredential(Boolean(checked))}>
                {t('business.cmdb.collect.saveDefaultCredential')}
              </Checkbox>
            </Form.Item>
          ) : (
            <>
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
            </>
          )}
          <Form.Item>
            <Button type="text" size="small" onClick={() => setShowManualFingerprint((prev) => !prev)}>
              {showManualFingerprint
                ? t('business.cmdb.collect.hideManualFingerprint')
                : t('business.cmdb.collect.showManualFingerprint')}
            </Button>
          </Form.Item>
          {showManualFingerprint ? (
            <Form.Item
              label={t('business.cmdb.collect.hostFingerprint')}
              field="hostFingerprint"
            >
              <Input placeholder={t('business.cmdb.collect.hostFingerprintPlaceholder')} />
            </Form.Item>
          ) : null}
          <Typography.Paragraph type="secondary">
            {t('business.cmdb.collect.hint')}
          </Typography.Paragraph>
          <SubmitBar
            onCancel={() => setCollectVisible(false)}
            loading={collecting}
            submitText={t('business.cmdb.collect.start')}
          />
        </Form>
      </AppModal>
      <AppModal
        visible={monitoringModalVisible}
        onCancel={() => setMonitoringModalVisible(false)}
        title={t('business.cmdb.host.monitoringEnrollOneClick')}
        footer={null}
      >
        <Form form={monitoringForm} layout="vertical" onSubmit={handleCreateHostMonitoring}>
          <Typography.Paragraph type="secondary">
            {`${host.hostname} (${host.ip})`}
          </Typography.Paragraph>
          <Form.Item label={t('business.cmdb.host.monitoringPort')} field="port" initialValue={9100} rules={[{ required: true }]}>
            <InputNumber min={1} max={65535} className="ops-full-width" />
          </Form.Item>
          <Form.Item label={t('business.cmdb.host.monitoringMetricsPath')} field="metricsPath" initialValue="/metrics" rules={[{ required: true }]}>
            <Input placeholder="/metrics" />
          </Form.Item>
          <SubmitBar
            onCancel={() => setMonitoringModalVisible(false)}
            loading={monitoringSubmitting}
            submitText={t('business.cmdb.host.monitoringEnrollConfirm')}
          />
        </Form>
      </AppModal>
    </PageContainer>
  );
}
