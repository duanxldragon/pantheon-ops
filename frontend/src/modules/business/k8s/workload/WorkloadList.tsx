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
  AppDrawer,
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
import {
  getK8sWorkloadEvents,
  getK8sWorkloadList,
  getK8sWorkloadPods,
  restartK8sWorkload,
  scaleK8sWorkload,
  type K8sEventRow,
  type K8sPodRow,
  type K8sWorkloadRow,
} from '../api';
import K8sContextBar from '../components/K8sContextBar';
import PodLogViewer from './PodLogViewer';
import WorkloadDetailDrawer from './WorkloadDetailDrawer';
import '../../../../assets/list-page.css';

const kindColor: Record<string, string> = {
  Deployment: 'arcoblue',
  StatefulSet: 'purple',
  DaemonSet: 'cyan',
};

// Page size for each provider cursor request; the backend normalizes the bound.
const WORKLOAD_PAGE_SIZE = 100;

interface WorkloadTablePanelProps {
  readonly clusterId: number | undefined;
  readonly loading: boolean;
  readonly error: unknown;
  readonly data: K8sWorkloadRow[];
  readonly columns: ColumnProps<K8sWorkloadRow>[];
  readonly onRetry: () => void | Promise<void>;
  // A non-empty provider continuation token: more pages exist beyond the ones
  // already rendered, even when visibility filters leave this page empty.
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  readonly onLoadMore: () => void | Promise<void>;
}

function WorkloadTablePanel({ clusterId, loading, error, data, columns, onRetry, hasMore, loadingMore, onLoadMore }: WorkloadTablePanelProps) {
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
      {clusterId && error && !loading ? (
        <PageError onRetry={onRetry} />
      ) : null}
      {clusterId && !loading && !error && data.length === 0 && !hasMore ? (
        <PageEmpty description={t('business.k8s.workload.empty')} />
      ) : null}
      {/* A filtered-out page can still carry a valid cursor for a restricted user. */}
      {clusterId && !loading && !error && data.length === 0 && hasMore ? (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <PageEmpty description={t('business.k8s.workload.emptyPageHint')} />
          <Space style={{ justifyContent: 'center', width: '100%' }}>{loadMoreButton}</Space>
        </Space>
      ) : null}
      {clusterId && !loading && !(error && data.length === 0) && data.length > 0 ? (
        <>
          <AppTable
            rowKey={(record) => `${record.kind}/${record.namespace}/${record.name}`}
            columns={columns}
            data={data}
            pagination={false}
            scroll={{ x: 'max-content' }}
          />
          {hasMore ? (
            <Space style={{ justifyContent: 'center', width: '100%', marginTop: 12 }}>{loadMoreButton}</Space>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

function WorkloadPodsPanel({
  podsLoading,
  pods,
  podColumns,
  hasMore,
  loadingMore,
  onLoadMore,
}: {
  podsLoading: boolean;
  pods: K8sPodRow[];
  podColumns: ColumnProps<K8sPodRow>[];
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void | Promise<void>;
}) {
  const { t } = useTranslation();
  return (
    <>
      {podsLoading ? <PageLoading /> : null}
      {!podsLoading && pods.length === 0 && !hasMore ? (
        <PageEmpty description={t('business.k8s.workload.podsEmpty')} />
      ) : null}
      {!podsLoading && pods.length === 0 && hasMore ? (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <PageEmpty description={t('business.k8s.workload.podsEmpty')} />
          <Space style={{ justifyContent: 'center', width: '100%' }}>
            <Button size="small" loading={loadingMore} onClick={() => void onLoadMore()}>
              {t('business.k8s.workload.loadMore')}
            </Button>
          </Space>
        </Space>
      ) : null}
      {!podsLoading && pods.length > 0 ? (
        <>
          <AppTable rowKey="name" columns={podColumns} data={pods} pagination={false} scroll={{ x: 'max-content' }} />
          {hasMore ? (
            <Space style={{ justifyContent: 'center', width: '100%', marginTop: 12 }}>
              <Button size="small" loading={loadingMore} onClick={() => void onLoadMore()}>
                {t('business.k8s.workload.loadMore')}
              </Button>
            </Space>
          ) : null}
        </>
      ) : null}
    </>
  );
}

export default function WorkloadList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const { context: opsContext } = useOpsContext();
  // Stable deep link from a service instance: ?clusterId=&namespace=&kind=&name=.
  // The selection is tagged with the link signature so a new link (or any user
  // change) is honoured without a setState-in-effect reset.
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
  const updateSelection = useCallback((patch: Partial<{ clusterId: number | undefined; namespace: string; kind: string; keyword: string }>) => {
    setSelection((current) => {
      const base = current.signature === linkSignature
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
  }, [linkSignature, linkedClusterId, linkedNamespace, linkedKind, linkedKeyword, opsContext.clusterId, opsContext.namespace]);
  const [data, setData] = useState<K8sWorkloadRow[]>([]);
  const [continueToken, setContinueToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const [scaleTarget, setScaleTarget] = useState<K8sWorkloadRow | null>(null);
  const [scaleReplicas, setScaleReplicas] = useState<number>(1);
  const [scaling, setScaling] = useState(false);

  const [podsTarget, setPodsTarget] = useState<K8sWorkloadRow | null>(null);
  const [pods, setPods] = useState<K8sPodRow[]>([]);
  const [podsLoading, setPodsLoading] = useState(false);
  const [podsToken, setPodsToken] = useState('');
  const [podsLoadingMore, setPodsLoadingMore] = useState(false);

  const [eventsTarget, setEventsTarget] = useState<K8sWorkloadRow | null>(null);
  const [events, setEvents] = useState<K8sEventRow[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);

  const [logTarget, setLogTarget] = useState<{ clusterId: number; namespace: string; podName: string } | null>(null);
  const [detailTarget, setDetailTarget] = useState<{ workload: K8sWorkloadRow; tab: 'overview' | 'logs' | 'yaml' } | null>(null);

  const canScale = hasPerm('business:k8s:workload:scale');
  const canRestart = hasPerm('business:k8s:workload:restart');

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
      // A scope/filter/kind switch always restarts the cursor from page one.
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
    if (!clusterId || !continueToken || loadingMore) {
      return;
    }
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
      setData((current) => current.concat(result.items.filter((item) => !known.has(`${item.kind}/${item.namespace}/${item.name}`))));
      // An expired provider token fails the request; the error keeps the old
      // cursor so the retry can run again, and a fresh reload restarts it.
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
    if (!trimmed) {
      return data;
    }
    return data.filter((item) => item.name.toLowerCase().includes(trimmed));
  }, [data, keyword]);

  const hasMore = Boolean(continueToken);
  const heroMetrics = useMemo(
    () => [
      // With an open cursor the loaded count is page-sized, never the full total.
      { key: 'total', label: t(hasMore ? 'business.k8s.workload.hero.loaded' : 'business.k8s.workload.hero.total'), value: filteredData.length },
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
      await scaleK8sWorkload(clusterId!, scaleTarget.namespace, scaleTarget.kind.toLowerCase(), scaleTarget.name, scaleReplicas);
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

  const openPods = useCallback(async (row: K8sWorkloadRow) => {
    if (!clusterId) return;
    setPodsTarget(row);
    setPodsLoading(true);
    try {
      const result = await getK8sWorkloadPods(clusterId, row.namespace, row.kind.toLowerCase(), row.name, WORKLOAD_PAGE_SIZE);
      setPods(result.items);
      setPodsToken(result.continueToken || '');
    } catch {
      setPods([]);
      setPodsToken('');
    } finally {
      setPodsLoading(false);
    }
  }, [clusterId]);

  const openEvents = useCallback(async (row: K8sWorkloadRow) => {
    if (!clusterId) return;
    setEventsTarget(row);
    setEventsLoading(true);
    setEvents([]);
    try {
      const result = await getK8sWorkloadEvents(clusterId, row.namespace, row.kind.toLowerCase(), row.name);
      setEvents(result.items);
    } catch {
      setEvents([]);
      Message.error(t('business.k8s.workload.eventsLoadFailed'));
    } finally {
      setEventsLoading(false);
    }
  }, [clusterId, t]);

  const loadMorePods = useCallback(async () => {
    if (!clusterId || !podsTarget || !podsToken || podsLoadingMore) return;
    setPodsLoadingMore(true);
    try {
      const result = await getK8sWorkloadPods(
        clusterId,
        podsTarget.namespace,
        podsTarget.kind.toLowerCase(),
        podsTarget.name,
        WORKLOAD_PAGE_SIZE,
        podsToken,
      );
      const known = new Set(pods.map((item) => item.name));
      setPods((current) => current.concat(result.items.filter((item) => !known.has(item.name))));
      setPodsToken(result.continueToken || '');
    } catch {
      Message.error(t('business.k8s.workload.loadMoreFailed'));
    } finally {
      setPodsLoadingMore(false);
    }
  }, [clusterId, podsLoadingMore, podsTarget, podsToken, pods, t]);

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
          <Button
            type="text"
            size="small"
            onClick={() => setDetailTarget({ workload: row, tab: 'overview' })}
          >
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
          <Tag color={row.status === 'ready' ? 'green' : 'orange'}>
            {t(`business.k8s.workload.status.${row.status}`)}
          </Tag>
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
            <Button type="text" size="small" icon={<IconEye />} onClick={() => void openPods(row)}>
              {t('business.k8s.workload.pods')}
            </Button>
            <Button type="text" size="small" icon={<IconInfoCircle />} onClick={() => void openEvents(row)}>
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
            {canRestart && row.kind !== 'DaemonSet' ? (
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
    [canRestart, canScale, handleRestart, openEvents, openPods, t],
  );

  const podColumns = useMemo<ColumnProps<K8sPodRow>[]>(
    () => [
      { title: t('business.k8s.workload.pod.name'), dataIndex: 'name', width: 220 },
      {
        title: t('business.k8s.workload.pod.status'),
        dataIndex: 'status',
        width: 110,
        render: (_: unknown, row) => (
          <Tag color={row.status === 'Running' ? 'green' : 'orange'}>{row.status}</Tag>
        ),
      },
      { title: t('business.k8s.workload.pod.node'), dataIndex: 'nodeName', width: 170 },
      { title: t('business.k8s.workload.pod.restarts'), dataIndex: 'restarts', width: 90 },
      { title: t('business.k8s.workload.pod.createdAt'), dataIndex: 'createdAt', width: 180 },
      {
        title: t('common.action'),
        width: 100,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Button
            type="text"
            size="small"
            icon={<IconEye />}
            onClick={() => {
              if (clusterId && podsTarget) {
                setLogTarget({ clusterId, namespace: podsTarget.namespace, podName: row.name });
              }
            }}
          >
            {t('business.k8s.workload.log.view')}
          </Button>
        ),
      },
    ],
    [clusterId, podsTarget, t],
  );

  const eventColumns = useMemo<ColumnProps<K8sEventRow>[]>(
    () => [
      {
        title: t('business.k8s.workload.event.type'),
        dataIndex: 'type',
        width: 90,
        render: (_: unknown, row) => (
          <Tag color={row.type === 'Warning' ? 'red' : 'green'}>{row.type || '-'}</Tag>
        ),
      },
      { title: t('business.k8s.workload.event.reason'), dataIndex: 'reason', width: 140 },
      { title: t('business.k8s.workload.event.object'), dataIndex: 'object', width: 180 },
      { title: t('business.k8s.workload.event.message'), dataIndex: 'message', width: 280 },
      { title: t('business.k8s.workload.event.count'), dataIndex: 'count', width: 60 },
      { title: t('business.k8s.workload.event.lastSeen'), dataIndex: 'lastSeen', width: 160 },
    ],
    [t],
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
              style={{ width: 180 }}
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
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <InputNumber
            min={0}
            value={scaleReplicas}
            onChange={(value) => setScaleReplicas(Number(value) || 0)}
            style={{ width: '100%' }}
          />
          <Space>
            <Button onClick={() => setScaleTarget(null)}>{t('common.cancel')}</Button>
            <Button type="primary" loading={scaling} onClick={() => void handleScale()}>
              {t('common.confirm')}
            </Button>
          </Space>
        </Space>
      </AppModal>
      <AppDrawer
        visible={Boolean(podsTarget)}
        title={t('business.k8s.workload.podsTitle', { name: podsTarget?.name ?? '' })}
        onCancel={() => setPodsTarget(null)}
        size="lg"
        footer={null}
      >
        <WorkloadPodsPanel
          podsLoading={podsLoading}
          pods={pods}
          podColumns={podColumns}
          hasMore={Boolean(podsToken)}
          loadingMore={podsLoadingMore}
          onLoadMore={loadMorePods}
        />
      </AppDrawer>
      <AppDrawer
        visible={Boolean(eventsTarget)}
        title={t('business.k8s.workload.eventsTitle', { name: eventsTarget?.name ?? '' })}
        onCancel={() => setEventsTarget(null)}
        size="xl"
        footer={null}
      >
        {eventsLoading ? <PageLoading /> : null}
        {!eventsLoading && events.length === 0 ? (
          <PageEmpty description={t('business.k8s.workload.eventsEmpty')} />
        ) : null}
        {!eventsLoading && events.length > 0 ? (
          <AppTable
            rowKey={(record) => `${record.object}/${record.lastSeen}/${record.reason}/${record.message}`}
            columns={eventColumns}
            data={events}
            pagination={false}
            scroll={{ x: 'max-content' }}
          />
        ) : null}
      </AppDrawer>
      <AppDrawer
        visible={Boolean(logTarget)}
        title={t('business.k8s.workload.log.title', { name: logTarget?.podName ?? '' })}
        onCancel={() => setLogTarget(null)}
        size="xl"
        footer={null}
      >
        {logTarget ? (
          <PodLogViewer
            clusterId={logTarget.clusterId}
            namespace={logTarget.namespace}
            podName={logTarget.podName}
          />
        ) : null}
      </AppDrawer>
      <WorkloadDetailDrawer
        clusterId={clusterId}
        workload={detailTarget?.workload ?? null}
        initialTab={detailTarget?.tab ?? 'overview'}
        canEditYaml={canScale || canRestart}
        onClose={() => setDetailTarget(null)}
        onUpdated={() => void loadData()}
      />
    </PageContainer>
  );
}
