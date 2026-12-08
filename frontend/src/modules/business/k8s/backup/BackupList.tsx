import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Message,
  Popconfirm,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Tooltip,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import {
  IconSync,
  IconDelete,
  IconPlus,
  IconEdit,
  IconPause,
  IconPlayArrow,
} from '@arco-design/web-react/icon';
import {
  AppModal,
  AppTable,
  GovernanceSummaryBar,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  SearchToolbar,
} from '../../../../components';
import PasswordInput from '../../../../components/patterns/forms/PasswordInput';
import { usePermission } from '../../../../hooks/usePermission';
import { useOpsContext } from '../../shared/opsContextStore';
import K8sContextBar from '../components/K8sContextBar';
import {
  getK8sBackupList,
  getK8sScheduleList,
  getK8sRestoreList,
  getK8sStorageLocationList,
  getK8sVeleroStatus,
  createK8sBackup,
  createK8sSchedule,
  updateK8sSchedule,
  deleteK8sSchedule,
  pauseK8sSchedule,
  resumeK8sSchedule,
  createK8sRestore,
  deleteK8sBackup,
  deleteK8sRestore,
  createK8sStorageLocation,
  deleteK8sStorageLocation,
  syncK8sBackupResources,
  type K8sBackupRow,
  type K8sScheduleRow,
  type K8sRestoreRow,
  type K8sStorageLocationRow,
  type K8sVeleroStatus,
} from '../api';
import '../../../../assets/list-page.css';
import '../../shared/ops-shared.css';

type BackupTab = 'backups' | 'schedules' | 'restores' | 'locations';

interface ScheduleFormValues {
  name: string;
  cronExpression: string;
  enabled: boolean;
  namespaces: string;
  ttl: number;
  storageLocation?: string;
}

interface RestoreFormValues {
  name: string;
  backupName: string;
  restorePvs: boolean;
}

interface LocationFormValues {
  name: string;
  provider: string;
  bucket: string;
  region?: string;
  endpoint?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  isDefault: boolean;
}

function splitNamespaces(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

interface ManualBackupFormValues {
  name: string;
  backupType: string;
  namespaces?: string;
  labelSelector?: string;
  includePvs: boolean;
  ttl: number;
  storageLocation?: string;
}

export default function BackupList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const { context: opsContext } = useOpsContext();
  const [clusterId, setClusterId] = useState<number | undefined>(() => opsContext.clusterId);
  const [tab, setTab] = useState<BackupTab>('backups');
  const [keyword, setKeyword] = useState('');
  const [backupData, setBackupData] = useState<K8sBackupRow[]>([]);
  const [scheduleData, setScheduleData] = useState<K8sScheduleRow[]>([]);
  const [restoreData, setRestoreData] = useState<K8sRestoreRow[]>([]);
  const [locationData, setLocationData] = useState<K8sStorageLocationRow[]>([]);
  const [veleroStatus, setVeleroStatus] = useState<K8sVeleroStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const [manualBackupModal, setManualBackupModal] = useState(false);
  const [scheduleModal, setScheduleModal] = useState<{ open: boolean; editing?: K8sScheduleRow }>({
    open: false,
  });
  const [restoreModal, setRestoreModal] = useState(false);
  const [locationModal, setLocationModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [manualBackupForm] = Form.useForm<ManualBackupFormValues>();
  const [scheduleForm] = Form.useForm<ScheduleFormValues>();
  const [restoreForm] = Form.useForm<RestoreFormValues>();
  const [locationForm] = Form.useForm<LocationFormValues>();

  const canCreate = hasPerm('business:k8s:backup:create');
  const canUpdate = hasPerm('business:k8s:backup:update');
  const canDelete = hasPerm('business:k8s:backup:delete');

  const loadData = useCallback(async () => {
    if (!clusterId) {
      setBackupData([]);
      setScheduleData([]);
      setRestoreData([]);
      setLocationData([]);
      setVeleroStatus(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [backupResult, scheduleResult, restoreResult, locationResult, veleroResult] =
        await Promise.all([
          getK8sBackupList({ clusterId, pageSize: 200 }),
          getK8sScheduleList({ clusterId, pageSize: 200 }),
          getK8sRestoreList({ clusterId, pageSize: 200 }),
          getK8sStorageLocationList(clusterId),
          getK8sVeleroStatus(clusterId),
        ]);
      setBackupData(backupResult.items);
      setScheduleData(scheduleResult.items);
      setRestoreData(restoreResult.items);
      setLocationData(locationResult);
      setVeleroStatus(veleroResult);
    } catch (requestError) {
      setError(requestError);
      setBackupData([]);
      setScheduleData([]);
      setRestoreData([]);
      setLocationData([]);
      setVeleroStatus(null);
      Message.error(t('common.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [clusterId, t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const handleSync = useCallback(async () => {
    if (!clusterId) return;
    setSyncing(true);
    try {
      const result = await syncK8sBackupResources(clusterId);
      Message.success(
        t('business.k8s.backup.sync.success', {
          backups: result.backups,
          schedules: result.schedules,
          restores: result.restores,
          locations: result.locations,
        }),
      );
      await loadData();
    } catch {
      Message.error(t('business.k8s.backup.sync.failed'));
    } finally {
      setSyncing(false);
    }
  }, [clusterId, loadData, t]);

  const heroMetrics = useMemo(
    () => [
      {
        key: 'backup',
        label: t('business.k8s.backup.tab.backups'),
        value: backupData.length,
      },
      {
        key: 'schedule',
        label: t('business.k8s.backup.tab.schedules'),
        value: scheduleData.length,
      },
      {
        key: 'restore',
        label: t('business.k8s.backup.tab.restores'),
        value: restoreData.length,
      },
      {
        key: 'location',
        label: t('business.k8s.backup.tab.locations'),
        value: locationData.length,
      },
    ],
    [backupData.length, scheduleData.length, restoreData.length, locationData.length, t],
  );

  const runAction = useCallback(
    async (action: () => Promise<unknown>, successKey: string, failureKey: string) => {
      try {
        await action();
        Message.success(t(successKey));
        await loadData();
      } catch {
        Message.error(t(failureKey));
      }
    },
    [loadData, t],
  );

  const statusColor = useCallback((status: string) => {
    switch (status) {
      case 'Completed':
        return 'green';
      case 'InProgress':
        return 'blue';
      case 'Failed':
        return 'red';
      case 'New':
        return 'gray';
      default:
        return 'gray';
    }
  }, []);

  const phaseColor = useCallback((phase?: string) => {
    switch (phase) {
      case 'Available':
        return 'green';
      case 'Unavailable':
        return 'red';
      case 'InProgress':
        return 'blue';
      case 'Completed':
        return 'green';
      case 'Failed':
      case 'PartiallyFailed':
        return 'red';
      default:
        return 'gray';
    }
  }, []);

  const openScheduleModal = useCallback(
    (row?: K8sScheduleRow) => {
      setScheduleModal({ open: true, editing: row });
      const template = (row?.backupTemplate ?? {}) as {
        includedNamespaces?: string[];
        ttl?: number;
        storageLocation?: string;
      };
      scheduleForm.setFieldsValue({
        name: row?.name ?? '',
        cronExpression: row?.cronExpression ?? '0 2 * * *',
        enabled: row?.enabled ?? true,
        namespaces: (template.includedNamespaces ?? []).join(','),
        ttl: template.ttl ?? 24,
        storageLocation: template.storageLocation ?? '',
      });
    },
    [scheduleForm],
  );

  const submitSchedule = useCallback(
    async (values: ScheduleFormValues) => {
      if (!clusterId) return;
      setSubmitting(true);
      try {
        const payload = {
          name: values.name,
          clusterId,
          cronExpression: values.cronExpression,
          enabled: values.enabled,
          backupTemplate: {
            name: values.name,
            clusterId,
            backupType: 'namespace',
            includedNamespaces: splitNamespaces(values.namespaces),
            includePvs: true,
            ttl: values.ttl ?? 24,
            storageLocation: values.storageLocation || undefined,
          },
        };
        if (scheduleModal.editing) {
          await updateK8sSchedule(scheduleModal.editing.id, payload);
        } else {
          await createK8sSchedule(payload);
        }
        Message.success(t('business.k8s.backup.schedule.saveSuccess'));
        setScheduleModal({ open: false });
        await loadData();
      } catch {
        Message.error(t('business.k8s.backup.schedule.saveFailed'));
      } finally {
        setSubmitting(false);
      }
    },
    [clusterId, loadData, scheduleModal.editing, t],
  );

  const submitRestore = useCallback(
    async (values: RestoreFormValues) => {
      if (!clusterId) return;
      setSubmitting(true);
      try {
        await createK8sRestore({
          name: values.name,
          clusterId,
          backupName: values.backupName,
          restorePvs: values.restorePvs,
        });
        Message.success(t('business.k8s.backup.restore.createSuccess'));
        setRestoreModal(false);
        await loadData();
      } catch {
        Message.error(t('business.k8s.backup.restore.createFailed'));
      } finally {
        setSubmitting(false);
      }
    },
    [clusterId, loadData, t],
  );

  const submitManualBackup = useCallback(
    async (values: ManualBackupFormValues) => {
      if (!clusterId) return;
      setSubmitting(true);
      try {
        await createK8sBackup({
          name: values.name,
          clusterId,
          backupType: values.backupType || 'namespace',
          includedNamespaces: splitNamespaces(values.namespaces),
          labelSelector: values.labelSelector || undefined,
          includePvs: values.includePvs,
          ttl: values.ttl ?? 72,
          storageLocation: values.storageLocation || undefined,
        });
        Message.success(t('business.k8s.backup.manual.createSuccess'));
        setManualBackupModal(false);
        await loadData();
      } catch {
        Message.error(t('business.k8s.backup.manual.createFailed'));
      } finally {
        setSubmitting(false);
      }
    },
    [clusterId, loadData, t],
  );

  const submitLocation = useCallback(
    async (values: LocationFormValues) => {
      if (!clusterId) return;
      setSubmitting(true);
      try {
        await createK8sStorageLocation({
          name: values.name,
          clusterId,
          provider: values.provider,
          bucket: values.bucket,
          region: values.region,
          endpoint: values.endpoint,
          accessKeyId: values.accessKeyId,
          secretAccessKey: values.secretAccessKey,
          isDefault: values.isDefault,
        });
        Message.success(t('business.k8s.backup.location.createSuccess'));
        setLocationModal(false);
        await loadData();
      } catch {
        Message.error(t('business.k8s.backup.location.createFailed'));
      } finally {
        setSubmitting(false);
      }
    },
    [clusterId, loadData, t],
  );

  const backupColumns = useMemo<ColumnProps<K8sBackupRow>[]>(
    () => [
      { title: t('business.k8s.backup.field.name'), dataIndex: 'name', width: 260 },
      {
        title: t('business.k8s.backup.field.storageLocation'),
        dataIndex: 'storageLocation',
        width: 180,
        render: (value?: string) => value || '-',
      },
      {
        title: t('business.k8s.backup.field.status'),
        dataIndex: 'status',
        width: 140,
        render: (_: unknown, row) => (
          <Tooltip content={row.phase ?? row.status}>
            <Tag color={statusColor(row.status)}>{row.phase ?? row.status}</Tag>
          </Tooltip>
        ),
      },
      { title: t('business.k8s.backup.field.ttl'), dataIndex: 'ttl', width: 80, render: (v: number) => `${v}h` },
      {
        title: t('business.k8s.backup.field.errors'),
        dataIndex: 'errors',
        width: 110,
        render: (_: unknown, row) => `${row.errors}/${row.warnings}`,
      },
      {
        title: t('business.k8s.backup.field.createdAt'),
        dataIndex: 'createdAt',
        width: 190,
        render: (value: string) => formatTime(value),
      },
      {
        title: t('common.action'),
        width: 100,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space className="system-list__actions">
            {canDelete ? (
              <Popconfirm
                title={t('business.k8s.backup.deleteConfirm', { name: row.name })}
                onOk={() =>
                  void runAction(
                    () => deleteK8sBackup(row.id),
                    'business.k8s.backup.deleteSuccess',
                    'common.deleteFailed',
                  )
                }
              >
                <Button type="text" size="small" status="danger" icon={<IconDelete />}>
                  {t('common.delete')}
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        ),
      },
    ],
    [canDelete, runAction, statusColor, t],
  );

  const scheduleColumns = useMemo<ColumnProps<K8sScheduleRow>[]>(
    () => [
      { title: t('business.k8s.backup.field.name'), dataIndex: 'name', width: 240 },
      { title: t('business.k8s.backup.field.cron'), dataIndex: 'cronExpression', width: 140 },
      {
        title: t('business.k8s.backup.field.status'),
        dataIndex: 'enabled',
        width: 110,
        render: (value: boolean) => (
          <Tag color={value ? 'green' : 'gray'}>
            {value ? t('business.k8s.backup.schedule.active') : t('business.k8s.backup.schedule.paused')}
          </Tag>
        ),
      },
      {
        title: t('business.k8s.backup.lastBackup'),
        dataIndex: 'lastBackupStatus',
        width: 140,
        render: (value?: string) => value || '-',
      },
      {
        title: t('business.k8s.backup.field.lastBackupTime'),
        dataIndex: 'lastBackupTime',
        width: 190,
        render: (value?: string) => (value ? formatTime(value) : '-'),
      },
      {
        title: t('common.action'),
        width: 240,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space className="system-list__actions">
            {canUpdate ? (
              <>
                <Button
                  type="text"
                  size="small"
                  icon={<IconEdit />}
                  onClick={() => openScheduleModal(row)}
                >
                  {t('common.edit')}
                </Button>
                <Button
                  type="text"
                  size="small"
                  icon={row.enabled ? <IconPause /> : <IconPlayArrow />}
                  onClick={() =>
                    void runAction(
                      () => (row.enabled ? pauseK8sSchedule(row.id) : resumeK8sSchedule(row.id)),
                      'business.k8s.backup.schedule.toggleSuccess',
                      'business.k8s.backup.schedule.toggleFailed',
                    )
                  }
                >
                  {row.enabled
                    ? t('business.k8s.backup.schedule.pause')
                    : t('business.k8s.backup.schedule.resume')}
                </Button>
              </>
            ) : null}
            {canDelete ? (
              <Popconfirm
                title={t('business.k8s.backup.deleteConfirm', { name: row.name })}
                onOk={() =>
                  void runAction(
                    () => deleteK8sSchedule(row.id),
                    'business.k8s.backup.deleteSuccess',
                    'common.deleteFailed',
                  )
                }
              >
                <Button type="text" size="small" status="danger" icon={<IconDelete />}>
                  {t('common.delete')}
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        ),
      },
    ],
    [canDelete, canUpdate, openScheduleModal, runAction, t],
  );

  const restoreColumns = useMemo<ColumnProps<K8sRestoreRow>[]>(
    () => [
      { title: t('business.k8s.backup.field.name'), dataIndex: 'name', width: 240 },
      { title: t('business.k8s.backup.field.backup'), dataIndex: 'backupName', width: 260 },
      {
        title: t('business.k8s.backup.field.status'),
        dataIndex: 'status',
        width: 140,
        render: (_: unknown, row) => (
          <Tag color={statusColor(row.status)}>{row.phase ?? row.status}</Tag>
        ),
      },
      {
        title: t('business.k8s.backup.field.pvs'),
        dataIndex: 'restorePvs',
        width: 70,
        render: (value: boolean) => (value ? t('common.yes') : t('common.no')),
      },
      {
        title: t('business.k8s.backup.field.createdAt'),
        dataIndex: 'createdAt',
        width: 190,
        render: (value: string) => formatTime(value),
      },
      {
        title: t('common.action'),
        width: 100,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space className="system-list__actions">
            {canDelete ? (
              <Popconfirm
                title={t('business.k8s.backup.deleteConfirm', { name: row.name })}
                onOk={() =>
                  void runAction(
                    () => deleteK8sRestore(row.id),
                    'business.k8s.backup.deleteSuccess',
                    'common.deleteFailed',
                  )
                }
              >
                <Button type="text" size="small" status="danger" icon={<IconDelete />}>
                  {t('common.delete')}
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        ),
      },
    ],
    [canDelete, runAction, statusColor, t],
  );

  const locationColumns = useMemo<ColumnProps<K8sStorageLocationRow>[]>(
    () => [
      { title: t('business.k8s.backup.field.name'), dataIndex: 'name', width: 220 },
      { title: t('business.k8s.backup.field.provider'), dataIndex: 'provider', width: 100 },
      { title: t('business.k8s.backup.field.bucket'), dataIndex: 'bucket', width: 200 },
      { title: t('business.k8s.backup.field.region'), dataIndex: 'region', width: 120 },
      {
        title: t('business.k8s.backup.field.phase'),
        dataIndex: 'phase',
        width: 130,
        render: (value: string | undefined, row) =>
          value ? (
            <Tooltip content={row.message || value}>
              <Tag color={phaseColor(value)}>{value}</Tag>
            </Tooltip>
          ) : (
            '-'
          ),
      },
      {
        title: t('business.k8s.backup.field.default'),
        dataIndex: 'isDefault',
        width: 90,
        render: (value: boolean) => (value ? <Tag color="blue">{t('business.k8s.backup.field.default')}</Tag> : null),
      },
      {
        title: t('common.action'),
        width: 100,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space className="system-list__actions">
            {canDelete ? (
              <Popconfirm
                title={t('business.k8s.backup.deleteConfirm', { name: row.name })}
                onOk={() =>
                  void runAction(
                    () => deleteK8sStorageLocation(row.id),
                    'business.k8s.backup.deleteSuccess',
                    'common.deleteFailed',
                  )
                }
              >
                <Button type="text" size="small" status="danger" icon={<IconDelete />}>
                  {t('common.delete')}
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        ),
      },
    ],
    [canDelete, phaseColor, runAction, t],
  );

  const emptyText = useMemo(() => {
    if (tab === 'schedules') return t('business.k8s.backup.emptySchedules');
    if (tab === 'restores') return t('business.k8s.backup.emptyRestores');
    if (tab === 'locations') return t('business.k8s.backup.emptyLocations');
    return t('business.k8s.backup.empty');
  }, [t, tab]);

  const qLower = keyword.trim().toLowerCase();
  const filteredBackups = useMemo(
    () => (qLower ? backupData.filter((r) => r.name.toLowerCase().includes(qLower)) : backupData),
    [backupData, qLower],
  );
  const filteredSchedules = useMemo(
    () => (qLower ? scheduleData.filter((r) => r.name.toLowerCase().includes(qLower)) : scheduleData),
    [scheduleData, qLower],
  );
  const filteredRestores = useMemo(
    () => (qLower ? restoreData.filter((r) => r.name.toLowerCase().includes(qLower)) : restoreData),
    [restoreData, qLower],
  );
  const filteredLocations = useMemo(
    () => (qLower ? locationData.filter((r) => r.name.toLowerCase().includes(qLower)) : locationData),
    [locationData, qLower],
  );

  const tabContent = useMemo(() => {
    if (!clusterId) return <PageEmpty description={t('business.k8s.backup.selectClusterHint')} />;
    if (loading) return <PageLoading />;
    if (error) return <PageError onRetry={loadData} />;

    if (tab === 'backups') {
      if (filteredBackups.length === 0) return <PageEmpty description={emptyText} />;
      return (
        <AppTable
          className="system-list__table"
          rowKey="id"
          columns={backupColumns}
          data={filteredBackups}
          pagination={false}
          scroll={{ x: 'max-content' }}
        />
      );
    }
    if (tab === 'schedules') {
      if (filteredSchedules.length === 0) return <PageEmpty description={emptyText} />;
      return (
        <AppTable
          className="system-list__table"
          rowKey="id"
          columns={scheduleColumns}
          data={filteredSchedules}
          pagination={false}
          scroll={{ x: 'max-content' }}
        />
      );
    }
    if (tab === 'restores') {
      if (filteredRestores.length === 0) return <PageEmpty description={emptyText} />;
      return (
        <AppTable
          className="system-list__table"
          rowKey="id"
          columns={restoreColumns}
          data={filteredRestores}
          pagination={false}
          scroll={{ x: 'max-content' }}
        />
      );
    }
    if (filteredLocations.length === 0) return <PageEmpty description={emptyText} />;
    return (
      <AppTable
        className="system-list__table"
        rowKey="id"
        columns={locationColumns}
        data={filteredLocations}
        pagination={false}
        scroll={{ x: 'max-content' }}
      />
    );
  }, [
    clusterId,
    loading,
    error,
    tab,
    filteredBackups,
    filteredSchedules,
    filteredRestores,
    filteredLocations,
    backupColumns,
    scheduleColumns,
    restoreColumns,
    locationColumns,
    emptyText,
    loadData,
    t,
  ]);

  const primaryAction = useMemo(() => {
    if (!canCreate || !clusterId) return null;
    if (tab === 'backups') {
      return (
        <Button
          type="primary"
          icon={<IconPlus />}
          onClick={() => {
            manualBackupForm.setFieldsValue({
              name: `backup-${Date.now()}`,
              backupType: opsContext.namespace ? 'namespace' : 'cluster',
              namespaces: opsContext.namespace || '',
              labelSelector: '',
              includePvs: true,
              ttl: 72,
              storageLocation: locationData.find((item) => item.isDefault)?.name || '',
            });
            setManualBackupModal(true);
          }}
        >
          {t('business.k8s.backup.manual.trigger')}
        </Button>
      );
    }
    if (tab === 'schedules') {
      return (
        <Button type="primary" icon={<IconPlus />} onClick={() => openScheduleModal()}>
          {t('business.k8s.backup.schedule.create')}
        </Button>
      );
    }
    if (tab === 'restores') {
      return (
        <Button
          type="primary"
          icon={<IconPlus />}
          disabled={backupData.length === 0}
          onClick={() => {
            restoreForm.setFieldsValue({
              name: `restore-${Date.now()}`,
              backupName: backupData[0]?.name,
              restorePvs: true,
            });
            setRestoreModal(true);
          }}
        >
          {t('business.k8s.backup.restore.create')}
        </Button>
      );
    }
    if (tab === 'locations') {
      return (
        <Button
          type="primary"
          icon={<IconPlus />}
          onClick={() => {
            locationForm.setFieldsValue({
              name: '',
              provider: 'minio',
              bucket: '',
              region: 'us-east-1',
              endpoint: '',
              isDefault: false,
            });
            setLocationModal(true);
          }}
        >
          {t('business.k8s.backup.location.create')}
        </Button>
      );
    }
    return null;
  }, [backupData, canCreate, clusterId, locationData, locationForm, manualBackupForm, openScheduleModal, opsContext.namespace, restoreForm, t, tab]);

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          title={t('business.k8s.backup.hero.title')}
          description={
            veleroStatus
              ? `${t('business.k8s.backup.veleroStatus')}: ${veleroState(veleroStatus, t)}`
              : undefined
          }
          metrics={heroMetrics}
        />
        <K8sContextBar
          clusterId={clusterId}
          showNamespace={false}
          onClusterChange={(value) => setClusterId(value)}
          extra={
            <>
              <Button
                icon={<IconSync />}
                loading={syncing}
                onClick={() => void handleSync()}
                disabled={!clusterId || loading}
              >
                {t('business.k8s.backup.sync.action')}
              </Button>
              {primaryAction}
            </>
          }
        />
        <SearchToolbar
          keyword={keyword}
          keywordPlaceholder={t('common.keyword')}
          onKeywordChange={setKeyword}
          hasActiveFilters={Boolean(keyword)}
          onClearAll={() => setKeyword('')}
        />
        <Card className="page-panel system-list__table-card">
          <Tabs activeTab={tab} onChange={(key) => setTab(key as BackupTab)}>
            <Tabs.TabPane
              key="backups"
              title={`${t('business.k8s.backup.tab.backups')} (${backupData.length})`}
            />
            <Tabs.TabPane
              key="schedules"
              title={`${t('business.k8s.backup.tab.schedules')} (${scheduleData.length})`}
            />
            <Tabs.TabPane
              key="restores"
              title={`${t('business.k8s.backup.tab.restores')} (${restoreData.length})`}
            />
            <Tabs.TabPane
              key="locations"
              title={`${t('business.k8s.backup.tab.locations')} (${locationData.length})`}
            />
          </Tabs>
          <div className="ops-mt-md">{tabContent}</div>
        </Card>
      </Space>

      <AppModal
        size="md"
        title={t('business.k8s.backup.manual.title')}
        visible={manualBackupModal}
        confirmLoading={submitting}
        onOk={() => manualBackupForm.submit()}
        onCancel={() => setManualBackupModal(false)}
      >
        <Form form={manualBackupForm} layout="vertical" onSubmit={submitManualBackup}>
          <Form.Item
            label={t('business.k8s.backup.field.name')}
            field="name"
            rules={[{ required: true, message: t('business.k8s.backup.form.required') }]}
          >
            <Input placeholder="manual-backup-01" />
          </Form.Item>
          <Form.Item label={t('business.k8s.backup.manual.type')} field="backupType">
            <Select>
              <Select.Option value="cluster">{t('business.k8s.backup.manual.typeCluster')}</Select.Option>
              <Select.Option value="namespace">{t('business.k8s.backup.manual.typeNamespace')}</Select.Option>
            </Select>
          </Form.Item>
          <Form.Item label={t('business.k8s.backup.field.namespaces')} field="namespaces">
            <Input placeholder="default,app" />
          </Form.Item>
          <Form.Item label={t('business.k8s.backup.manual.labelSelector')} field="labelSelector">
            <Input placeholder="app=web" />
          </Form.Item>
          <Form.Item label="TTL (h)" field="ttl">
            <InputNumber min={1} max={8760} className="ops-full-width" />
          </Form.Item>
          <Form.Item label={t('business.k8s.backup.field.storageLocation')} field="storageLocation">
            <Select allowClear placeholder={t('business.k8s.backup.form.defaultLocation')}>
              {locationData.map((location) => (
                <Select.Option key={location.id} value={location.name}>
                  {location.name}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item label={t('business.k8s.backup.manual.includePvs')} field="includePvs" triggerPropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </AppModal>

      <AppModal
        size="md"
        title={
          scheduleModal.editing
            ? t('business.k8s.backup.schedule.editTitle')
            : t('business.k8s.backup.schedule.createTitle')
        }
        visible={scheduleModal.open}
        confirmLoading={submitting}
        onOk={() => scheduleForm.submit()}
        onCancel={() => setScheduleModal({ open: false })}
      >
        <Form form={scheduleForm} layout="vertical" onSubmit={submitSchedule}>
          <Form.Item
            label={t('business.k8s.backup.field.name')}
            field="name"
            rules={[{ required: true, message: t('business.k8s.backup.form.required') }]}
          >
            <Input placeholder="nightly-backup" />
          </Form.Item>
          <Form.Item
            label="Cron"
            field="cronExpression"
            rules={[{ required: true, message: t('business.k8s.backup.form.required') }]}
            extra={t('business.k8s.backup.schedule.cronHint')}
          >
            <Input placeholder="0 2 * * *" />
          </Form.Item>
          <Form.Item label={t('business.k8s.backup.field.namespaces')} field="namespaces">
            <Input placeholder="default,app" />
          </Form.Item>
          <Form.Item label="TTL (h)" field="ttl">
            <InputNumber min={1} max={8760} className="ops-full-width" />
          </Form.Item>
          <Form.Item
            label={t('business.k8s.backup.field.storageLocation')}
            field="storageLocation"
          >
            <Select allowClear placeholder={t('business.k8s.backup.form.defaultLocation')}>
              {locationData.map((location) => (
                <Select.Option key={location.id} value={location.name}>
                  {location.name}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item
            label={t('business.k8s.backup.schedule.enabled')}
            field="enabled"
            triggerPropName="checked"
          >
            <Switch />
          </Form.Item>
        </Form>
      </AppModal>

      <AppModal
        size="md"
        title={t('business.k8s.backup.restore.createTitle')}
        visible={restoreModal}
        confirmLoading={submitting}
        onOk={() => restoreForm.submit()}
        onCancel={() => setRestoreModal(false)}
      >
        <Form form={restoreForm} layout="vertical" onSubmit={submitRestore}>
          <Form.Item
            label={t('business.k8s.backup.field.name')}
            field="name"
            rules={[{ required: true, message: t('business.k8s.backup.form.required') }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            label="Backup"
            field="backupName"
            rules={[{ required: true, message: t('business.k8s.backup.form.required') }]}
          >
            <Select showSearch>
              {backupData.map((backup) => (
                <Select.Option key={backup.id} value={backup.name}>
                  {`${backup.name} (${backup.phase ?? backup.status})`}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item
            label={t('business.k8s.backup.restore.restorePvs')}
            field="restorePvs"
            triggerPropName="checked"
          >
            <Switch />
          </Form.Item>
        </Form>
      </AppModal>

      <AppModal
        size="md"
        title={t('business.k8s.backup.location.createTitle')}
        visible={locationModal}
        confirmLoading={submitting}
        onOk={() => locationForm.submit()}
        onCancel={() => setLocationModal(false)}
      >
        <Form form={locationForm} layout="vertical" onSubmit={submitLocation}>
          <Form.Item
            label={t('business.k8s.backup.field.name')}
            field="name"
            rules={[{ required: true, message: t('business.k8s.backup.form.required') }]}
          >
            <Input placeholder="minio-primary" />
          </Form.Item>
          <Form.Item label="Provider" field="provider" rules={[{ required: true }]}>
            <Select>
              <Select.Option value="minio">MinIO</Select.Option>
              <Select.Option value="aws">AWS S3</Select.Option>
              <Select.Option value="azure">Azure Blob</Select.Option>
              <Select.Option value="gcp">GCS</Select.Option>
            </Select>
          </Form.Item>
          <Form.Item
            label="Bucket"
            field="bucket"
            rules={[{ required: true, message: t('business.k8s.backup.form.required') }]}
          >
            <Input />
          </Form.Item>
          <Form.Item label="Region" field="region">
            <Input placeholder="us-east-1" />
          </Form.Item>
          <Form.Item label="Endpoint" field="endpoint">
            <Input placeholder="https://minio.example.com:9000" />
          </Form.Item>
          <Form.Item label="AccessKey" field="accessKeyId">
            <Input autoComplete="off" />
          </Form.Item>
          <Form.Item label="SecretKey" field="secretAccessKey">
            <PasswordInput autoComplete="new-password" />
          </Form.Item>
          <Form.Item label="Default" field="isDefault" triggerPropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </AppModal>
    </PageContainer>
  );
}

function veleroState(status: K8sVeleroStatus, t: (key: string) => string): string {
  const phase = status.installed
    ? t('business.k8s.backup.velero.installed')
    : t('business.k8s.backup.velero.notInstalled');
  return status.version ? `${phase} (${veleroVersion(status.version)})` : phase;
}

function veleroVersion(image: string): string {
  // Extract version from image tag like velero/velero:v1.12.0
  const parts = image.split(':');
  return parts.at(-1) ?? image;
}

function formatTime(value?: string): string {
  if (!value) return '-';
  return value.replace('T', ' ').replace(/(\.\d+)?(Z|[+-]\d{2}:\d{2})$/, '');
}
