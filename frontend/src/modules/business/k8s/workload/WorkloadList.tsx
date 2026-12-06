import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import {
  Button,
  Card,
  InputNumber,
  Message,
  Popconfirm,
  Select,
  Space,
  Tag,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconRefresh, IconEye, IconInfoCircle, IconCode } from '@arco-design/web-react/icon';
import {
  AppModal,
  AppTable,
  SearchToolbar,
  GovernanceSummaryBar,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
} from '../../../../components';
import { usePermission } from '../../../../hooks/usePermission';
import { useOpsContext } from '../../shared/opsContextStore';
import StatusBadge from '../../shared/StatusBadge';
import {
  getK8sWorkloadList,
  restartK8sWorkload,
  scaleK8sWorkload,
  type K8sWorkloadRow,
} from '../api';
import K8sContextBar from '../components/K8sContextBar';
import WorkloadDetailDrawer, { type WorkloadDetailTab } from './WorkloadDetailDrawer';
import '../../../../assets/list-page.css';
import '../../shared/ops-shared.css';

const kindColor: Record<string, string> = {
  Deployment: 'arcoblue',
  StatefulSet: 'purple',
  DaemonSet: 'cyan',
};

const WORKLOAD_PAGE_SIZE = 100;

interface WorkloadTablePanelProps {
  readonly clusterId: number | undefined;
  readonly loading: boolean;
  readonly error: unknown;
  readonly data: K8sWorkloadRow[];
  readonly columns: ColumnProps<K8sWorkloadRow>[];
  readonly onRetry: () => void | Promise<void>;
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  readonly onLoadMore: () => void | Promise<void>;
}

function WorkloadTablePanel({
  clusterId,
  loading,
  error,
  data,
  columns,
  onRetry,
  hasMore,
  loadingMore,
  onLoadMore,
}: WorkloadTablePanelProps) {
  const { t } = useTranslation();
  const loadMoreButton = (
    <Button size="small" loading={loadingMore} onClick={() => void onLoadMore()}>
      {t('business.k8s.workload.loadMore')}
    </Button>
  );
  return (
    <Card className="page-panel system-list__table-card">
      {!clusterId ? (
        <PageEmpty description={t('business.k8s.workload.selectClusterHint')} />
      ) : null}
      {clusterId && loading ? <PageLoading /> : null}
      {clusterId && error && !loading ? <PageError onRetry={onRetry} /> : null}
      {clusterId && !loading && !error && data.length === 0 && !hasMore ? (
        <PageEmpty description={t('business.k8s.workload.empty')} />
      ) : null}
      {clusterId && !loading && !error && data.length === 0 && hasMore ? (
        <Space direction="vertical" size={12} className="ops-full-width">
          <PageEmpty description={t('business.k8s.workload.emptyPageHint')} />
          <div className="ops-mt-md">{loadMoreButton}</div>
        </Space>
      ) : null}
      {clusterId && !loading && !(error && data.length === 0) && data.length > 0 ? (
        <>
          <AppTable
            className="system-list__table"
            rowKey={(record) => `${record.kind}/${record.namespace}/${record.name}`}
            columns={columns}
            data={data}
            pagination={false}
            scroll={{ x: 'max-content' }}
          />
          {hasMore ? <div className="ops-mt-md">{loadMoreButton}</div> : null}
        </>
      ) : null}
    </Card>
  );
}

export default function WorkloadList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const { context: opsContext } = useOpsContext();
  const [searchParams] = useSearchParams();
  const linkedClusterId = Number(searchParams.get('clusterId')) || undefined;
  const linkedNamespace = searchParams.get('namespace') ?? '';
  const linkedKindRaw = (searchParams.get('kind') ?? '').toLowerCase();
  const linkedKind = ['deployment', 'statefulset', 'daemonset'].includes(linkedKindRaw) ? linkedKindRaw : '';
  const linkedKeyword = (searchParams.get('name') ?? searchParams.get('keyword') ?? '').trim();
  const linkSignature = `${linkedClusterId ?? ''}|${linkedNamespace}|${linkedKind}|${linkedKeyword}`;
  const [selection, setSelection] = useState({
    signature: linkSignature,
    clusterId: linkedClusterId ?? opsContext.clusterId,
    namespace: linkedNamespace || opsContext.namespace || '',
    kind: linkedKind,
    keyword: linkedKeyword,
  });
  const clusterId = (selection.signature === linkSignature ? selection.clusterId : linkedClusterId) ?? opsContext.clusterId;
  const namespace = selection.signature === linkSignature ? selection.namespace : (linkedNamespace || opsContext.namespace || '');
  const kind = selection.signature === linkSignature ? selection.kind : linkedKind;
  const keyword = selection.signature === linkSignature ? selection.keyword : linkedKeyword;

  const updateSelection = useCallback(
    (patch: Partial<{ clusterId: number | undefined; namespace: string; kind: string; keyword: string }>) => {
      setSelection((current) => {
        const base =
          current.signature === linkSignature
            ? current
            : {
                signature: linkSignature,
                clusterId: linkedClusterId ?? opsContext.clusterId,
                namespace: linkedNamespace || opsContext.namespace || '',
                kind: linkedKind,
                keyword: linkedKeyword,
              };
        return { ...base, ...patch, signature: linkSignature };
      });
    },
    [linkSignature, linkedClusterId, linkedNamespace, linkedKind, linkedKeyword, opsContext.clusterId, opsContext.namespace],
  );

  const [data, setData] = useState<K8sWorkloadRow[]>([]);
  const [continueToken, setContinueToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const [scaleTarget, setScaleTarget] = useState<K8sWorkloadRow | null>(null);
  const [scaleReplicas, setScaleReplicas] = useState<number>(1);
  const [scaling, setScaling] = useState(false);
  const [detailTarget, setDetailTarget] = useState<{ workload: K8sWorkloadRow; tab: WorkloadDetailTab } | null>(null);

  const canScale = hasPerm('business:k8s:workload:scale');
  const canRestart = hasPerm('business:k8s:workload:restart');
  const canEditYaml = hasPerm('business:k8s:workload:update') || canScale || canRestart;

  const loadData = useCallback(async () => {
    if (!clusterId) {
      setData([]);
      setContinueToken('');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await getK8sWorkloadList({
        clusterId,
        namespace: namespace || undefined,
        kind: kind || undefined,
        limit: WORKLOAD_PAGE_SIZE,
      });
      setData(result.items);
      setContinueToken(result.continueToken || '');
    } catch (requestError) {
      setError(requestError);
      setData([]);
      setContinueToken('');
      Message.error(t('common.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [clusterId, kind, namespace, t]);

  const loadMore = useCallback(async () => {
    if (!clusterId || !continueToken || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await getK8sWorkloadList({
        clusterId,
        namespace: namespace || undefined,
        kind: kind || undefined,
        limit: WORKLOAD_PAGE_SIZE,
        continue: continueToken,
      });
      const known = new Set(data.map((item) => `${item.kind}/${item.namespace}/${item.name}`));
      setData((current) =>
        current.concat(result.items.filter((item) => !known.has(`${item.kind}/${item.namespace}/${item.name}`))),
      );
      setContinueToken(result.continueToken || '');
    } catch {
      Message.error(t('business.k8s.workload.loadMoreFailed'));
    } finally {
      setLoadingMore(false);
    }
  }, [clusterId, continueToken, data, kind, loadingMore, namespace, t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const filteredData = useMemo(() => {
    const trimmed = keyword.trim().toLowerCase();
    if (!trimmed) return data;
    return data.filter((item) => item.name.toLowerCase().includes(trimmed));
  }, [data, keyword]);

  const hasMore = Boolean(continueToken);
  const heroMetrics = useMemo(
    () => [
      {
        key: 'total',
        label: t(hasMore ? 'business.k8s.workload.hero.loaded' : 'business.k8s.workload.hero.total'),
        value: filteredData.length,
      },
      {
        key: 'ready',
        label: t('business.k8s.workload.hero.ready'),
        value: filteredData.filter((item) => item.status === 'ready').length,
      },
      {
        key: 'progressing',
        label: t('business.k8s.workload.hero.progressing'),
        value: filteredData.filter((item) => item.status === 'progressing').length,
      },
    ],
    [filteredData, hasMore, t],
  );

  const handleScale = useCallback(async () => {
    if (!scaleTarget) return;
    setScaling(true);
    try {
      await scaleK8sWorkload(
        clusterId!,
        scaleTarget.namespace,
        scaleTarget.kind.toLowerCase(),
        scaleTarget.name,
        scaleReplicas,
      );
      Message.success(t('business.k8s.workload.scaleSuccess'));
      setScaleTarget(null);
      await loadData();
    } finally {
      setScaling(false);
    }
  }, [clusterId, loadData, scaleReplicas, scaleTarget, t]);

  const handleRestart = useCallback(
    async (row: K8sWorkloadRow) => {
      if (!clusterId) return;
      try {
        await restartK8sWorkload(clusterId, row.namespace, row.kind.toLowerCase(), row.name);
        Message.success(t('business.k8s.workload.restartSuccess'));
      } catch {
        Message.error(t('business.k8s.workload.restartFailed'));
      }
    },
    [clusterId, t],
  );

  const columns = useMemo<ColumnProps<K8sWorkloadRow>[]>(
    () => [
      {
        title: t('business.k8s.workload.field.kind'),
        dataIndex: 'kind',
        width: 130,
        render: (_: unknown, row) => <Tag color={kindColor[row.kind] || 'gray'}>{row.kind}</Tag>,
      },
      {
        title: t('business.k8s.workload.field.name'),
        dataIndex: 'name',
        width: 220,
        render: (_: unknown, row) => (
          <Button type="text" size="small" onClick={() => setDetailTarget({ workload: row, tab: 'overview' })}>
            {row.name}
          </Button>
        ),
      },
      { title: t('business.k8s.workload.field.namespace'), dataIndex: 'namespace', width: 160 },
      {
        title: t('business.k8s.workload.field.replicas'),
        dataIndex: 'replicas',
        width: 110,
        render: (_: unknown, row) => `${row.readyReplicas}/${row.replicas}`,
      },
      {
        title: t('business.k8s.workload.field.images'),
        dataIndex: 'images',
        render: (_: unknown, row) => (
          <Space direction="vertical" size={2}>
            {row.images.map((image) => (
              <Tag key={image} color="gray">{image}</Tag>
            ))}
          </Space>
        ),
      },
      {
        title: t('business.k8s.workload.field.status'),
        dataIndex: 'status',
        width: 120,
        render: (_: unknown, row) => (
          <StatusBadge
            status={row.status}
            label={t(`business.k8s.workload.status.${row.status}`)}
          />
        ),
      },
      { title: t('business.k8s.workload.field.age'), dataIndex: 'age', width: 100 },
      {
        title: t('common.action'),
        width: 340,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space className="system-list__actions">
            <Button
              type="text"
              size="small"
              icon={<IconCode />}
              onClick={() => setDetailTarget({ workload: row, tab: 'yaml' })}
            >
              {t('business.k8s.workload.detail.yaml')}
            </Button>
            <Button
              type="text"
              size="small"
              icon={<IconEye />}
              onClick={() => setDetailTarget({ workload: row, tab: 'pods' })}
            >
              {t('business.k8s.workload.pods')}
            </Button>
            <Button
              type="text"
              size="small"
              icon={<IconInfoCircle />}
              onClick={() => setDetailTarget({ workload: row, tab: 'events' })}
            >
              {t('business.k8s.workload.events')}
            </Button>
            {canScale && row.kind !== 'DaemonSet' ? (
              <Button
                type="text"
                size="small"
                onClick={() => {
                  setScaleTarget(row);
                  setScaleReplicas(row.replicas || 1);
                }}
              >
                {t('business.k8s.workload.scale')}
              </Button>
            ) : null}
            {canRestart ? (
              <Popconfirm title={t('business.k8s.workload.restartConfirm')} onOk={() => void handleRestart(row)}>
                <Button type="text" size="small" icon={<IconRefresh />}>
                  {t('business.k8s.workload.restart')}
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        ),
      },
    ],
    [canRestart, canScale, handleRestart, t],
  );

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          eyebrow={t('business.k8s.workload.hero.eyebrow')}
          title={t('operations.k8s.workload.menu')}
          description={t('business.k8s.workload.hero.title')}
          metrics={heroMetrics}
        />
        <K8sContextBar
          clusterId={clusterId}
          namespace={namespace}
          onClusterChange={(nextId) => {
            updateSelection({ clusterId: nextId, namespace: '' });
            setData([]);
            setContinueToken('');
          }}
          onNamespaceChange={(nextNs) => updateSelection({ namespace: nextNs })}
        />
        <SearchToolbar
          keyword={keyword}
          keywordPlaceholder={t('business.k8s.workload.field.namePlaceholder')}
          onKeywordChange={(value) => updateSelection({ keyword: value })}
          inlineFilters={
            <Select
              allowClear
              placeholder={t('business.k8s.workload.field.kind')}
              value={kind || undefined}
              onChange={(value) => updateSelection({ kind: value || '' })}
              className="ops-select-md"
            >
              {['deployment', 'statefulset', 'daemonset'].map((item) => (
                <Select.Option key={item} value={item}>
                  {t(`business.k8s.workload.kind.${item}`)}
                </Select.Option>
              ))}
            </Select>
          }
          hasActiveFilters={Boolean(keyword || kind)}
          onClearAll={() => {
            updateSelection({ keyword: '', kind: '' });
          }}
        />
        <WorkloadTablePanel
          clusterId={clusterId}
          loading={loading}
          error={error}
          data={filteredData}
          columns={columns}
          onRetry={loadData}
          hasMore={hasMore}
          loadingMore={loadingMore}
          onLoadMore={loadMore}
        />
      </Space>

      <AppModal
        visible={Boolean(scaleTarget)}
        footer={null}
        title={t('business.k8s.workload.scaleTitle', { name: scaleTarget?.name ?? '' })}
        onCancel={() => setScaleTarget(null)}
      >
        <Space direction="vertical" size={16} className="ops-full-width">
          <InputNumber
            min={0}
            value={scaleReplicas}
            onChange={(value) => setScaleReplicas(Number(value) || 0)}
            className="ops-full-width"
          />
          <Space>
            <Button onClick={() => setScaleTarget(null)}>{t('common.cancel')}</Button>
            <Button type="primary" loading={scaling} onClick={() => void handleScale()}>
              {t('common.confirm')}
            </Button>
          </Space>
        </Space>
      </AppModal>

      <WorkloadDetailDrawer
        clusterId={clusterId}
        workload={detailTarget?.workload ?? null}
        initialTab={detailTarget?.tab ?? 'overview'}
        canEditYaml={canEditYaml}
        onClose={() => setDetailTarget(null)}
        onUpdated={() => void loadData()}
      />
    </PageContainer>
  );
}
