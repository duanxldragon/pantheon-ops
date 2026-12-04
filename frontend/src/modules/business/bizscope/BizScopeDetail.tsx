import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { getCatalogScopeSummary, type CatalogScopeSummary } from '../service/api';
import '../../../assets/list-page.css';
import '../cmdb/cmdb.css';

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
}: HostTableSectionProps) {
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

export default function BizScopeDetail() {
  const { id } = useParams<{ id: string }>();
  return <BizScopeDetailView key={id} scopeId={Number(id)} />;
}

function BizScopeDetailView({ scopeId }: { scopeId: number }) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const [detail, setDetail] = useState<BizScopeDetailType | null>(null);
  const validId = Number.isSafeInteger(scopeId) && scopeId > 0;
  const [loading, setLoading] = useState(validId);
  const [error, setError] = useState<unknown>(null);
  const [hosts, setHosts] = useState<BizScopeHostRow[]>([]);
  const [hostsLoading, setHostsLoading] = useState(true);
  const [hostsError, setHostsError] = useState<unknown>(null);
  const [availableHosts, setAvailableHosts] = useState<BizScopeHostRow[]>([]);
  const [availableHostsLoading, setAvailableHostsLoading] = useState(false);
  const [availableHostsError, setAvailableHostsError] = useState<unknown>(null);
  const [bindDrawerVisible, setBindDrawerVisible] = useState(false);
  const [availableHostKeyword, setAvailableHostKeyword] = useState('');
  const [availableHostsPage, setAvailableHostsPage] = useState(1);
  const [availableHostsPageSize, setAvailableHostsPageSize] = useState(10);
  const [selectedAvailableHostIds, setSelectedAvailableHostIds] = useState<Array<string | number>>(
    [],
  );
  const [binding, setBinding] = useState(false);
  const [unbindingHostId, setUnbindingHostId] = useState<number | null>(null);
  const [summary, setSummary] = useState<CatalogScopeSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<unknown>(null);
  const [environments, setEnvironments] = useState<EnvironmentRow[]>([]);
  const [environmentsPage, setEnvironmentsPage] = useState(1);
  const [environmentsPageSize, setEnvironmentsPageSize] = useState(ENVIRONMENT_PAGE_SIZE);
  const [environmentsTotal, setEnvironmentsTotal] = useState(0);
  const [environmentsLoading, setEnvironmentsLoading] = useState(false);
  const [environmentsError, setEnvironmentsError] = useState<unknown>(null);

  const canUpdate = hasPerm('business:bizscope:update');
  const canViewList = hasPerm('business:bizscope:list');
  const canViewCatalog = hasPerm('business:service:list') || hasPerm('business:service:view');
  const canViewEnvironments = hasPerm('business:bizscope:environment') || hasPerm('business:bizscope:environment:view');
  const canViewAssets = hasPerm('business:cmdb:host:view');
  const canViewDeployments = hasPerm('business:deploy:task:view');

  const loadHosts = useCallback(async () => {
    if (!scopeId) {
      return;
    }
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

  const loadAvailableHosts = useCallback(async () => {
    if (!scopeId) {
      return;
    }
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

  const loadSummary = useCallback(async () => {
    if (!scopeId || !canViewCatalog) {
      return;
    }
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
    if (!scopeId || !canViewEnvironments) {
      return;
    }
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
      summary
        ? [
            {
              key: 'applications',
              label: t('business.bizscope.catalogApplications'),
              value: summary.applications,
              to: `/business/service-catalog/applications?businessScopeId=${scopeId}`,
            },
            {
              key: 'services',
              label: t('business.bizscope.catalogServices'),
              value: summary.services,
              to: `/business/service-catalog/services?businessScopeId=${scopeId}`,
            },
            {
              key: 'instances',
              label: t('business.bizscope.catalogInstances'),
              value: summary.instances,
              to: `/business/service-catalog/instances?businessScopeId=${scopeId}`,
            },
          ]
        : [],
    [scopeId, summary, t],
  );

  const relationTiles = useMemo(
    () => [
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

  const openBindDrawer = useCallback(async () => {
    setBindDrawerVisible(true);
    setAvailableHostKeyword('');
    setAvailableHostsPage(1);
    setSelectedAvailableHostIds([]);
    await loadAvailableHosts();
  }, [loadAvailableHosts]);

  const filteredAvailableHosts = useMemo(() => {
    const query = availableHostKeyword.trim().toLowerCase();
    if (!query) {
      return availableHosts;
    }
    return availableHosts.filter((item) =>
      `${item.hostname} ${item.ip}`.toLowerCase().includes(query),
    );
  }, [availableHostKeyword, availableHosts]);

  const pagedAvailableHosts = useMemo(() => {
    const start = (availableHostsPage - 1) * availableHostsPageSize;
    return filteredAvailableHosts.slice(start, start + availableHostsPageSize);
  }, [availableHostsPage, availableHostsPageSize, filteredAvailableHosts]);

  const handleBindHosts = useCallback(async () => {
    if (!scopeId || selectedAvailableHostIds.length === 0) {
      return;
    }
    setBinding(true);
    try {
      await bindBizScopeHosts(scopeId, selectedAvailableHostIds.map(Number));
      Message.success(t('business.bizscope.bindSuccess'));
      setBindDrawerVisible(false);
      setSelectedAvailableHostIds([]);
      await Promise.all([loadDetail(), loadHosts()]);
    } finally {
      setBinding(false);
    }
  }, [loadDetail, loadHosts, scopeId, selectedAvailableHostIds, t]);

  const handleUnbindHost = useCallback(
    async (hostId: number) => {
      if (!scopeId) {
        return;
      }
      setUnbindingHostId(hostId);
      try {
        await unbindBizScopeHost(scopeId, hostId);
        Message.success(t('business.bizscope.unbindSuccess'));
        await Promise.all([loadDetail(), loadHosts()]);
      } finally {
        setUnbindingHostId(null);
      }
    },
    [loadDetail, loadHosts, scopeId, t],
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

  const hostColumns = useMemo<ColumnProps<BizScopeHostRow>[]>(() => {
    const columns: ColumnProps<BizScopeHostRow>[] = [
      {
        title: t('business.cmdb.host.hostname'),
        dataIndex: 'hostname',
        width: 180,
        render: (_: unknown, row) => (
          <Link to={`/business/cmdb/host/${row.id}`}>{row.hostname}</Link>
        ),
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
    if (canUpdate) {
      columns.push({
        title: t('common.action'),
        dataIndex: 'action',
        width: 120,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Popconfirm
            title={t('business.bizscope.unbindConfirm', { hostname: row.hostname })}
            onOk={() => {
              void handleUnbindHost(row.id);
            }}
          >
            <Button type="text" size="small" status="danger" loading={unbindingHostId === row.id}>
              {t('business.bizscope.unbindAction')}
            </Button>
          </Popconfirm>
        ),
      });
    }
    return columns;
  }, [canUpdate, handleUnbindHost, t, unbindingHostId]);

  const availableHostColumns = useMemo<ColumnProps<BizScopeHostRow>[]>(
    () => [
      {
        title: t('business.cmdb.host.hostname'),
        dataIndex: 'hostname',
        width: 180,
        render: (_: unknown, row) => (
          <Link to={`/business/cmdb/host/${row.id}`}>{row.hostname}</Link>
        ),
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

  if (error || !detail) {
    return (
      <PageContainer>
        <BusinessDetailError
          error={error}
          missing={!validId || isMissingDetail(error, 'business.bizscope.notFound')}
          missingText={t('business.bizscope.notFound')}
          listPath={canViewList ? '/business/business-scope' : '/system/profile'}
          listLabel={t(canViewList ? 'common.back' : 'system.profile.title')}
          onRetry={() => void loadPage()}
        />
      </PageContainer>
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
              <Button icon={<IconLink />} type="primary" onClick={() => void openBindDrawer()}>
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
        <Card className="page-panel system-page-hero cmdb-page__hero">
          <div className="system-page-hero__top">
            <div className="system-page-hero__copy">
              <span className="system-page-hero__eyebrow">
                {t('business.bizscope.hero.eyebrow')}
              </span>
              <Typography.Title
                heading={5}
                className="system-page-hero__title cmdb-page__hero-title"
              >
                {detail.name}
              </Typography.Title>
              <Typography.Text type="secondary" className="system-page-hero__desc">
                {t('business.bizscope.detailLead')}
              </Typography.Text>
            </div>
          </div>
          <div className="cmdb-page__hero-grid">
            {hostHeroStats.map((item) => (
              <div key={item.key} className="cmdb-page__hero-metric">
                <span className="cmdb-page__hero-label">{item.label}</span>
                <span className="cmdb-page__hero-value">{item.value}</span>
                <span className="cmdb-page__hero-hint">{item.hint}</span>
              </div>
            ))}
          </div>
        </Card>
        {canViewCatalog ? (
          <Card className="page-panel">
            <FormSection title={t('business.bizscope.catalogSummaryTitle')}>
              {summaryLoading ? (
                <PageLoading />
              ) : summaryError ? (
                <PageError
                  description={t('business.bizscope.catalogSummaryFailed')}
                  onRetry={() => void loadSummary()}
                />
              ) : (
                <Space size={16} wrap>
                  {catalogTiles.map((tile) => (
                    <Button
                      key={tile.key}
                      className="page-panel"
                      style={{ height: 'auto', padding: '12px 20px' }}
                      onClick={() => navigate(tile.to)}
                    >
                      <Space direction="vertical" size={2}>
                        <span style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                          {tile.label}
                        </span>
                        <span style={{ fontSize: 22, fontWeight: 600 }}>{tile.value}</span>
                      </Space>
                    </Button>
                  ))}
                </Space>
              )}
            </FormSection>
          </Card>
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
          <Card
            className="page-panel system-list__table-card"
            title={t('business.bizscope.environmentsTitle')}
            extra={
              <Button
                size="small"
                onClick={() =>
                  navigate(`/business/business-scope/environments?businessScopeId=${scopeId}`)
                }
              >
                {t('business.bizscope.viewAllEnvironments')}
              </Button>
            }
          >
            {environmentsLoading ? (
              <PageLoading />
            ) : environmentsError ? (
              <PageError
                description={t('business.bizscope.environmentsFailed')}
                onRetry={() => void loadEnvironments(environmentsPage, environmentsPageSize)}
              />
            ) : environments.length === 0 ? (
              <PageEmpty description={t('business.bizscope.environmentsEmpty')} />
            ) : (
              <AppTable
                rowKey="id"
                className="system-list__table"
                columns={environmentColumns}
                data={environments}
                scroll={{ x: 'max-content' }}
                pagination={buildStandardPagination(t, {
                  current: environmentsPage,
                  pageSize: ENVIRONMENT_PAGE_SIZE,
                  total: environmentsTotal,
                  onChange: (page, pageSize) => void loadEnvironments(page, pageSize),
                })}
              />
            )}
          </Card>
        ) : null}
        <Card className="page-panel">
          <FormSection title={t('business.bizscope.summaryTitle')}>
            <Descriptions
              column={{ xs: 1, md: 2 }}
              data={[
                { label: t('business.bizscope.field.code'), value: detail.code },
                { label: t('business.bizscope.field.owner'), value: detail.owner || '-' },
                { label: t('business.bizscope.field.createdAt'), value: formatDateTime(detail.createdAt) },
                { label: t('business.bizscope.field.remark'), value: detail.remark || '-' },
              ]}
            />
          </FormSection>
        </Card>
        <Card
          className="page-panel system-list__table-card"
          title={t('business.bizscope.boundHostsTitle')}
          extra={
            canUpdate ? (
              <Button size="small" onClick={() => void openBindDrawer()}>
                {t('business.bizscope.bindHosts')}
              </Button>
            ) : (
              <Button size="small" onClick={() => void loadHosts()}>
                {t('common.refresh')}
              </Button>
            )
          }
        >
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <HostTableSection
              loading={hostsLoading}
              error={hostsError}
              emptyText={t('business.bizscope.boundHostsEmpty')}
              failedText={t('business.bizscope.hostsLoadFailed')}
              onRetry={loadHosts}
              columns={hostColumns}
              data={hosts}
            />
          </Space>
        </Card>
      </Space>
      <AppDrawer
        visible={bindDrawerVisible}
        onCancel={() => {
          setBindDrawerVisible(false);
          setSelectedAvailableHostIds([]);
        }}
        title={t('business.bizscope.bindDrawerTitle', { name: detail.name })}
        size="lg"
        footer={
          <Space>
            <Button
              onClick={() => {
                setBindDrawerVisible(false);
                setSelectedAvailableHostIds([]);
              }}
            >
              {t('common.close')}
            </Button>
            <Button
              type="primary"
              onClick={() => {
                void handleBindHosts();
              }}
              disabled={selectedAvailableHostIds.length === 0}
              loading={binding}
            >
              {t('business.bizscope.bindSubmit', { count: selectedAvailableHostIds.length })}
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <Typography.Text type="secondary">
            {t('business.bizscope.availableHostsLead')}
          </Typography.Text>
          <Input
            allowClear
            value={availableHostKeyword}
            placeholder={t('business.bizscope.availableHostsSearchPlaceholder')}
            onChange={(value) => {
              setAvailableHostKeyword(value);
              setAvailableHostsPage(1);
            }}
          />
          <HostTableSection
            loading={availableHostsLoading}
            error={availableHostsError}
            emptyText={t('business.bizscope.availableHostsEmpty')}
            failedText={t('business.bizscope.availableHostsLoadFailed')}
            onRetry={loadAvailableHosts}
            columns={availableHostColumns}
            data={pagedAvailableHosts}
            pagination={buildStandardPagination(t, {
              current: availableHostsPage,
              pageSize: availableHostsPageSize,
              total: filteredAvailableHosts.length,
              onChange: (nextPage, nextPageSize) => {
                setAvailableHostsPage(nextPage || 1);
                if (nextPageSize && nextPageSize !== availableHostsPageSize) {
                  setAvailableHostsPageSize(nextPageSize);
                  setAvailableHostsPage(1);
                }
              },
              pageSizeChangeResetCurrent: true,
            })}
            rowSelection={{
              type: 'checkbox',
              selectedRowKeys: selectedAvailableHostIds,
              checkCrossPage: true,
              preserveSelectedRowKeys: true,
              onChange: (rowKeys) => setSelectedAvailableHostIds(rowKeys),
            }}
          />
        </Space>
      </AppDrawer>
    </PageContainer>
  );
}
