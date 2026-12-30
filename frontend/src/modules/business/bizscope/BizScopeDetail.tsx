import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  Card,
  Descriptions,
  Input,
  Message,
  Popconfirm,
  Space,
  Tag,
  Typography,
  type TableProps,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconLeft, IconLink } from '@arco-design/web-react/icon';
import {
  AppDrawer,
  AppTable,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  buildStandardPagination,
} from '../../../components';
import BusinessPageHeader from '../shared/BusinessPageHeader';
import BusinessDetailError from '../shared/BusinessDetailError';
import { isMissingDetail } from '../shared/detailRequestError';
import MetricCardGrid from '../shared/MetricCardGrid';
import { FormSection, usePermission } from '@duanxldragon/pantheon-base-ui';
import { formatDateTime } from '../../../core/format/dateTime';
import {
  bindBizScopeHosts,
  getBizScopeAvailableHosts,
  getBizScopeDetail,
  getBizScopeHosts,
  getEnvironmentList,
  unbindBizScopeHost,
  type BizScopeDetail as BizScopeDetailType,
  type BizScopeHostRow,
  type EnvironmentRow,
} from './api';
import { getCatalogScopeSummary, type CatalogScopeSummary } from '../applications/api';
import '../../../assets/list-page.css';
import '../shared/ops-shared.css';

// Page size for the server-paginated environment summary card.
const ENVIRONMENT_PAGE_SIZE = 10;

function bizScopeHostStatusColor(status: string) {
  switch (status) {
    case 'online':
      return 'green';
    case 'assigned':
      return 'arcoblue';
    case 'offline':
      return 'orangered';
    default:
      return 'gray';
  }
}

interface HostTableSectionProps {
  readonly loading: boolean;
  readonly error: unknown;
  readonly emptyText: string;
  readonly failedText: string;
  readonly onRetry: () => void;
  readonly columns: ColumnProps<BizScopeHostRow>[];
  readonly data: BizScopeHostRow[];
  readonly rowSelection?: TableProps<BizScopeHostRow>['rowSelection'];
  readonly pagination?: TableProps<BizScopeHostRow>['pagination'];
}

function HostTableSection({
  loading,
  error,
  emptyText,
  failedText,
  onRetry,
  columns,
  data,
  rowSelection,
  pagination = false,
}: Readonly<HostTableSectionProps>) {
  if (loading) {
    return <PageLoading />;
  }
  if (error) {
    return <PageError description={failedText} onRetry={onRetry} />;
  }
  if (data.length === 0) {
    return <PageEmpty description={emptyText} />;
  }
  return (
    <AppTable
      rowKey="id"
      className="system-list__table"
      columns={columns}
      data={data}
      pagination={pagination}
      scroll={{ x: 'max-content' }}
      rowSelection={rowSelection}
    />
  );
}

function buildBaseBizScopeHostColumns(t: TFunction): ColumnProps<BizScopeHostRow>[] {
  return [
    {
      title: t('business.cmdb.host.hostname'),
      dataIndex: 'hostname',
      width: 180,
      render: (_: unknown, row) => <Link to={`/business/cmdb/host/${row.id}`}>{row.hostname}</Link>,
    },
    {
      title: t('business.cmdb.host.ip'),
      dataIndex: 'ip',
      width: 160,
    },
    {
      title: t('business.cmdb.host.os'),
      dataIndex: 'os',
      width: 120,
      render: (_: unknown, row) => t(`business.cmdb.host.os.${row.os}`),
    },
    {
      title: t('business.cmdb.host.status'),
      dataIndex: 'status',
      width: 120,
      render: (_: unknown, row) => (
        <Tag color={bizScopeHostStatusColor(row.status)}>
          {t(`business.cmdb.host.status.${row.status}`)}
        </Tag>
      ),
    },
  ];
}

function buildBoundBizScopeHostColumns(options: {
  t: TFunction;
  canUpdate: boolean;
  unbindingHostId: number | null;
  onUnbindHost: (hostId: number) => void;
}): ColumnProps<BizScopeHostRow>[] {
  const { t, canUpdate, unbindingHostId, onUnbindHost } = options;
  const columns = buildBaseBizScopeHostColumns(t);
  if (canUpdate) {
    columns.push({
      title: t('common.action'),
      dataIndex: 'action',
      width: 120,
      fixed: 'right',
      render: (_: unknown, row) => (
        <Popconfirm
          title={t('business.bizscope.unbindConfirm', { hostname: row.hostname })}
          onOk={() => onUnbindHost(row.id)}
        >
          <Button type="text" size="small" status="danger" loading={unbindingHostId === row.id}>
            {t('business.bizscope.unbindAction')}
          </Button>
        </Popconfirm>
      ),
    });
  }
  return columns;
}

interface CatalogTileItem {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly to: string;
}

interface BizScopeCatalogSummaryCardProps {
  readonly tiles: CatalogTileItem[];
  readonly loading: boolean;
  readonly error: unknown;
  readonly onRetry: () => void;
  readonly onNavigate: (to: string) => void;
}

function BizScopeCatalogSummaryCard({
  tiles,
  loading,
  error,
  onRetry,
  onNavigate,
}: Readonly<BizScopeCatalogSummaryCardProps>) {
  const { t } = useTranslation();
  let content: ReactNode;
  if (loading) {
    content = <PageLoading />;
  } else if (error) {
    content = <PageError description={t('business.bizscope.catalogSummaryFailed')} onRetry={onRetry} />;
  } else {
    content = (
      <Space size={16} wrap>
        {tiles.map((tile) => (
          <Button
            key={tile.key}
            className="page-panel ops-catalog-tile-btn"
            onClick={() => onNavigate(tile.to)}
          >
            <Space direction="vertical" size={2}>
              <span className="ops-text-secondary-caption">{tile.label}</span>
              <span className="ops-catalog-tile-value">{tile.value}</span>
            </Space>
          </Button>
        ))}
      </Space>
    );
  }
  return (
    <Card className="page-panel">
      <FormSection title={t('business.bizscope.catalogSummaryTitle')}>{content}</FormSection>
    </Card>
  );
}

interface BizScopeEnvironmentsCardProps {
  readonly environments: EnvironmentRow[];
  readonly columns: ColumnProps<EnvironmentRow>[];
  readonly loading: boolean;
  readonly error: unknown;
  readonly page: number;
  readonly total: number;
  readonly onRetry: () => void;
  readonly onPageChange: (page: number, pageSize: number) => void;
  readonly onViewAll: () => void;
}

function BizScopeEnvironmentsCard({
  environments,
  columns,
  loading,
  error,
  page,
  total,
  onRetry,
  onPageChange,
  onViewAll,
}: Readonly<BizScopeEnvironmentsCardProps>) {
  const { t } = useTranslation();
  let content: ReactNode;
  if (loading) {
    content = <PageLoading />;
  } else if (error) {
    content = <PageError description={t('business.bizscope.environmentsFailed')} onRetry={onRetry} />;
  } else if (environments.length === 0) {
    content = <PageEmpty description={t('business.bizscope.environmentsEmpty')} />;
  } else {
    content = (
      <AppTable
        rowKey="id"
        className="system-list__table"
        columns={columns}
        data={environments}
        scroll={{ x: 'max-content' }}
        pagination={buildStandardPagination(t, {
          current: page,
          pageSize: ENVIRONMENT_PAGE_SIZE,
          total,
          onChange: onPageChange,
        })}
      />
    );
  }
  return (
    <Card
      className="page-panel system-list__table-card"
      title={t('business.bizscope.environmentsTitle')}
      extra={
        <Button size="small" onClick={onViewAll}>
          {t('business.bizscope.viewAllEnvironments')}
        </Button>
      }
    >
      {content}
    </Card>
  );
}

interface BizScopeBindHostsDrawerProps {
  readonly visible: boolean;
  readonly scopeName: string;
  readonly keyword: string;
  readonly onKeywordChange: (value: string) => void;
  readonly loading: boolean;
  readonly error: unknown;
  readonly onRetry: () => void;
  readonly columns: ColumnProps<BizScopeHostRow>[];
  readonly pagedHosts: BizScopeHostRow[];
  readonly totalFiltered: number;
  readonly page: number;
  readonly pageSize: number;
  readonly onPageChange: (page: number, pageSize: number) => void;
  readonly selectedIds: Array<string | number>;
  readonly onSelectIds: (keys: Array<string | number>) => void;
  readonly binding: boolean;
  readonly onBind: () => void;
  readonly onClose: () => void;
}

function BizScopeBindHostsDrawer({
  visible,
  scopeName,
  keyword,
  onKeywordChange,
  loading,
  error,
  onRetry,
  columns,
  pagedHosts,
  totalFiltered,
  page,
  pageSize,
  onPageChange,
  selectedIds,
  onSelectIds,
  binding,
  onBind,
  onClose,
}: Readonly<BizScopeBindHostsDrawerProps>) {
  const { t } = useTranslation();
  return (
    <AppDrawer
      visible={visible}
      onCancel={onClose}
      title={t('business.bizscope.bindDrawerTitle', { name: scopeName })}
      size="lg"
      footer={
        <Space>
          <Button onClick={onClose}>{t('common.close')}</Button>
          <Button
            type="primary"
            onClick={onBind}
            disabled={selectedIds.length === 0}
            loading={binding}
          >
            {t('business.bizscope.bindSubmit', { count: selectedIds.length })}
          </Button>
        </Space>
      }
    >
      <Space direction="vertical" size={16} className="ops-full-width">
        <Typography.Text type="secondary">{t('business.bizscope.availableHostsLead')}</Typography.Text>
        <Input
          allowClear
          value={keyword}
          placeholder={t('business.bizscope.availableHostsSearchPlaceholder')}
          onChange={onKeywordChange}
        />
        <HostTableSection
          loading={loading}
          error={error}
          emptyText={t('business.bizscope.availableHostsEmpty')}
          failedText={t('business.bizscope.availableHostsLoadFailed')}
          onRetry={onRetry}
          columns={columns}
          data={pagedHosts}
          pagination={buildStandardPagination(t, {
            current: page,
            pageSize,
            total: totalFiltered,
            onChange: onPageChange,
            pageSizeChangeResetCurrent: true,
          })}
          rowSelection={{
            type: 'checkbox',
            selectedRowKeys: selectedIds,
            checkCrossPage: true,
            preserveSelectedRowKeys: true,
            onChange: onSelectIds,
          }}
        />
      </Space>
    </AppDrawer>
  );
}

function useBizScopeSecondaryData(options: {
  scopeId: number;
  canViewCatalog: boolean;
  canViewEnvironments: boolean;
}) {
  const { scopeId, canViewCatalog, canViewEnvironments } = options;
  const [hosts, setHosts] = useState<BizScopeHostRow[]>([]);
  const [hostsLoading, setHostsLoading] = useState(true);
  const [hostsError, setHostsError] = useState<unknown>(null);
  const [summary, setSummary] = useState<CatalogScopeSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<unknown>(null);
  const [environments, setEnvironments] = useState<EnvironmentRow[]>([]);
  const [environmentsPage, setEnvironmentsPage] = useState(1);
  const [environmentsPageSize, setEnvironmentsPageSize] = useState(ENVIRONMENT_PAGE_SIZE);
  const [environmentsTotal, setEnvironmentsTotal] = useState(0);
  const [environmentsLoading, setEnvironmentsLoading] = useState(false);
  const [environmentsError, setEnvironmentsError] = useState<unknown>(null);

  const loadHosts = useCallback(async () => {
    if (!scopeId) return;
    setHostsLoading(true);
    setHostsError(null);
    try {
      const result = await getBizScopeHosts(scopeId, true);
      setHosts(result.items);
    } catch (requestError) {
      setHostsError(requestError);
      setHosts([]);
    } finally {
      setHostsLoading(false);
    }
  }, [scopeId]);

  const loadSummary = useCallback(async () => {
    if (!scopeId || !canViewCatalog) return;
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      setSummary(await getCatalogScopeSummary(scopeId));
    } catch (requestError) {
      setSummaryError(requestError);
      setSummary(null);
    } finally {
      setSummaryLoading(false);
    }
  }, [canViewCatalog, scopeId]);

  const loadEnvironments = useCallback(async (page: number, pageSize: number) => {
    if (!scopeId || !canViewEnvironments) return;
    setEnvironmentsLoading(true);
    setEnvironmentsError(null);
    try {
      const result = await getEnvironmentList(scopeId, { page, pageSize }, true);
      setEnvironments(result.items);
      setEnvironmentsTotal(result.total);
      setEnvironmentsPage(page);
      setEnvironmentsPageSize(pageSize);
    } catch (requestError) {
      setEnvironmentsError(requestError);
      setEnvironments([]);
      setEnvironmentsTotal(0);
    } finally {
      setEnvironmentsLoading(false);
    }
  }, [canViewEnvironments, scopeId]);

  const retryEnvironments = useCallback(() => {
    void loadEnvironments(environmentsPage, environmentsPageSize);
  }, [environmentsPage, environmentsPageSize, loadEnvironments]);

  return {
    hosts,
    hostsLoading,
    hostsError,
    loadHosts,
    summary,
    summaryLoading,
    summaryError,
    loadSummary,
    environments,
    environmentsPage,
    environmentsTotal,
    environmentsLoading,
    environmentsError,
    loadEnvironments,
    retryEnvironments,
  };
}

function useBizScopeBindController(options: {
  scopeId: number;
  t: (key: string) => string;
  onChanged: () => Promise<void>;
}) {
  const { scopeId, t, onChanged } = options;
  const [availableHosts, setAvailableHosts] = useState<BizScopeHostRow[]>([]);
  const [availableHostsLoading, setAvailableHostsLoading] = useState(false);
  const [availableHostsError, setAvailableHostsError] = useState<unknown>(null);
  const [bindDrawerVisible, setBindDrawerVisible] = useState(false);
  const [availableHostKeyword, setAvailableHostKeyword] = useState('');
  const [availableHostsPage, setAvailableHostsPage] = useState(1);
  const [availableHostsPageSize, setAvailableHostsPageSize] = useState(10);
  const [selectedAvailableHostIds, setSelectedAvailableHostIds] = useState<Array<string | number>>([]);
  const [binding, setBinding] = useState(false);
  const [unbindingHostId, setUnbindingHostId] = useState<number | null>(null);

  const loadAvailableHosts = useCallback(async () => {
    if (!scopeId) return;
    setAvailableHostsLoading(true);
    setAvailableHostsError(null);
    try {
      const result = await getBizScopeAvailableHosts(scopeId);
      setAvailableHosts(result.items);
    } catch (requestError) {
      setAvailableHostsError(requestError);
      setAvailableHosts([]);
    } finally {
      setAvailableHostsLoading(false);
    }
  }, [scopeId]);

  const openBindDrawer = useCallback(async () => {
    setBindDrawerVisible(true);
    setAvailableHostKeyword('');
    setAvailableHostsPage(1);
    setSelectedAvailableHostIds([]);
    await loadAvailableHosts();
  }, [loadAvailableHosts]);

  const closeBindDrawer = useCallback(() => {
    setBindDrawerVisible(false);
    setSelectedAvailableHostIds([]);
  }, []);

  const filteredAvailableHosts = useMemo(() => {
    const query = availableHostKeyword.trim().toLowerCase();
    if (!query) return availableHosts;
    return availableHosts.filter((item) =>
      `${item.hostname} ${item.ip}`.toLowerCase().includes(query),
    );
  }, [availableHostKeyword, availableHosts]);

  const pagedAvailableHosts = useMemo(() => {
    const start = (availableHostsPage - 1) * availableHostsPageSize;
    return filteredAvailableHosts.slice(start, start + availableHostsPageSize);
  }, [availableHostsPage, availableHostsPageSize, filteredAvailableHosts]);

  const handleBindHosts = useCallback(async () => {
    if (!scopeId || selectedAvailableHostIds.length === 0) return;
    setBinding(true);
    try {
      await bindBizScopeHosts(scopeId, selectedAvailableHostIds.map(Number));
      Message.success(t('business.bizscope.bindSuccess'));
      closeBindDrawer();
      await onChanged();
    } finally {
      setBinding(false);
    }
  }, [closeBindDrawer, onChanged, scopeId, selectedAvailableHostIds, t]);

  const handleUnbindHost = useCallback(async (hostId: number) => {
    if (!scopeId) return;
    setUnbindingHostId(hostId);
    try {
      await unbindBizScopeHost(scopeId, hostId);
      Message.success(t('business.bizscope.unbindSuccess'));
      await onChanged();
    } finally {
      setUnbindingHostId(null);
    }
  }, [onChanged, scopeId, t]);

  const handleAvailableKeywordChange = useCallback((value: string) => {
    setAvailableHostKeyword(value);
    setAvailableHostsPage(1);
  }, []);

  const handleAvailablePageChange = useCallback((nextPage: number, nextPageSize: number) => {
    if (nextPageSize && nextPageSize !== availableHostsPageSize) {
      setAvailableHostsPageSize(nextPageSize);
      setAvailableHostsPage(1);
      return;
    }
    setAvailableHostsPage(nextPage || 1);
  }, [availableHostsPageSize]);

  return {
    availableHostsLoading,
    availableHostsError,
    loadAvailableHosts,
    bindDrawerVisible,
    openBindDrawer,
    closeBindDrawer,
    availableHostKeyword,
    handleAvailableKeywordChange,
    availableHostsPage,
    availableHostsPageSize,
    handleAvailablePageChange,
    filteredAvailableHosts,
    pagedAvailableHosts,
    selectedAvailableHostIds,
    setSelectedAvailableHostIds,
    binding,
    handleBindHosts,
    unbindingHostId,
    handleUnbindHost,
  };
}

interface BizScopeDetailFailureViewProps {
  readonly error: unknown;
  readonly validId: boolean;
  readonly canViewList: boolean;
  readonly onRetry: () => void;
}

function BizScopeDetailFailureView({
  error,
  validId,
  canViewList,
  onRetry,
}: Readonly<BizScopeDetailFailureViewProps>) {
  const { t } = useTranslation();
  return (
    <PageContainer>
      <BusinessDetailError
        error={error}
        missing={!validId || isMissingDetail(error, 'business.bizscope.notFound')}
        missingText={t('business.bizscope.notFound')}
        listPath={canViewList ? '/business/business-scope' : '/system/profile'}
        listLabel={t(canViewList ? 'common.back' : 'system.profile.title')}
        onRetry={onRetry}
      />
    </PageContainer>
  );
}

interface BizScopeSummaryCardProps {
  readonly detail: BizScopeDetailType;
}

function BizScopeSummaryCard({ detail }: Readonly<BizScopeSummaryCardProps>) {
  const { t } = useTranslation();
  return (
    <Card className="page-panel">
      <FormSection title={t('business.bizscope.summaryTitle')}>
        <Descriptions
          column={{ xs: 1, md: 2 }}
          data={[
            { label: t('business.bizscope.field.code'), value: detail.code },
            { label: t('business.bizscope.field.owner'), value: detail.owner || '-' },
            {
              label: t('business.bizscope.field.createdAt'),
              value: formatDateTime(detail.createdAt),
            },
            { label: t('business.bizscope.field.remark'), value: detail.remark || '-' },
          ]}
        />
      </FormSection>
    </Card>
  );
}

export default function BizScopeDetail() {
  const { id } = useParams<{ id: string }>();
  return <BizScopeDetailView key={id} scopeId={Number(id)} />;
}

function BizScopeDetailView({ scopeId }: Readonly<{ scopeId: number }>) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const [detail, setDetail] = useState<BizScopeDetailType | null>(null);
  const validId = Number.isSafeInteger(scopeId) && scopeId > 0;
  const [loading, setLoading] = useState(validId);
  const [error, setError] = useState<unknown>(null);

  const canUpdate = hasPerm('business:bizscope:update');
  const canViewList = hasPerm('business:bizscope:list');
  const canViewCatalog = hasPerm('business:service:list') || hasPerm('business:service:view');
  const canViewEnvironments =
    hasPerm('business:bizscope:environment') || hasPerm('business:bizscope:environment:view');
  const canViewAssets = hasPerm('business:cmdb:host:view');
  const canViewDeployments = hasPerm('business:deploy:task:view');

  const secondary = useBizScopeSecondaryData({
    scopeId,
    canViewCatalog,
    canViewEnvironments,
  });

  const loadDetail = useCallback(async (signal?: AbortSignal) => {
    if (!validId || signal?.aborted) {
      return false;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await getBizScopeDetail(scopeId, signal);
      if (signal?.aborted) return false;
      setDetail(result);
      return true;
    } catch (requestError) {
      if (!signal?.aborted) {
        setError(requestError);
        setDetail(null);
      }
      return false;
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [scopeId, validId]);

  const reloadDetailAndHosts = useCallback(async () => {
    await Promise.all([loadDetail(), secondary.loadHosts()]);
  }, [loadDetail, secondary]);

  const bindCtrl = useBizScopeBindController({
    scopeId,
    t,
    onChanged: reloadDetailAndHosts,
  });

  const { loadHosts, loadSummary, loadEnvironments } = secondary;
  const loadPage = useCallback(async (signal?: AbortSignal) => {
    if (await loadDetail(signal) && !signal?.aborted) {
      void loadHosts();
      void loadSummary();
      void loadEnvironments(1, ENVIRONMENT_PAGE_SIZE);
    }
  }, [loadDetail, loadHosts, loadSummary, loadEnvironments]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => void loadPage(controller.signal));
    return () => controller.abort();
  }, [loadPage]);

  const catalogTiles = useMemo(
    () =>
      secondary.summary
        ? [
            {
              key: 'applications',
              label: t('business.bizscope.catalogApplications'),
              value: secondary.summary.applications,
              to: `/business/service-catalog/applications?businessScopeId=${scopeId}`,
            },
            {
              key: 'services',
              label: t('business.bizscope.catalogServices'),
              value: secondary.summary.services,
              to: `/business/service-catalog/services?businessScopeId=${scopeId}`,
            },
            {
              key: 'instances',
              label: t('business.bizscope.catalogInstances'),
              value: secondary.summary.instances,
              to: `/business/service-catalog/instances?businessScopeId=${scopeId}`,
            },
          ]
        : [],
    [scopeId, secondary.summary, t],
  );

  const relationTiles = useMemo(
    () =>
      [
        {
          key: 'assets',
          label: t('business.bizscope.relation.assets'),
          to: `/business/cmdb/host?businessScopeId=${scopeId}`,
          visible: canViewAssets,
        },
        {
          key: 'deployments',
          label: t('business.bizscope.relation.deployments'),
          to: `/business/deploy/task?businessScopeId=${scopeId}`,
          visible: canViewDeployments,
        },
      ].filter((item) => item.visible),
    [canViewAssets, canViewDeployments, scopeId, t],
  );

  const environmentColumns = useMemo<ColumnProps<EnvironmentRow>[]>(
    () => [
      {
        title: t('business.bizscope.environment.field.code'),
        dataIndex: 'code',
        width: 160,
        render: (_: unknown, row) => <Tag color="arcoblue">{row.code}</Tag>,
      },
      {
        title: t('business.bizscope.environment.field.name'),
        dataIndex: 'name',
        minWidth: 200,
      },
      {
        title: t('business.bizscope.environment.field.envType'),
        dataIndex: 'envType',
        width: 140,
        render: (_: unknown, row) => (
          <Tag color="purple">{t(`business.bizscope.environment.${row.envType}`)}</Tag>
        ),
      },
      {
        title: t('business.bizscope.environment.field.remark'),
        dataIndex: 'remark',
        render: (_: unknown, row) => row.remark || '-',
      },
    ],
    [t],
  );

  const hostHeroStats = useMemo(
    () =>
      detail
        ? [
            {
              key: 'hostCount',
              label: t('business.bizscope.hero.boundHosts'),
              value: detail.hostCount,
              hint: t('business.bizscope.hero.boundHostsHint'),
            },
            {
              key: 'status',
              label: t('business.bizscope.field.status'),
              value: t(`business.bizscope.status.${detail.status}`),
              hint: t('business.bizscope.hero.statusHint'),
            },
            {
              key: 'environment',
              label: t('business.bizscope.field.environment'),
              value: t(`business.bizscope.environment.${detail.environment}`),
              hint: t('business.bizscope.hero.environmentHint'),
            },
            {
              key: 'updatedAt',
              label: t('common.updatedAt'),
              value: formatDateTime(detail.updatedAt),
              hint: t('business.bizscope.hero.updatedAtHint'),
            },
          ]
        : [],
    [detail, t],
  );

  const hostColumns = useMemo<ColumnProps<BizScopeHostRow>[]>(
    () =>
      buildBoundBizScopeHostColumns({
        t,
        canUpdate,
        unbindingHostId: bindCtrl.unbindingHostId,
        onUnbindHost: (hostId) => void bindCtrl.handleUnbindHost(hostId),
      }),
    [bindCtrl, canUpdate, t],
  );

  const availableHostColumns = useMemo<ColumnProps<BizScopeHostRow>[]>(
    () => buildBaseBizScopeHostColumns(t),
    [t],
  );

  if (loading) {
    return (
      <PageContainer>
        <PageLoading />
      </PageContainer>
    );
  }

  if (error || !detail) {
    return (
      <BizScopeDetailFailureView
        error={error}
        validId={validId}
        canViewList={canViewList}
        onRetry={() => void loadPage()}
      />
    );
  }

  return (
    <PageContainer>
      <BusinessPageHeader
        title={detail.name}
        subtitle={t('operations.bizscope.detail')}
        extra={
          <Space>
            {canUpdate ? (
              <Button icon={<IconLink />} type="primary" onClick={() => void bindCtrl.openBindDrawer()}>
                {t('business.bizscope.bindHosts')}
              </Button>
            ) : null}
            <Button icon={<IconLeft />} onClick={() => navigate('/business/business-scope')}>
              {t('common.back')}
            </Button>
          </Space>
        }
      />
      <Space direction="vertical" size={16} className="system-page-template">
        <MetricCardGrid columns={4} items={hostHeroStats} />
        {canViewCatalog ? (
          <BizScopeCatalogSummaryCard
            tiles={catalogTiles}
            loading={secondary.summaryLoading}
            error={secondary.summaryError}
            onRetry={() => void secondary.loadSummary()}
            onNavigate={navigate}
          />
        ) : null}
        {relationTiles.length > 0 ? (
          <Card className="page-panel">
            <FormSection title={t('business.bizscope.relationsTitle')}>
              <Space size={12} wrap>
                {relationTiles.map((item) => (
                  <Button key={item.key} onClick={() => navigate(item.to)}>
                    {item.label}
                  </Button>
                ))}
              </Space>
            </FormSection>
          </Card>
        ) : null}
        {canViewEnvironments ? (
          <BizScopeEnvironmentsCard
            environments={secondary.environments}
            columns={environmentColumns}
            loading={secondary.environmentsLoading}
            error={secondary.environmentsError}
            page={secondary.environmentsPage}
            total={secondary.environmentsTotal}
            onRetry={secondary.retryEnvironments}
            onPageChange={(page, pageSize) => void secondary.loadEnvironments(page, pageSize)}
            onViewAll={() => navigate(`/business/business-scope/environments?businessScopeId=${scopeId}`)}
          />
        ) : null}
        <BizScopeSummaryCard detail={detail} />
        <Card
          className="page-panel system-list__table-card"
          title={t('business.bizscope.boundHostsTitle')}
          extra={
            canUpdate ? (
              <Button size="small" onClick={() => void bindCtrl.openBindDrawer()}>
                {t('business.bizscope.bindHosts')}
              </Button>
            ) : (
              <Button size="small" onClick={() => void secondary.loadHosts()}>
                {t('common.refresh')}
              </Button>
            )
          }
        >
          <Space direction="vertical" size={12} className="ops-full-width">
            <HostTableSection
              loading={secondary.hostsLoading}
              error={secondary.hostsError}
              emptyText={t('business.bizscope.boundHostsEmpty')}
              failedText={t('business.bizscope.hostsLoadFailed')}
              onRetry={secondary.loadHosts}
              columns={hostColumns}
              data={secondary.hosts}
            />
          </Space>
        </Card>
      </Space>
      <BizScopeBindHostsDrawer
        visible={bindCtrl.bindDrawerVisible}
        scopeName={detail.name}
        keyword={bindCtrl.availableHostKeyword}
        onKeywordChange={bindCtrl.handleAvailableKeywordChange}
        loading={bindCtrl.availableHostsLoading}
        error={bindCtrl.availableHostsError}
        onRetry={bindCtrl.loadAvailableHosts}
        columns={availableHostColumns}
        pagedHosts={bindCtrl.pagedAvailableHosts}
        totalFiltered={bindCtrl.filteredAvailableHosts.length}
        page={bindCtrl.availableHostsPage}
        pageSize={bindCtrl.availableHostsPageSize}
        onPageChange={bindCtrl.handleAvailablePageChange}
        selectedIds={bindCtrl.selectedAvailableHostIds}
        onSelectIds={bindCtrl.setSelectedAvailableHostIds}
        binding={bindCtrl.binding}
        onBind={() => void bindCtrl.handleBindHosts()}
        onClose={bindCtrl.closeBindDrawer}
      />
    </PageContainer>
  );
}
