import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Card,
  Message,
  Popconfirm,
  Space,
  Tabs,
  Typography,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import {
  AppTable,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  Status,
} from '../../../components';
import { formatDateTime } from '../../../core/format/dateTime';
import { usePermission } from '../../../hooks/usePermission';
import { requestErrorKey } from '../cmdb/host/requestErrorKey';
import {
  getIntegrations,
  getModulePlanEntries,
  getModules,
  setIntegrationEnabled,
  setModuleDesiredState,
  type IntegrationRow,
  type ModulePlanEntry,
  type ModuleStateRow,
} from './api';
import {
  integrationCanToggle,
  integrationStatusLabelKey,
  integrationStatusTone,
  moduleDependencyOk,
  moduleDesiredLabelKey,
  moduleRuntimeLabelKey,
  moduleStatusTone,
} from './governanceDsl';
import '../../../assets/list-page.css';

function TablePanel<T>({
  loading,
  error,
  data,
  columns,
  rowKey,
  onRetry,
  emptyKey,
}: Readonly<{
  loading: boolean;
  error: unknown;
  data: T[];
  columns: ColumnProps<T>[];
  rowKey: string;
  onRetry: () => void | Promise<void>;
  emptyKey: string;
}>) {
  const { t } = useTranslation();
  if (loading && data.length === 0) {
    return (
      <Card className="page-panel system-list__table-card">
        <PageLoading />
      </Card>
    );
  }
  if (!loading && error && data.length === 0) {
    return (
      <Card className="page-panel system-list__table-card">
        <PageError
          description={t(requestErrorKey(error), { defaultValue: t('common.loadFailedDesc') })}
          onRetry={onRetry}
        />
      </Card>
    );
  }
  if (!loading && !error && data.length === 0) {
    return (
      <Card className="page-panel system-list__table-card">
        <PageEmpty description={t(emptyKey)} />
      </Card>
    );
  }
  return (
    <Card className="page-panel system-list__table-card">
      <AppTable
        className="system-list__table"
        columns={columns}
        data={data}
        loading={loading}
        rowKey={rowKey}
        pagination={false}
        scroll={{ x: 'max-content' }}
      />
    </Card>
  );
}

function ModuleTable({
  rows,
  loading,
  error,
  canUpdate,
  pendingId,
  onToggle,
  onRetry,
}: Readonly<{
  rows: ModuleStateRow[];
  loading: boolean;
  error: unknown;
  canUpdate: boolean;
  pendingId: string | null;
  onToggle: (row: ModuleStateRow) => void | Promise<void>;
  onRetry: () => void | Promise<void>;
}>) {
  const { t } = useTranslation();
  const columns = useMemo<ColumnProps<ModuleStateRow>[]>(
    () => [
      {
        title: t('business.module_governance.column.module'),
        dataIndex: 'moduleId',
        width: 220,
        render: (value: string) => (
          <Typography.Text className="module-governance-name">{value}</Typography.Text>
        ),
      },
      {
        title: t('business.module_governance.column.desired'),
        dataIndex: 'desiredState',
        width: 140,
        render: (_: unknown, row) => (
          <Status
            status={row.desiredState === 'enabled' ? 'success' : 'neutral'}
            label={t(moduleDesiredLabelKey(row.desiredState))}
            size="small"
          />
        ),
      },
      {
        title: t('business.module_governance.column.runtime'),
        dataIndex: 'runtimeState',
        width: 170,
        render: (_: unknown, row) => (
          <Space direction="vertical" size={2}>
            <Status
              status={moduleStatusTone(row.runtimeState)}
              label={t(moduleRuntimeLabelKey(row.runtimeState))}
              size="small"
            />
            {row.restartRequired ? (
              <Typography.Text type="secondary" className="module-governance-desc">
                {t('business.module_governance.restartRequired')}
              </Typography.Text>
            ) : null}
          </Space>
        ),
      },
      {
        title: t('business.module_governance.column.dependency'),
        dataIndex: 'dependencyStatus',
        width: 200,
        render: (_: unknown, row) =>
          moduleDependencyOk(row) ? (
            <Status
              status="success"
              label={t('business.module_governance.dependency.ok')}
              size="small"
            />
          ) : (
            <Status
              status="error"
              label={t('business.module_governance.dependency.missing', {
                module: row.dependencyStatus.replace(/^missing:/, ''),
              })}
              size="small"
            />
          ),
      },
      {
        title: t('business.module_governance.column.configVersion'),
        dataIndex: 'configVersion',
        width: 120,
      },
      {
        title: t('business.module_governance.column.updatedAt'),
        dataIndex: 'updatedAt',
        width: 180,
        render: (value: string) => (value ? formatDateTime(value) : '-'),
      },
      {
        title: t('common.action'),
        key: 'action',
        fixed: 'right',
        width: 180,
        render: (_: unknown, row) =>
          canUpdate ? (
            <Popconfirm
              title={
                row.desiredState === 'enabled'
                  ? t('business.module_governance.confirmDisable')
                  : t('business.module_governance.confirmEnable')
              }
              okText={t('common.confirm')}
              onOk={() => onToggle(row)}
            >
              <Button
                type="text"
                size="small"
                loading={pendingId === row.moduleId}
                disabled={pendingId !== null && pendingId !== row.moduleId}
              >
                {row.desiredState === 'enabled'
                  ? t('business.module_governance.action.disable')
                  : t('business.module_governance.action.enable')}
              </Button>
            </Popconfirm>
          ) : (
            <Typography.Text type="secondary">-</Typography.Text>
          ),
      },
    ],
    [canUpdate, onToggle, pendingId, t],
  );

  return (
    <TablePanel
      loading={loading}
      error={error}
      data={rows}
      columns={columns}
      rowKey="moduleId"
      onRetry={onRetry}
      emptyKey="business.module_governance.empty"
    />
  );
}

function IntegrationTable({
  rows,
  loading,
  error,
  canUpdate,
  pendingId,
  onToggle,
  onRetry,
}: Readonly<{
  rows: IntegrationRow[];
  loading: boolean;
  error: unknown;
  canUpdate: boolean;
  pendingId: string | null;
  onToggle: (row: IntegrationRow) => void | Promise<void>;
  onRetry: () => void | Promise<void>;
}>) {
  const { t } = useTranslation();
  const columns = useMemo<ColumnProps<IntegrationRow>[]>(
    () => [
      {
        title: t('business.module_governance.column.integration'),
        dataIndex: 'integrationId',
        width: 240,
        render: (value: string) => (
          <Typography.Text className="module-governance-name">{value}</Typography.Text>
        ),
      },
      {
        title: t('business.module_governance.column.sourceTarget'),
        key: 'sourceTarget',
        width: 280,
        render: (_: unknown, row) => (
          <Typography.Text type="secondary" className="module-governance-desc">
            {row.sourceModule} → {row.targetModule}
          </Typography.Text>
        ),
      },
      {
        title: t('business.module_governance.column.capability'),
        dataIndex: 'capability',
        width: 260,
      },
      {
        title: t('business.module_governance.column.status'),
        dataIndex: 'enabled',
        width: 160,
        render: (_: unknown, row) => (
          <Status
            status={integrationStatusTone(row)}
            label={t(integrationStatusLabelKey(row))}
            size="small"
          />
        ),
      },
      {
        title: t('business.module_governance.column.required'),
        dataIndex: 'required',
        width: 120,
        render: (value: boolean) =>
          value
            ? t('business.module_governance.required.yes')
            : t('business.module_governance.required.no'),
      },
      {
        title: t('common.action'),
        key: 'action',
        fixed: 'right',
        width: 160,
        render: (_: unknown, row) =>
          canUpdate && integrationCanToggle(row) ? (
            <Button
              type="text"
              size="small"
              loading={pendingId === row.integrationId}
              disabled={pendingId !== null && pendingId !== row.integrationId}
              onClick={() => void onToggle(row)}
            >
              {row.enabled
                ? t('business.module_governance.action.disable')
                : t('business.module_governance.action.enable')}
            </Button>
          ) : (
            <Typography.Text type="secondary">
              {row.required
                ? t('business.module_governance.integration.requiredLocked')
                : '-'}
            </Typography.Text>
          ),
      },
    ],
    [canUpdate, onToggle, pendingId, t],
  );

  return (
    <TablePanel
      loading={loading}
      error={error}
      data={rows}
      columns={columns}
      rowKey="integrationId"
      onRetry={onRetry}
      emptyKey="business.module_governance.empty"
    />
  );
}

function DiagnosticsTable({
  rows,
  loading,
  error,
  onRetry,
}: Readonly<{
  rows: ModuleStateRow[];
  loading: boolean;
  error: unknown;
  onRetry: () => void | Promise<void>;
}>) {
  const { t } = useTranslation();
  const columns = useMemo<ColumnProps<ModuleStateRow>[]>(
    () => [
      {
        title: t('business.module_governance.column.module'),
        dataIndex: 'moduleId',
        width: 220,
      },
      {
        title: t('business.module_governance.column.runtime'),
        dataIndex: 'runtimeState',
        width: 160,
        render: (value: ModuleStateRow['runtimeState']) => (
          <Status
            status={moduleStatusTone(value)}
            label={t(moduleRuntimeLabelKey(value))}
            size="small"
          />
        ),
      },
      {
        title: t('business.module_governance.column.configVersion'),
        dataIndex: 'configVersion',
        width: 120,
      },
      {
        title: t('business.module_governance.column.lastStartedAt'),
        dataIndex: 'lastStartedAt',
        width: 180,
        render: (value?: string) => (value ? formatDateTime(value) : '-'),
      },
      {
        title: t('business.module_governance.column.lastError'),
        dataIndex: 'lastErrorMessage',
        width: 320,
        render: (value?: string) => value || '-',
      },
    ],
    [t],
  );

  return (
    <TablePanel
      loading={loading}
      error={error}
      data={rows}
      columns={columns}
      rowKey="moduleId"
      onRetry={onRetry}
      emptyKey="business.module_governance.empty"
    />
  );
}

function PlanTable({
  rows,
  loading,
  error,
  onRetry,
}: Readonly<{
  rows: ModulePlanEntry[];
  loading: boolean;
  error: unknown;
  onRetry: () => void | Promise<void>;
}>) {
  const { t } = useTranslation();
  const noneLabel = t('business.module_governance.value.none');
  const columns = useMemo<ColumnProps<ModulePlanEntry>[]>(
    () => [
      {
        title: t('business.module_governance.column.module'),
        dataIndex: 'moduleId',
        width: 200,
      },
      {
        title: t('business.module_governance.column.entryState'),
        dataIndex: 'entryMounted',
        width: 140,
        render: (_value: unknown, row: ModulePlanEntry) => (
          <Status
            status={row.entryMounted ? 'success' : 'neutral'}
            label={row.entryMounted ? t('business.module_governance.plan.mounted') : t('business.module_governance.plan.unmounted')}
            size="small"
          />
        ),
      },
      {
        title: t('business.module_governance.column.dependents'),
        dataIndex: 'dependents',
        width: 260,
        render: (values: string[]) => (values?.length ? values.join(', ') : noneLabel),
      },
      {
        title: t('business.module_governance.column.inFlight'),
        dataIndex: 'inFlightTaskCount',
        width: 220,
        render: (_value: unknown, row: ModulePlanEntry) =>
          row.runningTasks.length
            ? t('business.module_governance.plan.runningSummary', { count: row.inFlightTaskCount, names: row.runningTasks.join(', ') })
            : String(row.inFlightTaskCount),
      },
      {
        title: t('business.module_governance.column.blockReasons'),
        dataIndex: 'blockReasons',
        width: 280,
        render: (values: string[]) => (values?.length ? values.join('; ') : noneLabel),
      },
      {
        title: t('business.module_governance.column.safeStopReady'),
        dataIndex: 'safeStopReady',
        width: 160,
        render: (_value: unknown, row: ModulePlanEntry) => (
          <Status
            status={row.safeStopReady ? 'success' : 'warning'}
            label={row.safeStopReady ? t('business.module_governance.plan.safeReady') : t('business.module_governance.plan.busy')}
            size="small"
          />
        ),
      },
    ],
    [t, noneLabel],
  );

  return (
    <TablePanel
      loading={loading}
      error={error}
      data={rows}
      columns={columns}
      rowKey="moduleId"
      onRetry={onRetry}
      emptyKey="business.module_governance.empty"
    />
  );
}

export default function ModuleGovernancePage() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const [modules, setModules] = useState<ModuleStateRow[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationRow[]>([]);
  const [planEntries, setPlanEntries] = useState<ModulePlanEntry[]>([]);
  const [planError, setPlanError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [modulePendingId, setModulePendingId] = useState<string | null>(null);
  const [integrationPendingId, setIntegrationPendingId] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const requestSeqRef = useRef(0);

  const canView = hasPerm('business:module-governance:view');
  const canUpdateModules = hasPerm('business:module-governance:module:update');
  const canUpdateIntegrations = hasPerm('business:module-governance:integration:update');
  const canDiagnose = hasPerm('business:module-governance:diagnose:view');

  const translateKey = useCallback(
    (key: string) => (key ? t(key, { defaultValue: t('request.failed') }) : ''),
    [t],
  );

  const loadData = useCallback(async () => {
    const requestId = ++requestSeqRef.current;
    if (!canView) {
      setModules([]);
      setIntegrations([]);
      setPlanEntries([]);
      setPlanError(null);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [moduleRows, integrationRows, planResult] = await Promise.all([
        getModules(),
        getIntegrations(),
        canDiagnose
          ? getModulePlanEntries()
              .then((rows) => ({ rows, error: null as unknown }))
              .catch((err: unknown) => ({ rows: [] as ModulePlanEntry[], error: err }))
          : Promise.resolve({ rows: [] as ModulePlanEntry[], error: null as unknown }),
      ]);
      if (requestId !== requestSeqRef.current) {
        return;
      }
      setModules(moduleRows);
      setIntegrations(integrationRows);
      setPlanEntries(planResult.rows);
      setPlanError(planResult.error);
    } catch (loadError) {
      if (requestId !== requestSeqRef.current) {
        return;
      }
      setModules([]);
      setIntegrations([]);
      setError(loadError);
      Message.error(t('common.loadFailed'));
    } finally {
      if (requestId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [canDiagnose, canView, t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData, reloadToken]);

  const toggleModule = useCallback(
    async (row: ModuleStateRow) => {
      if (modulePendingId !== null) {
        return;
      }
      setModulePendingId(row.moduleId);
      try {
        const next = row.desiredState === 'enabled' ? 'disabled' : 'enabled';
        await setModuleDesiredState(row.moduleId, next);
        Message.success(t('business.module_governance.saveSuccess'));
        setReloadToken((value) => value + 1);
      } catch (toggleError) {
        Message.error(translateKey(requestErrorKey(toggleError)));
      } finally {
        setModulePendingId(null);
      }
    },
    [modulePendingId, t, translateKey],
  );

  const toggleIntegration = useCallback(
    async (row: IntegrationRow) => {
      if (integrationPendingId !== null) {
        return;
      }
      setIntegrationPendingId(row.integrationId);
      try {
        await setIntegrationEnabled(row.integrationId, !row.enabled);
        Message.success(t('business.module_governance.saveSuccess'));
        setReloadToken((value) => value + 1);
      } catch (toggleError) {
        Message.error(translateKey(requestErrorKey(toggleError)));
      } finally {
        setIntegrationPendingId(null);
      }
    },
    [integrationPendingId, t, translateKey],
  );

  if (!canView) {
    return (
      <PageContainer>
        <Alert type="warning" content={t('business.module_governance.forbidden')} />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <Card className="page-panel">
          <Space direction="vertical" size={4}>
            <Typography.Title heading={5}>{t('business.module_governance.title')}</Typography.Title>
            <Typography.Text type="secondary">
              {t('business.module_governance.description')}
            </Typography.Text>
          </Space>
        </Card>
        <Alert type="info" content={t('business.module_governance.restartNotice')} />
        <Tabs defaultActiveTab="modules">
          <Tabs.TabPane key="modules" title={t('business.module_governance.tab.modules')}>
            <ModuleTable
              rows={modules}
              loading={loading}
              error={error}
              canUpdate={canUpdateModules}
              pendingId={modulePendingId}
              onToggle={toggleModule}
              onRetry={loadData}
            />
          </Tabs.TabPane>
          <Tabs.TabPane
            key="integrations"
            title={t('business.module_governance.tab.integrations')}
          >
            <IntegrationTable
              rows={integrations}
              loading={loading}
              error={error}
              canUpdate={canUpdateIntegrations}
              pendingId={integrationPendingId}
              onToggle={toggleIntegration}
              onRetry={loadData}
            />
          </Tabs.TabPane>
          {canDiagnose ? (
            <Tabs.TabPane
              key="diagnostics"
              title={t('business.module_governance.tab.diagnostics')}
            >
              <DiagnosticsTable
                rows={modules}
                loading={loading}
                error={error}
                onRetry={loadData}
              />
            </Tabs.TabPane>
          ) : null}
          {canDiagnose ? (
            <Tabs.TabPane
              key="plan"
              title={t('business.module_governance.tab.plan')}
            >
              <PlanTable
                rows={planEntries}
                loading={loading}
                error={planError}
                onRetry={loadData}
              />
            </Tabs.TabPane>
          ) : null}
          <Tabs.TabPane
            key="platform"
            title={t('business.module_governance.tab.platform')}
          >
            <Card className="page-panel">
              <Space direction="vertical" size={8}>
                <Typography.Text>
                  {t('business.module_governance.platform.description')}
                </Typography.Text>
                <Typography.Text type="secondary">
                  {t('business.module_governance.platform.credentials')}
                </Typography.Text>
              </Space>
            </Card>
          </Tabs.TabPane>
        </Tabs>
      </Space>
    </PageContainer>
  );
}
