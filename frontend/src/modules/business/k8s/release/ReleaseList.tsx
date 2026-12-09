import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  Message,
  Popconfirm,
  Progress,
  Select,
  Space,
  Tabs,
  Tag,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconPlus, IconUndo, IconEye, IconRefresh } from '@arco-design/web-react/icon';
import {
  AppDrawer,
  AppModal,
  AppTable,
  GovernanceSummaryBar,
  ListHeaderActions,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  SearchToolbar,
  SubmitBar,
  buildStandardPagination,
} from '../../../../components';
import { formatDateTime } from '../../../../core/format/dateTime';
import { usePermission } from '../../../../hooks/usePermission';
import { useOpsContext } from '../../shared/opsContextStore';
import { useVisibilityPolling } from '../../shared/useVisibilityPolling';
import { canRetryFromStatus, resolveTaskStatusKind, summarizeTaskStatuses, taskStatusTone, taskStatusLabelKey } from '../../shared/taskStatus';
import {
  createK8sRelease,
  getK8sReleaseList,
  previewK8sRelease,
  reconcileK8sRelease,
  rollbackK8sRelease,
  type K8sClusterRow,
  type K8sReleaseListQuery,
  type K8sReleasePayload,
  type K8sReleasePreview,
  type K8sReleaseRow,
} from '../api';
import K8sContextBar from '../components/K8sContextBar';
import HelmPanel from '../helm/HelmPanel';
import '../../../../assets/list-page.css';

const FormItem = Form.Item;

// Status values come from the backend release lifecycle; tone and grouping are
// resolved by the shared task-status vocabulary so they match Deploy/FileDist.

type ArcoFormInstance = ReturnType<typeof Form.useForm>[0];

function formatTime(value?: string): string {
  return value ? formatDateTime(value) : '-';
}

function releaseProgressPercent(kind: ReturnType<typeof resolveTaskStatusKind>): number {
  if (kind === 'succeeded' || kind === 'failed') return 100;
  if (kind === 'running') return 60;
  return 15;
}

function releaseProgressStatus(
  kind: ReturnType<typeof resolveTaskStatusKind>,
): 'error' | 'success' | 'normal' {
  if (kind === 'failed') return 'error';
  if (kind === 'succeeded') return 'success';
  return 'normal';
}

function resolvePreviewWarningText(warningKey: string, t: (k: string) => string): string {
  if (warningKey === 'release.preview.image_unchanged') {
    return t('business.k8s.release.preview.unchanged');
  }
  if (warningKey === 'release.preview.degraded') {
    return t('business.k8s.release.preview.degraded');
  }
  return warningKey;
}

function ReleasePreviewStep({
  preview,
  stale,
  submitting,
  onBack,
  onConfirm,
}: Readonly<{
  preview: K8sReleasePreview | null;
  stale: boolean;
  submitting: boolean;
  onBack: () => void;
  onConfirm: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {stale ? (
        <Alert
          type="error"
          content={t('business.k8s.release.preview.stale')}
          closable={false}
        />
      ) : null}
      {preview?.warnings.map((warning) => (
        <Alert
          key={warning}
          type="warning"
          content={resolvePreviewWarningText(warning, t)}
          closable={false}
        />
      ))}
      <Descriptions
        column={1}
        colon=" "
        data={[
          {
            label: t('business.k8s.release.field.workload'),
            value: `${preview?.workloadType}/${preview?.workloadName} · ${preview?.namespace}`,
          },
          {
            label: t('business.k8s.release.preview.currentImage'),
            value: preview?.imageBefore || '-',
          },
          {
            label: t('business.k8s.release.preview.targetImage'),
            value: preview?.imageAfter ? <Tag color="arcoblue">{preview.imageAfter}</Tag> : '-',
          },
          {
            label: t('business.k8s.release.preview.replicas'),
            value: `${preview?.availableReplicas ?? 0}/${preview?.desiredReplicas ?? 0}`,
          },
          {
            label: t('business.k8s.release.preview.generation'),
            value: String(preview?.generation ?? 0),
          },
          {
            label: t('business.k8s.release.preview.boundary'),
            value: t('business.k8s.release.preview.boundaryHint'),
          },
        ]}
      />
      <Space>
        <Button onClick={onBack}>{t('business.k8s.release.preview.back')}</Button>
        <Button type="primary" loading={submitting} onClick={onConfirm}>
          {t('business.k8s.release.preview.confirm')}
        </Button>
      </Space>
    </Space>
  );
}

function ReleaseCreateModal({
  visible,
  step,
  form,
  clusters,
  preview,
  previewLoading,
  stale,
  submitting,
  onClose,
  onBackToForm,
  onPreview,
  onConfirm,
}: Readonly<{
  visible: boolean;
  step: 'form' | 'preview';
  form: ArcoFormInstance;
  clusters: K8sClusterRow[];
  preview: K8sReleasePreview | null;
  previewLoading: boolean;
  stale: boolean;
  submitting: boolean;
  onClose: () => void;
  onBackToForm: () => void;
  onPreview: () => void;
  onConfirm: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <AppModal
      visible={visible}
      footer={null}
      title={
        step === 'form'
          ? t('business.k8s.release.createTitle')
          : t('business.k8s.release.preview.title')
      }
      onCancel={onClose}
    >
      {step === 'form' ? (
        <Form form={form} layout="vertical">
          <FormItem field="name" label={t('business.k8s.release.field.name')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder={t('business.k8s.release.field.namePlaceholder')} />
          </FormItem>
          <FormItem field="clusterId" label={t('business.k8s.release.field.cluster')} rules={[{ required: true, message: t('common.required') }]}>
            <Select>
              {clusters.map((cluster) => (
                <Select.Option key={cluster.id} value={cluster.id}>{cluster.name}</Select.Option>
              ))}
            </Select>
          </FormItem>
          <FormItem field="namespace" label={t('business.k8s.release.field.namespace')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder={t('business.k8s.release.field.namespacePlaceholder')} />
          </FormItem>
          <FormItem field="workloadType" label={t('business.k8s.release.field.workloadType')} rules={[{ required: true, message: t('common.required') }]}>
            <Select>
              {['deployment', 'statefulset'].map((item) => (
                <Select.Option key={item} value={item}>{item}</Select.Option>
              ))}
            </Select>
          </FormItem>
          <FormItem field="workloadName" label={t('business.k8s.release.field.workloadName')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder={t('business.k8s.release.field.workloadNamePlaceholder')} />
          </FormItem>
          <FormItem field="containerName" label={t('business.k8s.release.field.containerName')}>
            <Input placeholder={t('business.k8s.release.field.containerNamePlaceholder')} />
          </FormItem>
          <FormItem field="image" label={t('business.k8s.release.field.image')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder={t('business.k8s.release.field.imagePlaceholder')} />
          </FormItem>
          <SubmitBar
            loading={previewLoading}
            onCancel={onClose}
            submitText={t('business.k8s.release.preview.open')}
            onSubmit={onPreview}
          />
        </Form>
      ) : (
        <ReleasePreviewStep
          preview={preview}
          stale={stale}
          submitting={submitting}
          onBack={onBackToForm}
          onConfirm={onConfirm}
        />
      )}
    </AppModal>
  );
}

function buildReleaseIntentData(detail: K8sReleaseRow, t: (k: string) => string) {
  return [
    { label: t('business.k8s.release.field.name'), value: detail.name },
    { label: t('business.k8s.release.field.workload'), value: `${detail.workloadType}/${detail.workloadName}` },
    { label: t('business.k8s.release.field.imageBefore'), value: detail.imageBefore || '-' },
    { label: t('business.k8s.release.field.imageAfter'), value: detail.imageAfter },
    { label: t('business.k8s.release.field.status'), value: t(`business.k8s.release.status.${detail.status}`) },
    { label: t('business.k8s.release.rollout.targetGeneration'), value: String(detail.targetGeneration ?? 0) },
    { label: t('business.k8s.release.rollout.targetRevision'), value: detail.targetRevision || '-' },
    { label: t('business.k8s.release.field.createdBy'), value: detail.createdBy || '-' },
    { label: t('business.k8s.release.rollout.startedAt'), value: formatTime(detail.startedAt) },
    { label: t('business.k8s.release.rollout.finishedAt'), value: formatTime(detail.finishedAt) },
  ];
}

function buildReleaseObservedData(detail: K8sReleaseRow, t: (k: string) => string) {
  return [
    { label: t('business.k8s.release.rollout.observedGeneration'), value: String(detail.observedGeneration ?? 0) },
    { label: t('business.k8s.release.rollout.observedRevision'), value: detail.observedRevision || '-' },
    { label: t('business.k8s.release.rollout.desiredReplicas'), value: String(detail.desiredReplicas ?? 0) },
    { label: t('business.k8s.release.rollout.updatedReplicas'), value: String(detail.updatedReplicas ?? 0) },
    { label: t('business.k8s.release.rollout.availableReplicas'), value: String(detail.availableReplicas ?? 0) },
    { label: t('business.k8s.release.rollout.readyReplicas'), value: String(detail.readyReplicas ?? 0) },
    { label: t('business.k8s.release.rollout.condition'), value: detail.conditionSummary || '-' },
    { label: t('business.k8s.release.rollout.error'), value: detail.errorMessage || '-' },
    { label: t('business.k8s.release.rollout.lastReconciledAt'), value: formatTime(detail.lastReconciledAt) },
  ];
}

function ReleaseTablePanel({
  loading,
  error,
  hasAnyData,
  filteredData,
  columns,
  page,
  pageSize,
  total,
  onRetry,
  onPageChange,
}: Readonly<{
  loading: boolean;
  error: unknown;
  hasAnyData: boolean;
  filteredData: K8sReleaseRow[];
  columns: ColumnProps<K8sReleaseRow>[];
  page: number;
  pageSize: number;
  total: number;
  onRetry: () => void;
  onPageChange: (page: number, pageSize: number) => void;
}>) {
  const { t } = useTranslation();
  if (loading && !hasAnyData) {
    return <PageLoading />;
  }
  if (Boolean(error) && !hasAnyData) {
    return <PageError onRetry={onRetry} />;
  }
  if (!loading && !error && filteredData.length === 0) {
    return <PageEmpty description={t('business.k8s.release.empty')} />;
  }
  if (loading || filteredData.length === 0) {
    return null;
  }
  return (
    <AppTable
      className="system-list__table"
      rowKey="id"
      columns={columns}
      data={filteredData}
      scroll={{ x: 'max-content' }}
      pagination={buildStandardPagination(t, {
        current: page,
        pageSize,
        total,
        onChange: onPageChange,
      })}
    />
  );
}

function ReleaseDetailDrawer({
  detail,
  canReconcile,
  onClose,
  onReconcile,
}: Readonly<{
  detail: K8sReleaseRow | null;
  canReconcile: boolean;
  onClose: () => void;
  onReconcile: (row: K8sReleaseRow) => Promise<void>;
}>) {
  const { t } = useTranslation();
  return (
    <AppDrawer
      size="sm"
      visible={detail !== null}
      title={t('business.k8s.release.rollout.title')}
      footer={null}
      onCancel={onClose}
    >
      {detail ? (
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          {resolveTaskStatusKind('release', detail.status) === 'unknown' ? (
            <Alert
              type="warning"
              content={t('business.shared.taskStatus.unknownHint')}
              closable={false}
            />
          ) : null}
          <Descriptions
            column={1}
            colon=" "
            title={t('business.k8s.release.rollout.intent')}
            data={buildReleaseIntentData(detail, t)}
          />
          <Descriptions
            column={1}
            colon=" "
            title={t('business.k8s.release.rollout.observed')}
            data={buildReleaseObservedData(detail, t)}
          />
          {canReconcile ? (
            <Button
              icon={<IconRefresh />}
              onClick={() => void onReconcile(detail)}
            >
              {t('business.k8s.release.rollout.reconcile')}
            </Button>
          ) : null}
        </Space>
      ) : null}
    </AppDrawer>
  );
}

export default function ReleaseList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const { context: opsContext } = useOpsContext();
  const [activeTab, setActiveTab] = useState<'releases' | 'helm'>('releases');
  const [data, setData] = useState<K8sReleaseRow[]>([]);
  const [query, setQuery] = useState<K8sReleaseListQuery>(() => ({
    page: 1,
    pageSize: 20,
    clusterId: opsContext.clusterId,
    namespace: opsContext.namespace,
  }));
  const [total, setTotal] = useState(0);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const [clusters, setClusters] = useState<K8sClusterRow[]>([]);
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState<'form' | 'preview'>('form');
  const [preview, setPreview] = useState<K8sReleasePreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [stale, setStale] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pendingPayload, setPendingPayload] = useState<K8sReleasePayload | null>(null);
  const [detail, setDetail] = useState<K8sReleaseRow | null>(null);
  const [form] = Form.useForm();
  // A retry reuses the recorded target image but always goes through preview
  // first, so the operator confirms the live workload again.

  const canCreate = hasPerm('business:k8s:release:create');
  const canRollback = hasPerm('business:k8s:release:rollback');
  const canReconcile = hasPerm('business:k8s:release:reconcile');

  const loadData = useCallback(async (nextQuery: K8sReleaseListQuery = query) => {
    setLoading(true);
    setError(null);
    try {
      const result = await getK8sReleaseList(nextQuery);
      setData(result.items);
      setTotal(result.total);
    } catch (requestError) {
      setError(requestError);
      Message.error(t('common.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [query, t]);

  const refreshDataSilently = useCallback(async () => {
    try {
      const result = await getK8sReleaseList(query);
      setData(result.items);
      setTotal(result.total);
      setError(null);
    } catch {
      // Preserve current table view and avoid toast spam during background rollout polling.
    }
  }, [query]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  // Auto-poll active rollouts every 5 seconds while tab is visible (V-07).
  const hasActiveRelease = useMemo(
    () =>
      data.some((item) => {
        const kind = resolveTaskStatusKind('release', item.status);
        return kind === 'pending' || kind === 'running';
      }),
    [data],
  );
  useVisibilityPolling(refreshDataSilently, {
    enabled: hasActiveRelease,
    intervalMs: 5000,
  });

  const filteredData = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    if (!q) return data;
    return data.filter((row) =>
      [row.name, row.workloadName, row.namespace, row.imageAfter, row.status]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [data, keyword]);

  const summary = useMemo(
    () => summarizeTaskStatuses('release', data.map((item) => item.status)),
    [data],
  );
  const pageScopeSuffix = data.length < total ? t('business.k8s.release.hero.onPageSuffix') : '';
  const heroMetrics = useMemo(
    () => [
      { key: 'total', label: t('business.k8s.release.hero.total'), value: total },
      { key: 'success', label: `${t('business.k8s.release.hero.success')}${pageScopeSuffix}`, value: summary.succeeded },
      { key: 'failed', label: `${t('business.k8s.release.hero.failed')}${pageScopeSuffix}`, value: summary.failed },
      { key: 'pending', label: `${t(taskStatusLabelKey('pending'))}${pageScopeSuffix}`, value: summary.pending + summary.running },
      { key: 'unknown', label: `${t(taskStatusLabelKey('unknown'))}${pageScopeSuffix}`, value: summary.unknown },
    ],
    [pageScopeSuffix, summary, t, total],
  );

  const closeCreate = useCallback(() => {
    setVisible(false);
    setStep('form');
    setPreview(null);
    setPendingPayload(null);
    setStale(false);
    form.resetFields();
  }, [form]);

  const openRetry = useCallback((row: K8sReleaseRow) => {
    setStep('form');
    setPreview(null);
    setPendingPayload(null);
    setStale(false);
    form.setFieldsValue({
      name: `${row.name}-retry`,
      clusterId: row.clusterId,
      namespace: row.namespace,
      workloadType: row.workloadType,
      workloadName: row.workloadName,
      containerName: row.containerName,
      image: row.imageAfter,
    });
    setVisible(true);
  }, [form]);

  // Step 1: observe the live workload and show the intent that would be applied.
  const handlePreview = useCallback(async () => {
    setPreviewLoading(true);
    setStale(false);
    try {
      const values = (await form.validate()) as K8sReleasePayload;
      const payload: K8sReleasePayload = { ...values };
      const observed = await previewK8sRelease(payload);
      setPendingPayload(payload);
      setPreview(observed);
      setStep('preview');
    } catch {
      Message.error(t('business.k8s.release.preview.failed'));
    } finally {
      setPreviewLoading(false);
    }
  }, [form, t]);

  // Step 2: apply exactly the previewed intent.
  const handleConfirm = useCallback(async () => {
    if (!pendingPayload || !preview) return;
    setSubmitting(true);
    try {
      await createK8sRelease({ ...pendingPayload, expectedPreviewHash: preview.previewHash });
      Message.success(t('common.createSuccess'));
      closeCreate();
      await loadData(query);
    } catch (requestError) {
      const status = (requestError as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        setStale(true);
        Message.error(t('business.k8s.release.preview.stale'));
      } else {
        Message.error(t('business.k8s.release.preview.failed'));
      }
    } finally {
      setSubmitting(false);
    }
  }, [closeCreate, loadData, pendingPayload, preview, query, t]);

  const handleReconcileDetail = useCallback(
    async (row: K8sReleaseRow) => {
      const next = await reconcileK8sRelease(row.id);
      setDetail(next);
      Message.success(t('business.k8s.release.rollout.reconcileSuccess'));
      await loadData(query);
    },
    [loadData, query, t],
  );

  const columns = useMemo<ColumnProps<K8sReleaseRow>[]>(
    () => [
      { title: t('business.k8s.release.field.name'), dataIndex: 'name', width: 180 },
      { title: t('business.k8s.release.field.namespace'), dataIndex: 'namespace', width: 140 },
      { title: t('business.k8s.release.field.workload'), dataIndex: 'workloadName', width: 180 },
      {
        title: t('business.k8s.release.field.imageBefore'),
        dataIndex: 'imageBefore',
        width: 220,
        render: (_: unknown, row) => row.imageBefore || '-',
      },
      {
        title: t('business.k8s.release.field.imageAfter'),
        dataIndex: 'imageAfter',
        width: 220,
        render: (_: unknown, row) => <Tag color="arcoblue">{row.imageAfter}</Tag>,
      },
      {
        title: t('business.k8s.release.field.status'),
        dataIndex: 'status',
        width: 150,
        render: (_: unknown, row) => {
          const kind = resolveTaskStatusKind('release', row.status);
          return (
            <Space direction="vertical" size={2}>
              <Tag color={taskStatusTone(kind)}>
                {t(`business.k8s.release.status.${row.status}`)}
              </Tag>
              <Progress
                percent={releaseProgressPercent(kind)}
                size="small"
                showText={false}
                status={releaseProgressStatus(kind)}
              />
            </Space>
          );
        },
      },
      { title: t('business.k8s.release.field.createdAt'), dataIndex: 'createdAt', width: 180 },
      {
        title: t('common.action'),
        width: 240,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space className="system-list__actions">
            <Button type="text" size="small" icon={<IconEye />} onClick={() => setDetail(row)}>
              {t('business.k8s.release.action.detail')}
            </Button>
            {canCreate && canRetryFromStatus('release', row.status) ? (
              <Button type="text" size="small" onClick={() => openRetry(row)}>
                {t('common.retry')}
              </Button>
            ) : null}
            {canRollback && row.status === 'succeeded' && row.imageBefore ? (
              <Popconfirm
                title={t('business.k8s.release.rollbackConfirm')}
                onOk={async () => {
                  await rollbackK8sRelease(row.id);
                  Message.success(t('business.k8s.release.rollbackSuccess'));
                  await loadData(query);
                }}
              >
                <Button type="text" size="small" icon={<IconUndo />}>
                  {t('business.k8s.release.rollback')}
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        ),
      },
    ],
    [canCreate, canRollback, loadData, openRetry, query, t],
  );

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          title={t('operations.k8s.release.menu')}
          description={t('business.k8s.release.hero.title')}
          metrics={heroMetrics}
        />
        <K8sContextBar
          clusterId={query.clusterId}
          namespace={query.namespace ?? ''}
          allowClearCluster
          onClustersLoaded={setClusters}
          onClusterChange={(clusterId) => setQuery((current) => ({ ...current, clusterId, page: 1 }))}
          onNamespaceChange={(namespace) => setQuery((current) => ({ ...current, namespace: namespace || undefined, page: 1 }))}
        />
        <Card className="page-panel system-list__table-card">
          <Tabs activeTab={activeTab} onChange={(key) => setActiveTab(key as 'releases' | 'helm')}>
            <Tabs.TabPane key="releases" title={t('operations.k8s.release.menu')}>
              <SearchToolbar
                keyword={keyword}
                keywordPlaceholder={t('business.k8s.release.field.namePlaceholder')}
                onKeywordChange={setKeyword}
                hasActiveFilters={Boolean(keyword)}
                onClearAll={() => setKeyword('')}
                extra={
                  canCreate ? (
                    <ListHeaderActions
                      primary={
                        <Button type="primary" icon={<IconPlus />} onClick={() => setVisible(true)}>
                          {t('business.k8s.release.create')}
                        </Button>
                      }
                    />
                  ) : undefined
                }
              />
              <ReleaseTablePanel
                loading={loading}
                error={error}
                hasAnyData={data.length > 0}
                filteredData={filteredData}
                columns={columns}
                page={query.page || 1}
                pageSize={query.pageSize || 20}
                total={total}
                onRetry={() => void loadData(query)}
                onPageChange={(page, pageSize) => {
                  const nextQuery = { ...query, page, pageSize };
                  setQuery(nextQuery);
                  void loadData(nextQuery);
                }}
              />
            </Tabs.TabPane>
            <Tabs.TabPane key="helm" title={t('business.k8s.helm.tabTitle')}>
              <HelmPanel
                clusterId={query.clusterId}
                namespace={query.namespace}
                canManage={canCreate}
              />
            </Tabs.TabPane>
          </Tabs>
        </Card>
      </Space>

      <ReleaseCreateModal
        visible={visible}
        step={step}
        form={form}
        clusters={clusters}
        preview={preview}
        previewLoading={previewLoading}
        stale={stale}
        submitting={submitting}
        onClose={closeCreate}
        onBackToForm={() => setStep('form')}
        onPreview={() => void handlePreview()}
        onConfirm={() => void handleConfirm()}
      />

      <ReleaseDetailDrawer
        detail={detail}
        canReconcile={canReconcile}
        onClose={() => setDetail(null)}
        onReconcile={handleReconcileDetail}
      />
    </PageContainer>
  );
}
