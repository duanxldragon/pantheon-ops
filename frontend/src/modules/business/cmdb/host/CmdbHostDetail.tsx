import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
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
  Popconfirm,
  Typography,
} from '@arco-design/web-react';
import { IconCode, IconLeft, IconTool } from '@arco-design/web-react/icon';
import {
  AppModal,
  AppTable,
  DetailPage,
  PageEmpty,
  PageError,
  PageLoading,
  Status,
} from '../../../../components';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import type { FormInstance } from '@arco-design/web-react/es/Form';
import PageContainer from '../../../../components/patterns/layout/PageContainer';
import BusinessDetailError from '../../shared/BusinessDetailError';
import MetricCardGrid from '../../shared/MetricCardGrid';
import { isMissingDetail } from '../../shared/detailRequestError';
import FormSection from '../../../../components/patterns/feedback/FormSection';
import SubmitBar from '../../../../components/patterns/actions/SubmitBar';
import {
  getHostDetail,
  getHostCollectionRuns,
  collectHostConfig,
  transitionHostState,
} from './api';
import type {
  HostRow,
  HostCollectionRunRow,
  HostStateTransitionPayload,
} from './api';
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
import { formatDateTime } from '../../../../core/format/dateTime';
import { usePermission } from '../../../../hooks/usePermission';
import { loadCmdbIntegrationState } from './integration';
import CmdbHostWorkbench from './CmdbHostWorkbench';
import { hostReliability } from './reliability';
import { isHostKeyMismatchError } from './collectError';
import CmdbWebshellModal from './CmdbWebshellModal';
import CmdbFileManagerModal from './CmdbFileManagerModal';
import {
  deployTaskStatusTone,
  hostKeyStatusTone,
  hostStatusTone,
  reliabilityStatusTone,
} from './statusTone';
import PasswordInput from '../../../../components/patterns/forms/PasswordInput';
import SecretTextArea from '../../shared/SecretTextArea';
import '../../../../assets/list-page.css';
import '../../shared/ops-shared.css';
import '../cmdb.css';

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

function buildHostStats(host: HostRow | null, t: (key: string) => string) {
  if (!host) {
    return [];
  }
  const reliability = hostReliability(host);
  const reliabilityHint = host.connectivityObservedAt
    ? `${t('business.cmdb.host.lastObserved')}: ${formatDateTime(host.connectivityObservedAt)}`
    : t('business.cmdb.host.reliabilityHint');
  return [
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
      value: t(`business.cmdb.host.reliability.${reliability.level}`),
      hint: reliabilityHint,
    },
    {
      key: 'groups',
      label: t('business.cmdb.host.matchedGroups'),
      value: host.matchedGroupCount || 0,
      hint: t('business.cmdb.host.matchedGroupsHint'),
    },
  ];
}

function renderHostBusinessScope(host: HostRow, ownershipEnabled = true): ReactNode {
  if (!host.businessScopeName) {
    return '-';
  }
  if (host.businessScopeId && ownershipEnabled) {
    return (
      <Link to={`/business/business-scope/${host.businessScopeId}`}>{host.businessScopeName}</Link>
    );
  }
  return host.businessScopeName;
}

function pickCollectCredentialId(
  host: HostRow,
  scopedItems: DeployCredentialRow[],
  previousId?: number,
): number | undefined {
  if (
    host.defaultCredentialRefId &&
    host.defaultCredentialRefId > 0 &&
    scopedItems.some((item) => item.id === host.defaultCredentialRefId)
  ) {
    return host.defaultCredentialRefId;
  }
  if (scopedItems.length === 1) {
    return scopedItems[0].id;
  }
  if (previousId && scopedItems.some((item) => item.id === previousId)) {
    return previousId;
  }
  return undefined;
}

function buildCollectPayload(options: {
  useManagedCredential: boolean;
  collectCredentialId?: number;
  values: Record<string, unknown>;
  showManualFingerprint: boolean;
  trustNewHostKey: boolean;
  saveDefaultCredential: boolean;
}) {
  const {
    useManagedCredential,
    collectCredentialId,
    values,
    showManualFingerprint,
    trustNewHostKey,
    saveDefaultCredential,
  } = options;
  const rawFingerprint =
    typeof values.hostFingerprint === 'string' ? values.hostFingerprint.trim() : '';
  const manualFingerprint = showManualFingerprint ? rawFingerprint : '';
  if (useManagedCredential) {
    return {
      credentialId: collectCredentialId,
      hostFingerprint: manualFingerprint || undefined,
      autoPinHostKey: true,
      trustNewHostKey,
      saveDefaultCredential,
    };
  }
  return {
    sshUser: values.sshUser as string,
    authMode: (values.authMode as 'password' | 'private_key') || 'password',
    sshPassword: values.sshPassword as string | undefined,
    sshPrivateKey: values.sshPrivateKey as string | undefined,
    hostFingerprint: manualFingerprint || undefined,
    autoPinHostKey: true,
    trustNewHostKey,
  };
}

async function notifyNewHostMonitoringProbe(
  targetId: number,
  canProbeMonitoring: boolean,
  t: (key: string) => string,
): Promise<void> {
  if (!canProbeMonitoring) {
    Message.success(t('business.cmdb.host.monitoringRegisteredProbePending'));
    return;
  }
  try {
    const probe = await probeMonitoringTarget(targetId);
    if (probe.healthStatus === 'up' || probe.healthStatus === 'healthy') {
      Message.success(t('business.cmdb.host.monitoringRegisteredUp'));
    } else {
      Message.warning(t('business.cmdb.host.monitoringRegisteredProbePending'));
    }
  } catch {
    Message.warning(t('business.cmdb.host.monitoringRegisteredProbePending'));
  }
}

function HostBaseInfoCard({
  host,
  ownershipEnabled = true,
}: Readonly<{ host: HostRow; ownershipEnabled?: boolean }>) {
  const { t } = useTranslation();
  const reliability = hostReliability(host);
  const sourceKey = host.sourceType === 'import' ? 'import' : 'manual';
  const lifecycleKey = host.lifecycleState || host.status || 'pending';
  const connectivityKey = host.connectivityState || 'unknown';
  return (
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
              value: (
                <Status
                  status={hostStatusTone(host.status)}
                  label={t(`business.cmdb.host.status.${host.status}`)}
                  size="small"
                />
              ),
            },
            {
              label: t('business.cmdb.host.lifecycleState'),
              value: (
                <Status
                  status={hostStatusTone(lifecycleKey)}
                  label={t(`business.cmdb.host.lifecycle.${lifecycleKey}`, {
                    defaultValue: lifecycleKey,
                  })}
                  size="small"
                />
              ),
            },
            {
              label: t('business.cmdb.host.connectivityState'),
              value: t(`business.cmdb.host.connectivity.${connectivityKey}`, {
                defaultValue: connectivityKey,
              }),
            },
            {
              label: t('business.cmdb.host.businessScope'),
              value: renderHostBusinessScope(host, ownershipEnabled),
            },
            {
              label: t('business.cmdb.host.reliability'),
              value: (
                <Status
                  status={reliabilityStatusTone(reliability.tone)}
                  label={t(`business.cmdb.host.reliability.${reliability.level}`)}
                  size="small"
                />
              ),
            },
            {
              label: t('business.cmdb.host.source'),
              value: t(`business.cmdb.host.source.${sourceKey}`),
            },
            {
              label: t('business.cmdb.host.lastObserved'),
              value: host.connectivityObservedAt
                ? formatDateTime(host.connectivityObservedAt)
                : '-',
            },
            {
              label: t('business.cmdb.collect.hostKeyStatus'),
              value: (
                <Status
                  status={hostKeyStatusTone(Boolean(host.sshHostFingerprint))}
                  label={
                    host.sshHostFingerprint
                      ? t('business.cmdb.collect.hostKeyPinned')
                      : t('business.cmdb.collect.hostKeyAutoPin')
                  }
                  size="small"
                />
              ),
            },
            { label: t('business.cmdb.host.owner'), value: host.owner || '-' },
            { label: t('business.cmdb.host.createdAt'), value: host.createdAt ? formatDateTime(host.createdAt) : '-' },
            { label: t('business.cmdb.host.updatedAt'), value: host.updatedAt ? formatDateTime(host.updatedAt) : '-' },
            { label: t('business.cmdb.host.remark'), value: host.remark || '-' },
          ]}
        />
      </FormSection>
    </Card>
  );
}

interface HostRelatedInstancesCardProps {
  readonly loading: boolean;
  readonly error: unknown;
  readonly instances: ServiceInstanceRow[];
  readonly columns: ColumnProps<ServiceInstanceRow>[];
  readonly onRetry: () => void;
}

function HostRelatedInstancesCard({
  loading,
  error,
  instances,
  columns,
  onRetry,
}: Readonly<HostRelatedInstancesCardProps>) {
  const { t } = useTranslation();
  let content: ReactNode;
  if (loading) {
    content = <PageLoading />;
  } else if (error) {
    content = (
      <PageError description={t('business.cmdb.host.relatedInstancesFailed')} onRetry={onRetry} />
    );
  } else if (instances.length === 0) {
    content = <PageEmpty description={t('business.cmdb.host.relatedInstancesEmpty')} />;
  } else {
    content = (
      <AppTable
        rowKey="id"
        className="system-list__table"
        columns={columns}
        data={instances}
        pagination={false}
        scroll={{ x: 'max-content' }}
      />
    );
  }
  return (
    <Card className="page-panel">
      <FormSection title={t('business.cmdb.host.relatedInstances')}>{content}</FormSection>
    </Card>
  );
}

interface HostRecentDeploysCardProps {
  readonly loading: boolean;
  readonly error: unknown;
  readonly tasks: DeployTaskRow[];
  readonly onRetry: () => void;
}

function HostRecentDeploysCard({
  loading,
  error,
  tasks,
  onRetry,
}: Readonly<HostRecentDeploysCardProps>) {
  const { t } = useTranslation();
  let content: ReactNode;
  if (loading) {
    content = <PageLoading />;
  } else if (error) {
    content = (
      <PageError description={t('business.cmdb.host.recentDeploysFailed')} onRetry={onRetry} />
    );
  } else if (tasks.length === 0) {
    content = <PageEmpty description={t('business.cmdb.host.recentDeploysEmpty')} />;
  } else {
    content = (
      <div className="ops-divided-list">
        {tasks.map((task) => (
          <div key={task.id} className="ops-divided-list__item">
            <Space wrap>
              <Link to={`/business/deploy/task/${task.id}`}>{task.name}</Link>
              <Status
                status={deployTaskStatusTone(task.status)}
                label={t(`business.deploy.task.status.${task.status}`)}
                size="small"
              />
              <span className="ops-text-caption">
                {task.finishedAt ? formatDateTime(task.finishedAt) : '-'}
              </span>
            </Space>
          </div>
        ))}
      </div>
    );
  }
  return (
    <Card className="page-panel">
      <FormSection title={t('business.cmdb.host.recentDeploys')}>{content}</FormSection>
    </Card>
  );
}

interface HostCollectionInfoCardProps {
  readonly loading: boolean;
  readonly error: unknown;
  readonly runs: HostCollectionRunRow[];
  readonly onRetry: () => void;
}

function HostCollectionInfoCard({
  loading,
  error,
  runs,
  onRetry,
}: Readonly<HostCollectionInfoCardProps>) {
  const { t } = useTranslation();
  let content: ReactNode;
  if (loading) {
    content = <PageLoading />;
  } else if (error) {
    content = (
      <PageError description={t('business.cmdb.host.collectionInfoFailed')} onRetry={onRetry} />
    );
  } else if (runs.length === 0) {
    content = <PageEmpty description={t('business.cmdb.host.collectionInfoEmpty')} />;
  } else {
    content = (
      <div className="ops-divided-list">
        {runs.map((run) => (
          <div key={run.id} className="ops-divided-list__item">
            <Space wrap>
              <Status
                status={run.status === 'success' ? 'success' : 'error'}
                label={t(`business.cmdb.host.collectionStatus.${run.status}`, {
                  defaultValue: run.status,
                })}
                size="small"
              />
              <span className="ops-text-caption">{formatDateTime(run.collectedAt)}</span>
              <span className="ops-text-caption">
                {t('business.cmdb.host.collectionDuration', { duration: run.durationMs })}
              </span>
              {run.trustedNewHostKey ? (
                <Tag size="small" color="orange">
                  {t('business.cmdb.host.collectionTrustedKey')}
                </Tag>
              ) : null}
              {run.errorKey ? (
                <span className="ops-text-caption">
                  {t(run.errorKey, { defaultValue: run.errorKey })}
                </span>
              ) : null}
            </Space>
          </div>
        ))}
      </div>
    );
  }
  return (
    <Card className="page-panel">
      <FormSection title={t('business.cmdb.host.collectionInfo')}>{content}</FormSection>
    </Card>
  );
}

function HostSystemAndLabelsCards({ host }: Readonly<{ host: HostRow }>) {
  const { t } = useTranslation();
  return (
    <>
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
    </>
  );
}

function HostInstalledComponentsCard({
  host,
  canViewTaskDetail,
}: Readonly<{ host: HostRow; canViewTaskDetail: boolean }>) {
  const { t } = useTranslation();
  return (
    <Card className="page-panel">
      <FormSection title={t('business.cmdb.host.installedComponents')}>
        {host.installedComponents?.length ? (
          <div className="ops-divided-list">
            {host.installedComponents.map((c) => (
              <div key={`${c.name}-${c.version}`} className="ops-divided-list__item">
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
              </div>
            ))}
          </div>
        ) : (
          <PageEmpty description={t('business.cmdb.host.componentsEmpty')} />
        )}
      </FormSection>
    </Card>
  );
}

function HostMatchedGroupsCard({ host }: Readonly<{ host: HostRow }>) {
  const { t } = useTranslation();
  return (
    <Card className="page-panel">
      <FormSection title={t('business.cmdb.host.matchedGroups')}>
        {host.matchedGroups?.length ? (
          <div className="ops-divided-list">
            {host.matchedGroups.map((group) => (
              <div key={group.id} className="ops-divided-list__item">
                <Space direction="vertical" size={2}>
                  <span>{group.name}</span>
                  <span className="ops-text-caption">{group.fullPath}</span>
                </Space>
              </div>
            ))}
          </div>
        ) : (
          <PageEmpty description={t('business.cmdb.host.matchedGroupsEmpty')} />
        )}
      </FormSection>
    </Card>
  );
}

interface HostMonitoringTargetsStripProps {
  readonly monitoringTargets: MonitoringTargetRow[];
  readonly canCreateMonitoring: boolean;
  readonly canProbeMonitoring: boolean;
  readonly probingTargetId: number | null;
  readonly onProbeTarget: (targetId: number) => void;
  readonly onOpenEnrollModal: () => void;
}

function HostMonitoringTargetsStrip({
  monitoringTargets,
  canCreateMonitoring,
  canProbeMonitoring,
  probingTargetId,
  onProbeTarget,
  onOpenEnrollModal,
}: Readonly<HostMonitoringTargetsStripProps>) {
  const { t } = useTranslation();
  let targetsNode: ReactNode = (
    <Status status="neutral" label={t('business.cmdb.host.monitoringNotManaged')} size="small" />
  );
  if (monitoringTargets.length > 0) {
    targetsNode = monitoringTargets.map((target) => {
      const healthy = target.healthStatus === 'up' || target.healthStatus === 'healthy';
      return (
        <Space key={target.id} size={6} wrap>
          <Status
            status={healthy ? 'success' : 'warning'}
            label={`${target.endpoint}${target.metricsPath || '/metrics'} · ${target.healthStatus || target.status}`}
            size="small"
          />
          {canProbeMonitoring ? (
            <Button
              size="mini"
              loading={probingTargetId === target.id}
              onClick={() => onProbeTarget(target.id)}
            >
              {t('business.cmdb.host.monitoringProbeNow')}
            </Button>
          ) : null}
        </Space>
      );
    });
  }
  return (
    <Space wrap size={8} align="center">
      <Typography.Text>{t('business.cmdb.host.monitoringStatus')}:</Typography.Text>
      {targetsNode}
      {canCreateMonitoring && monitoringTargets.length === 0 ? (
        <Button size="small" type="primary" onClick={onOpenEnrollModal}>
          {t('business.cmdb.host.monitoringEnrollOneClick')}
        </Button>
      ) : null}
    </Space>
  );
}

interface HostObservabilityCardProps {
  readonly host: HostRow;
  readonly canViewMonitoring: boolean;
  readonly canCreateMonitoring: boolean;
  readonly canProbeMonitoring: boolean;
  readonly monitoringTargets: MonitoringTargetRow[];
  readonly probingTargetId: number | null;
  readonly onProbeTarget: (targetId: number) => void;
  readonly onOpenEnrollModal: () => void;
}

function HostObservabilityCard({
  host,
  canViewMonitoring,
  canCreateMonitoring,
  canProbeMonitoring,
  monitoringTargets,
  probingTargetId,
  onProbeTarget,
  onOpenEnrollModal,
}: Readonly<HostObservabilityCardProps>) {
  const { t } = useTranslation();
  return (
    <Card className="page-panel" size="small">
      <Space direction="vertical" size={12} className="ops-full-width">
        {canViewMonitoring ? (
          <HostMonitoringTargetsStrip
            monitoringTargets={monitoringTargets}
            canCreateMonitoring={canCreateMonitoring}
            canProbeMonitoring={canProbeMonitoring}
            probingTargetId={probingTargetId}
            onProbeTarget={onProbeTarget}
            onOpenEnrollModal={onOpenEnrollModal}
          />
        ) : null}
        <Space wrap size={8}>
          <Link
            to={`/business/observability/monitoring?host=${encodeURIComponent(host.hostname)}&ip=${encodeURIComponent(host.ip)}`}
          >
            <Button size="small">
              {t('business.observability.alertCenter.eventDetail.openMonitoring')}
            </Button>
          </Link>
          <Link to={`/business/observability/logs?keyword=${encodeURIComponent(host.hostname)}`}>
            <Button size="small">
              {t('business.observability.alertCenter.eventDetail.openLogs')}
            </Button>
          </Link>
          <Link to={`/business/observability/alerts?keyword=${encodeURIComponent(host.hostname)}`}>
            <Button size="small">{t('operations.observability.alertCenter.menu')}</Button>
          </Link>
        </Space>
      </Space>
    </Card>
  );
}

interface HostCollectModalProps {
  readonly visible: boolean;
  readonly host: HostRow;
  readonly form: FormInstance;
  readonly collecting: boolean;
  readonly credentials: DeployCredentialRow[];
  readonly collectCredentialId: number | undefined;
  readonly onCredentialChange: (id: number | undefined) => void;
  readonly saveDefaultCredential: boolean;
  readonly onSaveDefaultChange: (checked: boolean) => void;
  readonly showManualFingerprint: boolean;
  readonly onToggleManualFingerprint: () => void;
  readonly fingerprintMismatch: boolean;
  readonly trustNewHostKey: boolean;
  readonly canTrustHostKey: boolean;
  readonly onTrustNewHostKeyChange: (checked: boolean) => void;
  readonly onSubmit: () => void;
  readonly onCancel: () => void;
}

function HostCollectModal({
  visible,
  host,
  form,
  collecting,
  credentials,
  collectCredentialId,
  onCredentialChange,
  saveDefaultCredential,
  onSaveDefaultChange,
  showManualFingerprint,
  onToggleManualFingerprint,
  fingerprintMismatch,
  trustNewHostKey,
  canTrustHostKey,
  onTrustNewHostKeyChange,
  onSubmit,
  onCancel,
}: Readonly<HostCollectModalProps>) {
  const { t } = useTranslation();
  const usingPreset = credentials.length > 0 && Boolean(collectCredentialId);
  return (
    <AppModal
      visible={visible}
      onCancel={onCancel}
      title={t('business.cmdb.collect.modalTitle')}
      footer={null}
    >
      <Form form={form} layout="vertical" onSubmit={onSubmit}>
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
                  <Checkbox
                    checked={trustNewHostKey}
                    disabled={!canTrustHostKey}
                    onChange={(checked) => onTrustNewHostKeyChange(Boolean(checked))}
                  >
                    {t('business.cmdb.collect.trustNewHostKey')}
                  </Checkbox>
                  {!canTrustHostKey ? (
                    <span className="ops-text-caption">
                      {t('business.cmdb.collect.trustHostKeyPermissionRequired')}
                    </span>
                  ) : null}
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
              onChange={(credentialId) => onCredentialChange(credentialId as number | undefined)}
            >
              {credentials.map((item) => (
                <Select.Option key={item.id} value={item.id}>
                  {`${item.name} (${item.username})`}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
        ) : null}
        {usingPreset ? (
          <Form.Item>
            <Checkbox
              checked={saveDefaultCredential}
              onChange={(checked) => onSaveDefaultChange(Boolean(checked))}
            >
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
          <Button type="text" size="small" onClick={onToggleManualFingerprint}>
            {showManualFingerprint
              ? t('business.cmdb.collect.hideManualFingerprint')
              : t('business.cmdb.collect.showManualFingerprint')}
          </Button>
        </Form.Item>
        {showManualFingerprint ? (
          <Form.Item label={t('business.cmdb.collect.hostFingerprint')} field="hostFingerprint">
            <Input placeholder={t('business.cmdb.collect.hostFingerprintPlaceholder')} />
          </Form.Item>
        ) : null}
        <Typography.Paragraph type="secondary">
          {t('business.cmdb.collect.hint')}
        </Typography.Paragraph>
        <SubmitBar
          onCancel={onCancel}
          loading={collecting}
          submitText={t('business.cmdb.collect.start')}
        />
      </Form>
    </AppModal>
  );
}

interface HostMonitoringEnrollModalProps {
  readonly visible: boolean;
  readonly host: HostRow;
  readonly form: FormInstance;
  readonly submitting: boolean;
  readonly onSubmit: () => void;
  readonly onCancel: () => void;
}

function HostMonitoringEnrollModal({
  visible,
  host,
  form,
  submitting,
  onSubmit,
  onCancel,
}: Readonly<HostMonitoringEnrollModalProps>) {
  const { t } = useTranslation();
  return (
    <AppModal
      visible={visible}
      onCancel={onCancel}
      title={t('business.cmdb.host.monitoringEnrollOneClick')}
      footer={null}
    >
      <Form form={form} layout="vertical" onSubmit={onSubmit}>
        <Typography.Paragraph type="secondary">
          {`${host.hostname} (${host.ip})`}
        </Typography.Paragraph>
        <Form.Item
          label={t('business.cmdb.host.monitoringPort')}
          field="port"
          initialValue={9100}
          rules={[{ required: true }]}
        >
          <InputNumber min={1} max={65535} className="ops-full-width" />
        </Form.Item>
        <Form.Item
          label={t('business.cmdb.host.monitoringMetricsPath')}
          field="metricsPath"
          initialValue="/metrics"
          rules={[{ required: true }]}
        >
          <Input placeholder="/metrics" />
        </Form.Item>
        <SubmitBar
          onCancel={onCancel}
          loading={submitting}
          submitText={t('business.cmdb.host.monitoringEnrollConfirm')}
        />
      </Form>
    </AppModal>
  );
}

function useHostRelations(options: {
  hostId: number;
  validId: boolean;
  canViewInstances: boolean;
  canViewTasks: boolean;
}) {
  const { hostId, validId, canViewInstances, canViewTasks } = options;
  const [instances, setInstances] = useState<ServiceInstanceRow[]>([]);
  const [instancesLoading, setInstancesLoading] = useState(false);
  const [instancesError, setInstancesError] = useState<unknown>(null);
  const [recentTasks, setRecentTasks] = useState<DeployTaskRow[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [tasksError, setTasksError] = useState<unknown>(null);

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
    });
  }, [loadRelations]);

  return {
    instances,
    instancesLoading,
    instancesError,
    recentTasks,
    tasksLoading,
    tasksError,
    loadRelations,
  };
}

function useHostCollectionRuns(options: {
  hostId: number;
  validId: boolean;
  refreshKey?: string | number;
}) {
  const { hostId, validId, refreshKey } = options;
  const [runs, setRuns] = useState<HostCollectionRunRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const loadRuns = useCallback(async () => {
    if (!validId) {
      setRuns([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await getHostCollectionRuns(hostId, 5);
      setRuns(result.items || []);
    } catch (err) {
      setError(err);
      setRuns([]);
    } finally {
      setLoading(false);
    }
  }, [hostId, validId]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadRuns();
    });
  }, [loadRuns, refreshKey]);

  return { runs, loading, error, loadRuns };
}

function useHostCollectController(options: {
  host: HostRow | null;
  hostId: number;
  validId: boolean;
  initialCollectOpen: boolean;
  canListCredentials: boolean;
  canTrustHostKey: boolean;
  isAdmin: boolean;
  onHostUpdated: (updated: HostRow) => void;
  onCollectionSettled: () => void;
  t: (key: string) => string;
}) {
  const {
    host,
    hostId,
    validId,
    initialCollectOpen,
    canListCredentials,
    canTrustHostKey,
    isAdmin,
    onHostUpdated,
    onCollectionSettled,
    t,
  } = options;
  const [collectVisible, setCollectVisible] = useState(initialCollectOpen);
  const [collecting, setCollecting] = useState(false);
  const [collectCredentialId, setCollectCredentialId] = useState<number | undefined>();
  const [saveDefaultCredential, setSaveDefaultCredential] = useState(true);
  const [showManualFingerprint, setShowManualFingerprint] = useState(false);
  const [fingerprintMismatch, setFingerprintMismatch] = useState(false);
  const [trustNewHostKey, setTrustNewHostKey] = useState(false);
  const [credentials, setCredentials] = useState<DeployCredentialRow[]>([]);
  const [collectForm] = Form.useForm();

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
        setCollectCredentialId((prev) => pickCollectCredentialId(host, scopedItems, prev));
      })
      .catch(() => {
        if (active) {
          setCredentials([]);
          setCollectCredentialId(undefined);
        }
      });
    return () => {
      active = false;
    };
  }, [canListCredentials, collectVisible, host, isAdmin, validId]);

  const handleCollect = async () => {
    if (!validId) return;
    const useManagedCredential = credentials.length > 0 && Boolean(collectCredentialId);
    const values = (
      useManagedCredential ? collectForm.getFieldsValue() : await collectForm.validate()
    ) as Record<string, unknown>;
    setCollecting(true);
    setFingerprintMismatch(false);
    try {
      const payload = buildCollectPayload({
        useManagedCredential,
        collectCredentialId,
        values,
        showManualFingerprint,
        trustNewHostKey: canTrustHostKey && trustNewHostKey,
        saveDefaultCredential,
      });
      const result = await collectHostConfig(hostId, payload);
      if (result.sshHostFingerprint) {
        writeRememberedFingerprint(hostId, result.sshHostFingerprint);
      }
      onHostUpdated(result);
      setCollectVisible(false);
      setTrustNewHostKey(false);
      Message.success(t('business.cmdb.host.collectSuccess'));
    } catch (err) {
      if (isHostKeyMismatchError(err)) {
        setFingerprintMismatch(true);
      }
    } finally {
      onCollectionSettled();
      setCollecting(false);
    }
  };

  return {
    collectVisible,
    setCollectVisible,
    collecting,
    collectCredentialId,
    setCollectCredentialId,
    saveDefaultCredential,
    setSaveDefaultCredential,
    showManualFingerprint,
    setShowManualFingerprint,
    fingerprintMismatch,
    trustNewHostKey,
    setTrustNewHostKey,
    credentials,
    collectForm,
    openCollectModal,
    handleCollect,
  };
}

function useHostMonitoringController(options: {
  host: HostRow | null;
  hostId: number;
  validId: boolean;
  canViewMonitoring: boolean;
  canProbeMonitoring: boolean;
  t: (key: string) => string;
}) {
  const { host, hostId, validId, canViewMonitoring, canProbeMonitoring, t } = options;
  const [monitoringTargets, setMonitoringTargets] = useState<MonitoringTargetRow[]>([]);
  const [monitoringModalVisible, setMonitoringModalVisible] = useState(false);
  const [monitoringSubmitting, setMonitoringSubmitting] = useState(false);
  const [probingTargetId, setProbingTargetId] = useState<number | null>(null);
  const [monitoringForm] = Form.useForm();

  const loadMonitoringTargets = useCallback(async () => {
    if (!validId || !canViewMonitoring) return;
    try {
      const resp = await getMonitoringTargetList(undefined, true, hostId);
      setMonitoringTargets((resp.items || []).filter((item) => item.hostId === hostId));
    } catch {
      setMonitoringTargets([]);
    }
  }, [canViewMonitoring, hostId, validId]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadMonitoringTargets();
    });
  }, [loadMonitoringTargets]);

  const openMonitoringModal = useCallback(() => {
    monitoringForm.setFieldsValue({ port: 9100, metricsPath: '/metrics' });
    setMonitoringModalVisible(true);
  }, [monitoringForm]);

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
      await notifyNewHostMonitoringProbe(created.id, canProbeMonitoring, t);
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

  return {
    monitoringTargets,
    monitoringModalVisible,
    setMonitoringModalVisible,
    monitoringSubmitting,
    probingTargetId,
    monitoringForm,
    openMonitoringModal,
    handleCreateHostMonitoring,
    handleProbeTarget,
  };
}

interface HostDetailFailureViewProps {
  readonly error: unknown;
  readonly validId: boolean;
  readonly canViewList: boolean;
  readonly onRetry: () => void;
}

function HostDetailFailureView({
  error,
  validId,
  canViewList,
  onRetry,
}: Readonly<HostDetailFailureViewProps>) {
  const { t } = useTranslation();
  return (
    <PageContainer>
      <BusinessDetailError
        error={error}
        missing={!validId || isMissingDetail(error, 'business.cmdb.host.notFound')}
        missingText={t('business.cmdb.host.notFound')}
        listPath={canViewList ? '/business/cmdb/host' : '/system/profile'}
        listLabel={t(canViewList ? 'common.back' : 'system.profile.title')}
        onRetry={onRetry}
      />
    </PageContainer>
  );
}

interface HostDetailHeaderExtraProps {
  readonly host: HostRow;
  readonly canCreateDeploy: boolean;
  readonly canCollect: boolean;
  readonly canTransition: boolean;
  readonly transitioning: boolean;
  readonly onCollect: () => void;
  readonly onTransition: (action: HostStateTransitionPayload['action']) => void;
  readonly onNavigate: (path: string) => void;
}

function hostLifecycleActions(host: HostRow): Array<{
  action: HostStateTransitionPayload['action'];
  labelKey: string;
  confirmKey: string;
}> {
  switch (host.lifecycleState || host.status) {
    case 'pending':
      return [
        { action: 'assign', labelKey: 'business.cmdb.host.action.assign', confirmKey: 'business.cmdb.host.action.assignConfirm' },
        { action: 'retire', labelKey: 'business.cmdb.host.action.retire', confirmKey: 'business.cmdb.host.action.retireConfirm' },
      ];
    case 'assigned':
      return [
        { action: 'maintenance', labelKey: 'business.cmdb.host.action.maintenance', confirmKey: 'business.cmdb.host.action.maintenanceConfirm' },
        { action: 'retire', labelKey: 'business.cmdb.host.action.retire', confirmKey: 'business.cmdb.host.action.retireConfirm' },
      ];
    case 'maintenance':
      return [
        { action: 'retire', labelKey: 'business.cmdb.host.action.retire', confirmKey: 'business.cmdb.host.action.retireConfirm' },
      ];
    case 'retired':
      return [
        { action: 'restore', labelKey: 'business.cmdb.host.action.restore', confirmKey: 'business.cmdb.host.action.restoreConfirm' },
      ];
    default:
      return [];
  }
}

function HostDetailHeaderExtra({
  host,
  canCreateDeploy,
  canCollect,
  canTransition,
  transitioning,
  onCollect,
  onTransition,
  onNavigate,
}: Readonly<HostDetailHeaderExtraProps>) {
  const { t } = useTranslation();
  const canDirectDeploy = Boolean(
    host.businessScopeId &&
    host.businessScopeId > 0 &&
    (host.status === 'online' || host.status === 'assigned'),
  );
  const deployBtnType = canDirectDeploy ? 'primary' : 'secondary';
  const handleDeployFromHost = () => {
    const params = new URLSearchParams({
      createFor: 'cmdb-host',
      hostId: String(host.id),
    });
    if (host.businessScopeId && host.businessScopeId > 0) {
      params.set('businessScopeId', String(host.businessScopeId));
    }
    onNavigate(`/business/deploy/task?${params.toString()}`);
  };
  const lifecycleActions = canTransition ? hostLifecycleActions(host) : [];
  return (
    <Space wrap>
      {lifecycleActions.map((item) => (
        <Popconfirm
          key={item.action}
          title={t(item.confirmKey)}
          onOk={() => onTransition(item.action)}
          disabled={transitioning}
        >
          <Button loading={transitioning} disabled={transitioning}>
            {t(item.labelKey)}
          </Button>
        </Popconfirm>
      ))}
      {canCreateDeploy ? (
        <Button type={deployBtnType} icon={<IconTool />} onClick={handleDeployFromHost}>
          {t('business.cmdb.host.deployAction')}
        </Button>
      ) : null}
      {canCollect && host.os === 'linux' ? (
        <Button icon={<IconCode />} onClick={onCollect}>
          {t('business.cmdb.host.collect')}
        </Button>
      ) : null}
      <Button icon={<IconLeft />} onClick={() => onNavigate('/business/cmdb/host')}>
        {t('common.back')}
      </Button>
    </Space>
  );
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
  const [transitioning, setTransitioning] = useState(false);
  const [collectionRunsToken, setCollectionRunsToken] = useState(0);
  const [operationsRefreshToken, setOperationsRefreshToken] = useState(0);
  const [webshellVisible, setWebshellVisible] = useState(false);
  const [fileManagerVisible, setFileManagerVisible] = useState(false);

  const canCollect = hasPerm('business:cmdb:host:collect');
  const canTrustHostKey = hasPerm('business:cmdb:host:trust-key');
  const canTransition = hasPerm('business:cmdb:host:status');
  const canViewList = hasPerm('business:cmdb:host:view');
  const canViewInstances = hasPerm('business:service:list') || hasPerm('business:service:view');
  const canViewTasks = hasPerm('business:deploy:task:view');
  const canViewTaskDetail = hasPerm('business:deploy:task:detail');
  const canCreateDeploy = hasPerm('business:deploy:task:create') && canViewTasks;
  const canListCredentials = hasPerm('business:deploy:credential:list');
  const canViewMonitoring = hasPerm('business:observability:metric_source:view');
  const canCreateMonitoring = hasPerm('business:observability:metric_source:create');
  const canProbeMonitoring = hasPerm('business:observability:metric_source:update');
  const canReadGovernance = hasPerm('business:module-governance:view');
  const [ownershipEnabled, setOwnershipEnabled] = useState(true);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(async () => {
      const state = await loadCmdbIntegrationState(canReadGovernance);
      if (!cancelled) {
        setOwnershipEnabled(state.ownershipEnabled);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [canReadGovernance]);

  const hostStats = useMemo(() => buildHostStats(host, t), [host, t]);

  const loadDetail = useCallback(
    async (signal?: AbortSignal) => {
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
    },
    [hostId, validId],
  );

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      void loadDetail(controller.signal);
    });
    return () => controller.abort();
  }, [loadDetail]);

  const relations = useHostRelations({
    hostId,
    validId,
    canViewInstances,
    canViewTasks,
  });

  const collectCtrl = useHostCollectController({
    host,
    hostId,
    validId,
    initialCollectOpen: searchParams.get('collect') === '1',
    canListCredentials,
    canTrustHostKey,
    isAdmin,
    onHostUpdated: setHost,
    onCollectionSettled: () => setCollectionRunsToken((value) => value + 1),
    t,
  });

  const collectionRuns = useHostCollectionRuns({
    hostId,
    validId,
    refreshKey: `${host?.stateVersion ?? 0}:${collectionRunsToken}`,
  });

  const handleTransition = useCallback(
    async (action: HostStateTransitionPayload['action']) => {
      if (!host) return;
      setTransitioning(true);
      try {
        const updated = await transitionHostState(host.id, {
          action,
          expectedStateVersion: host.stateVersion,
        });
        setHost(updated);
        Message.success(t('business.cmdb.host.action.transitionSuccess'));
      } catch (err) {
        const messageKey = isRequestError(err) ? err.messageKey : undefined;
        if (messageKey === 'business.cmdb.host.activeServiceReference') {
          Message.error(t('business.cmdb.host.action.activeServiceReference'));
        } else if (messageKey === 'business.cmdb.host.stateStale') {
          Message.error(t('business.cmdb.host.action.stateStale'));
        } else {
          Message.error(t('business.cmdb.host.action.transitionFailed'));
        }
        // Refresh so a stale-state conflict does not leave an outdated version in memory.
        await loadDetail();
      } finally {
        setTransitioning(false);
      }
    },
    [host, loadDetail, t],
  );

  const monitoringCtrl = useHostMonitoringController({
    host,
    hostId,
    validId,
    canViewMonitoring,
    canProbeMonitoring,
    t,
  });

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

  if (loading) {
    return (
      <PageContainer>
        <PageLoading />
      </PageContainer>
    );
  }

  if (error || !host) {
    return (
      <HostDetailFailureView
        error={error}
        validId={validId}
        canViewList={canViewList}
        onRetry={() => void loadDetail()}
      />
    );
  }

  return (
    <>
      <DetailPage
        width="fluid"
        className="system-page-template"
        title={host.hostname}
        status={
          <Status
            status={hostStatusTone(host.status)}
            label={t(`business.cmdb.host.status.${host.status}`)}
            size="small"
          />
        }
        actions={
          <HostDetailHeaderExtra
            host={host}
            canCreateDeploy={canCreateDeploy}
            canCollect={canCollect}
            canTransition={canTransition}
            transitioning={transitioning}
            onCollect={collectCtrl.openCollectModal}
            onTransition={(action) => void handleTransition(action)}
            onNavigate={navigate}
          />
        }
        summary={<MetricCardGrid items={hostStats} />}
      >
        <Space direction="vertical" size={16} className="system-page-template">
          {!ownershipEnabled ? (
            <Alert type="info" content={t('business.cmdb.host.bizscopeIntegrationDisabled')} />
          ) : null}
          <HostBaseInfoCard host={host} ownershipEnabled={ownershipEnabled} />
          <CmdbHostWorkbench
            host={host}
            refreshToken={operationsRefreshToken}
            onOpenWebshell={() => setWebshellVisible(true)}
            onOpenFileManager={() => setFileManagerVisible(true)}
          />
          <HostCollectionInfoCard
            loading={collectionRuns.loading}
            error={collectionRuns.error}
            runs={collectionRuns.runs}
            onRetry={() => void collectionRuns.loadRuns()}
          />
          {canViewInstances ? (
            <HostRelatedInstancesCard
              loading={relations.instancesLoading}
              error={relations.instancesError}
              instances={relations.instances}
              columns={instanceColumns}
              onRetry={() => void relations.loadRelations()}
            />
          ) : null}
          {canViewTasks ? (
            <HostRecentDeploysCard
              loading={relations.tasksLoading}
              error={relations.tasksError}
              tasks={relations.recentTasks}
              onRetry={() => void relations.loadRelations()}
            />
          ) : null}
          <HostSystemAndLabelsCards host={host} />
          <HostInstalledComponentsCard host={host} canViewTaskDetail={canViewTaskDetail} />
          <HostMatchedGroupsCard host={host} />
          <HostObservabilityCard
            host={host}
            canViewMonitoring={canViewMonitoring}
            canCreateMonitoring={canCreateMonitoring}
            canProbeMonitoring={canProbeMonitoring}
            monitoringTargets={monitoringCtrl.monitoringTargets}
            probingTargetId={monitoringCtrl.probingTargetId}
            onProbeTarget={(targetId) => void monitoringCtrl.handleProbeTarget(targetId)}
            onOpenEnrollModal={monitoringCtrl.openMonitoringModal}
          />
        </Space>
      </DetailPage>
      <HostCollectModal
        visible={collectCtrl.collectVisible}
        host={host}
        form={collectCtrl.collectForm}
        collecting={collectCtrl.collecting}
        credentials={collectCtrl.credentials}
        collectCredentialId={collectCtrl.collectCredentialId}
        onCredentialChange={collectCtrl.setCollectCredentialId}
        saveDefaultCredential={collectCtrl.saveDefaultCredential}
        onSaveDefaultChange={collectCtrl.setSaveDefaultCredential}
        showManualFingerprint={collectCtrl.showManualFingerprint}
        onToggleManualFingerprint={() => collectCtrl.setShowManualFingerprint((prev) => !prev)}
        fingerprintMismatch={collectCtrl.fingerprintMismatch}
        trustNewHostKey={collectCtrl.trustNewHostKey}
        canTrustHostKey={canTrustHostKey}
        onTrustNewHostKeyChange={collectCtrl.setTrustNewHostKey}
        onSubmit={() => void collectCtrl.handleCollect()}
        onCancel={() => collectCtrl.setCollectVisible(false)}
      />
      <HostMonitoringEnrollModal
        visible={monitoringCtrl.monitoringModalVisible}
        host={host}
        form={monitoringCtrl.monitoringForm}
        submitting={monitoringCtrl.monitoringSubmitting}
        onSubmit={() => void monitoringCtrl.handleCreateHostMonitoring()}
        onCancel={() => monitoringCtrl.setMonitoringModalVisible(false)}
      />
      <CmdbWebshellModal
        visible={webshellVisible}
        host={host}
        onClose={() => {
          setWebshellVisible(false);
          setOperationsRefreshToken((value) => value + 1);
        }}
      />
      <CmdbFileManagerModal
        visible={fileManagerVisible}
        host={host}
        onClose={() => {
          setFileManagerVisible(false);
          setOperationsRefreshToken((value) => value + 1);
        }}
      />
    </>
  );
}
