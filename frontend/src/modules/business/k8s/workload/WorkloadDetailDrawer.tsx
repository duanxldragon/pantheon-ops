import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  Descriptions,
  Message,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Timeline,
  Typography,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconLaunch, IconRefresh, IconSave } from '@arco-design/web-react/icon';
import { AppDrawer, AppTable, PageEmpty, PageLoading, Status } from '../../../../components';
import CodeEditor from '../../../../components/operational/CodeEditor';
import CodeDiffViewer from '../../../../components/operational/CodeDiffViewer';
import {
  getK8sWorkloadEvents,
  getK8sWorkloadPods,
  getK8sWorkloadYAML,
  updateK8sWorkloadYAML,
  type K8sEventRow,
  type K8sPodRow,
  type K8sWorkloadRow,
} from '../api';
import PodLogViewer from './PodLogViewer';
import { usePermission } from '../../../../hooks/usePermission';
import { buildK8sObservabilityLinks } from '../components/observabilityLinks';
import '../../shared/ops-shared.css';

export type WorkloadDetailTab = 'overview' | 'pods' | 'events' | 'logs' | 'yaml';

type TranslateFn = TFunction;

function isPodAbnormal(pod: K8sPodRow): boolean {
  return (pod.status !== 'Running' && pod.status !== 'Succeeded') || (pod.restarts ?? 0) > 0;
}

async function fetchWorkloadOverviewSafe(
  clusterId: number,
  workload: K8sWorkloadRow,
): Promise<{ podItems: K8sPodRow[]; eventItems: K8sEventRow[] }> {
  const kind = workload.kind.toLowerCase();
  const [podResult, eventResult] = await Promise.allSettled([
    getK8sWorkloadPods(clusterId, workload.namespace, kind, workload.name, 100),
    getK8sWorkloadEvents(clusterId, workload.namespace, kind, workload.name),
  ]);
  return {
    podItems: podResult.status === 'fulfilled' ? (podResult.value.items ?? []) : [],
    eventItems: eventResult.status === 'fulfilled' ? (eventResult.value.items ?? []) : [],
  };
}

function chooseSelectedPodName(prev: string, podItems: K8sPodRow[]): string {
  if (podItems.length === 0) return '';
  if (podItems.some((item) => item.name === prev)) return prev;
  const preferredPod = podItems.find(isPodAbnormal) ?? podItems[0];
  return preferredPod.name;
}

function computeWorkloadHasAnomaly(
  workload: K8sWorkloadRow | null,
  abnormalPodCount: number,
  warningEventCount: number,
): boolean {
  if (!workload) return false;
  const isIntentionallyScaledZero = workload.status === 'scaled_down' && workload.replicas === 0;
  const hasReplicaShortfall = workload.replicas > 0 && workload.readyReplicas < workload.replicas;
  const workloadSelfAbnormal =
    !isIntentionallyScaledZero && (workload.status !== 'ready' || hasReplicaShortfall);
  return workloadSelfAbnormal || abnormalPodCount > 0 || warningEventCount > 0;
}

function buildWorkloadPodColumns(
  t: TranslateFn,
  onOpenPodLogs: (podName: string) => void,
): ColumnProps<K8sPodRow>[] {
  return [
    { title: t('business.k8s.workload.pod.name'), dataIndex: 'name', width: 220 },
    {
      title: t('business.k8s.workload.pod.status'),
      dataIndex: 'status',
      width: 110,
      render: (_: unknown, row) => (
        <Status
          status={row.status === 'Running' || row.status === 'Succeeded' ? 'success' : 'warning'}
          label={row.status}
          size="small"
        />
      ),
    },
    { title: t('business.k8s.workload.pod.node'), dataIndex: 'nodeName', width: 160 },
    {
      title: t('business.k8s.workload.pod.restarts'),
      dataIndex: 'restarts',
      width: 90,
      render: (_: unknown, row) =>
        row.restarts > 0 ? (
          <Status status="warning" label={row.restarts} size="small" />
        ) : (
          row.restarts
        ),
    },
    {
      title: t('common.action'),
      width: 100,
      render: (_: unknown, row) => (
        <Button type="text" size="small" onClick={() => onOpenPodLogs(row.name)}>
          {t('business.k8s.workload.log.view')}
        </Button>
      ),
    },
  ];
}

function WorkloadTriageSection({
  workload,
  pods,
  abnormalPods,
  warningEvents,
  onOpenWarningEvents,
  onOpenPodLogs,
}: Readonly<{
  workload: K8sWorkloadRow;
  pods: K8sPodRow[];
  abnormalPods: K8sPodRow[];
  warningEvents: K8sEventRow[];
  onOpenWarningEvents: () => void;
  onOpenPodLogs: (podName: string) => void;
}>) {
  const { t } = useTranslation();
  const hasNonRunningPod = abnormalPods.some(
    (p) => p.status !== 'Running' && p.status !== 'Succeeded',
  );
  const alertType = workload.status === 'degraded' || hasNonRunningPod ? 'error' : 'warning';
  const focusPod = abnormalPods[0];
  const firstWarning = warningEvents[0];
  const logTargetPod = focusPod ?? pods[0];

  return (
    <section aria-label={t('business.k8s.workload.triage.title')}>
      <Alert
        type={alertType}
        title={t('business.k8s.workload.triage.title')}
        content={
          <Space direction="vertical" size={8} className="ops-full-width">
            <Space size={8} wrap>
              <Status
                status={workload.readyReplicas < workload.replicas ? 'warning' : 'success'}
                label={`${t('business.k8s.workload.field.replicas')}: ${workload.readyReplicas}/${workload.replicas}`}
                size="small"
              />
              <Status
                status={abnormalPods.length > 0 ? 'error' : 'neutral'}
                label={t('business.k8s.workload.triage.abnormalPods', {
                  count: abnormalPods.length,
                })}
                size="small"
              />
              <Status
                status={warningEvents.length > 0 ? 'warning' : 'neutral'}
                label={t('business.k8s.workload.triage.warningEvents', {
                  count: warningEvents.length,
                })}
                size="small"
              />
            </Space>
            {focusPod ? (
              <Typography.Text className="ops-text-caption">
                {`${t('business.k8s.workload.triage.focusPod')}: ${focusPod.name} (${focusPod.status}, ${t('business.k8s.workload.pod.restarts')}: ${focusPod.restarts})`}
              </Typography.Text>
            ) : null}
            {firstWarning ? (
              <Typography.Text className="ops-text-caption">
                {`[${firstWarning.reason}] ${firstWarning.message}`}
              </Typography.Text>
            ) : null}
            <Space size={8} wrap>
              {warningEvents.length > 0 ? (
                <Button size="mini" onClick={onOpenWarningEvents}>
                  {t('business.k8s.workload.triage.openWarningEvents', {
                    count: warningEvents.length,
                  })}
                </Button>
              ) : null}
              {logTargetPod ? (
                <Button size="mini" type="primary" onClick={() => onOpenPodLogs(logTargetPod.name)}>
                  {t('business.k8s.workload.triage.openAbnormalPodLogs')}
                </Button>
              ) : null}
            </Space>
          </Space>
        }
      />
    </section>
  );
}

function WorkloadOverviewTabContent({
  workload,
  pods,
  events,
  abnormalPods,
  warningEvents,
  workloadHasAnomaly,
  onSelectTab,
  onOpenPodLogs,
}: Readonly<{
  workload: K8sWorkloadRow;
  pods: K8sPodRow[];
  events: K8sEventRow[];
  abnormalPods: K8sPodRow[];
  warningEvents: K8sEventRow[];
  workloadHasAnomaly: boolean;
  onSelectTab: (tab: WorkloadDetailTab) => void;
  onOpenPodLogs: (podName: string) => void;
}>) {
  const { t } = useTranslation();
  return (
    <Space direction="vertical" size={16} className="ops-full-width">
      {workloadHasAnomaly ? (
        <WorkloadTriageSection
          workload={workload}
          pods={pods}
          abnormalPods={abnormalPods}
          warningEvents={warningEvents}
          onOpenWarningEvents={() => onSelectTab('events')}
          onOpenPodLogs={onOpenPodLogs}
        />
      ) : null}
      <Descriptions
        column={2}
        data={[
          { label: t('business.k8s.workload.field.kind'), value: workload.kind },
          { label: t('business.k8s.workload.field.namespace'), value: workload.namespace },
          {
            label: t('business.k8s.workload.field.replicas'),
            value: `${workload.readyReplicas}/${workload.replicas}`,
          },
          {
            label: t('business.k8s.workload.field.status'),
            value: (
              <Status
                status={workload.status === 'ready' ? 'success' : 'warning'}
                label={t(`business.k8s.workload.status.${workload.status}`)}
                size="small"
              />
            ),
          },
          {
            label: t('business.k8s.workload.field.images'),
            value: (
              <Space size={4} wrap>
                {(workload.images ?? []).map((img) => (
                  <Tag key={img} color="gray">
                    {img}
                  </Tag>
                ))}
              </Space>
            ),
          },
          { label: t('business.k8s.workload.field.age'), value: workload.age || '-' },
        ]}
      />
      <Space>
        <Button size="small" onClick={() => onSelectTab('pods')}>
          {`${t('business.k8s.workload.pods')} (${pods.length})`}
        </Button>
        <Button size="small" onClick={() => onSelectTab('events')}>
          {`${t('business.k8s.workload.events')} (${events.length})`}
        </Button>
        <Button size="small" onClick={() => onSelectTab('logs')}>
          {t('business.k8s.workload.detail.tabLogs')}
        </Button>
        <Button size="small" onClick={() => onSelectTab('yaml')}>
          {t('business.k8s.workload.detail.tabYaml')}
        </Button>
      </Space>
    </Space>
  );
}

function WorkloadPodsTabContent({
  pods,
  podsLoading,
  podColumns,
  onRefresh,
}: Readonly<{
  pods: K8sPodRow[];
  podsLoading: boolean;
  podColumns: ColumnProps<K8sPodRow>[];
  onRefresh: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <Space direction="vertical" size={12} className="ops-full-width">
      <Space>
        <Button size="mini" icon={<IconRefresh />} onClick={onRefresh}>
          {t('common.refresh')}
        </Button>
      </Space>
      {podsLoading ? <PageLoading /> : null}
      {!podsLoading && pods.length === 0 ? (
        <PageEmpty description={t('business.k8s.workload.podsEmpty')} />
      ) : null}
      {!podsLoading && pods.length > 0 ? (
        <AppTable
          className="system-list__table"
          rowKey="name"
          columns={podColumns}
          data={pods}
          pagination={false}
          scroll={{ x: 'max-content' }}
        />
      ) : null}
    </Space>
  );
}

function WorkloadEventsTabContent({
  events,
  eventsLoading,
  onRefresh,
}: Readonly<{
  events: K8sEventRow[];
  eventsLoading: boolean;
  onRefresh: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <Space direction="vertical" size={12} className="ops-full-width">
      <Space>
        <Button size="mini" icon={<IconRefresh />} onClick={onRefresh}>
          {t('common.refresh')}
        </Button>
      </Space>
      {eventsLoading ? <PageLoading /> : null}
      {!eventsLoading && events.length === 0 ? (
        <PageEmpty description={t('business.k8s.workload.eventsEmpty')} />
      ) : null}
      {!eventsLoading && events.length > 0 ? (
        <Timeline>
          {events.map((ev, idx) => (
            <Timeline.Item
              key={`${ev.object}-${ev.reason}-${idx}`}
              dotColor={ev.type === 'Warning' ? 'red' : 'green'}
              label={ev.lastSeen || '-'}
            >
              <Space direction="vertical" size={2}>
                <Space size={6} wrap>
                  <Status
                    status={ev.type === 'Warning' ? 'error' : 'success'}
                    label={ev.type || 'Normal'}
                    size="small"
                  />
                  <Typography.Text className="ops-text-strong">{ev.reason}</Typography.Text>
                  {ev.object ? (
                    <Status
                      status="neutral"
                      label={ev.object}
                      variant="tag"
                      size="small"
                      showDot={false}
                    />
                  ) : null}
                  {ev.count > 1 ? <Tag size="small">{`x${ev.count}`}</Tag> : null}
                </Space>
                <Typography.Text type="secondary">{ev.message}</Typography.Text>
              </Space>
            </Timeline.Item>
          ))}
        </Timeline>
      ) : null}
    </Space>
  );
}

function PodObservabilityLogsButton({ namespace, pod }: { readonly namespace: string; readonly pod: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hasPerm } = usePermission();
  const links = useMemo(() => buildK8sObservabilityLinks({ namespace, pod }), [namespace, pod]);
  if (!hasPerm('business:observability:logs:view')) return null;
  return (
    <Button size="small" type="text" icon={<IconLaunch />} onClick={() => navigate(links.logsUrl)}>
      {t('business.k8s.observability.openLogs')}
    </Button>
  );
}

function WorkloadObservabilityActions({ workload }: { readonly workload: K8sWorkloadRow }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hasPerm } = usePermission();
  const links = useMemo(
    () => buildK8sObservabilityLinks({ namespace: workload.namespace, workload: workload.name }),
    [workload.namespace, workload.name],
  );
  const canViewMetrics = hasPerm('business:observability:metric_source:view');
  const canViewLogs = hasPerm('business:observability:logs:view');
  const canViewTraces = hasPerm('business:observability:traces:view');
  if (!canViewMetrics && !canViewLogs && !canViewTraces) return null;
  return (
    <Space wrap size={8} className="ops-observability-links">
      {canViewMetrics ? (
        <Button size="small" type="secondary" icon={<IconLaunch />} onClick={() => navigate(links.metricsUrl)}>
          {t('business.k8s.observability.openMetrics')}
        </Button>
      ) : null}
      {canViewLogs ? (
        <Button size="small" type="secondary" icon={<IconLaunch />} onClick={() => navigate(links.logsUrl)}>
          {t('business.k8s.observability.openLogs')}
        </Button>
      ) : null}
      {canViewTraces ? (
        <Button size="small" type="secondary" icon={<IconLaunch />} onClick={() => navigate(links.tracesUrl)}>
          {t('business.k8s.observability.openTraces')}
        </Button>
      ) : null}
    </Space>
  );
}

function WorkloadLogsTabContent({
  clusterId,
  namespace,
  pods,
  selectedPod,
  onSelectPod,
}: Readonly<{
  clusterId: number | undefined;
  namespace: string;
  pods: K8sPodRow[];
  selectedPod: string;
  onSelectPod: (podName: string) => void;
}>) {
  const { t } = useTranslation();
  const inRouter = useInRouterContext();
  return (
    <Space direction="vertical" size={12} className="ops-full-width">
      <Space>
        <span>{t('business.k8s.workload.pod.name')}</span>
        <Select
          value={selectedPod || undefined}
          placeholder={t('business.k8s.workload.detail.selectPod')}
          onChange={(value) => onSelectPod(String(value ?? ''))}
          className="ops-select-lg"
        >
          {pods.map((pod) => (
            <Select.Option key={pod.name} value={pod.name}>
              {`${pod.name} (${pod.status})`}
            </Select.Option>
          ))}
        </Select>
      </Space>
      {inRouter && namespace && selectedPod ? (
        <PodObservabilityLogsButton namespace={namespace} pod={selectedPod} />
      ) : null}
      {clusterId && selectedPod ? (
        <PodLogViewer clusterId={clusterId} namespace={namespace} podName={selectedPod} />
      ) : (
        <PageEmpty description={t('business.k8s.workload.podsEmpty')} />
      )}
    </Space>
  );
}

function WorkloadYamlEditorBody({
  yamlLoading,
  yamlDiffPreview,
  yamlOriginal,
  yamlText,
  canEditYaml,
  ariaLabel,
  onChangeYaml,
}: Readonly<{
  yamlLoading: boolean;
  yamlDiffPreview: boolean;
  yamlOriginal: string;
  yamlText: string;
  canEditYaml: boolean;
  ariaLabel: string;
  onChangeYaml: (value: string) => void;
}>) {
  if (yamlLoading) {
    return <PageLoading />;
  }
  if (yamlDiffPreview) {
    return (
      <CodeDiffViewer original={yamlOriginal} modified={yamlText} language="yaml" height={460} />
    );
  }
  return (
    <CodeEditor
      language="yaml"
      value={yamlText}
      onChange={onChangeYaml}
      readOnly={!canEditYaml}
      height={460}
      showCopy
      validate
      ariaLabel={ariaLabel}
    />
  );
}

function WorkloadYamlTabContent({
  canEditYaml,
  yamlOriginal,
  yamlText,
  yamlRv,
  yamlLoading,
  yamlSaving,
  yamlError,
  yamlDiffPreview,
  onChangeYaml,
  onToggleDiff,
  onRefresh,
  onSave,
}: Readonly<{
  canEditYaml: boolean;
  yamlOriginal: string;
  yamlText: string;
  yamlRv: string;
  yamlLoading: boolean;
  yamlSaving: boolean;
  yamlError: string | null;
  yamlDiffPreview: boolean;
  onChangeYaml: (value: string) => void;
  onToggleDiff: (checked: boolean) => void;
  onRefresh: () => void;
  onSave: () => void;
}>) {
  const { t } = useTranslation();
  const yamlModified = yamlText !== yamlOriginal;
  const saveDisabled = yamlLoading || !yamlText.trim() || !yamlModified;

  return (
    <Space direction="vertical" size={12} className="ops-full-width">
      <Space wrap>
        {yamlRv ? (
          <Status
            status="info"
            label={`RV: ${yamlRv}`}
            variant="tag"
            size="small"
            showDot={false}
          />
        ) : null}
        {yamlModified ? (
          <Status
            status="warning"
            label={t('common.edit')}
            variant="tag"
            size="small"
            showDot={false}
          />
        ) : null}
        <Button size="small" icon={<IconRefresh />} loading={yamlLoading} onClick={onRefresh}>
          {t('common.refresh')}
        </Button>
        {canEditYaml && yamlModified ? (
          <Space size={6}>
            <Switch size="small" checked={yamlDiffPreview} onChange={onToggleDiff} />
            <Typography.Text className="ops-text-caption">Diff</Typography.Text>
          </Space>
        ) : null}
        {canEditYaml ? (
          <Button
            type="primary"
            size="small"
            icon={<IconSave />}
            loading={yamlSaving}
            disabled={saveDisabled}
            onClick={onSave}
          >
            {t('common.save')}
          </Button>
        ) : null}
      </Space>
      {yamlError ? <Alert type="error" content={yamlError} /> : null}
      <WorkloadYamlEditorBody
        yamlLoading={yamlLoading}
        yamlDiffPreview={yamlDiffPreview}
        yamlOriginal={yamlOriginal}
        yamlText={yamlText}
        canEditYaml={canEditYaml}
        ariaLabel={t('business.k8s.workload.detail.tabYaml')}
        onChangeYaml={onChangeYaml}
      />
    </Space>
  );
}

function shouldAutoLoadWorkloadYaml(
  activeTab: WorkloadDetailTab,
  clusterId: number | undefined,
  workload: K8sWorkloadRow | null,
  yamlText: string,
  yamlLoading: boolean,
): boolean {
  return activeTab === 'yaml' && Boolean(workload && clusterId) && !yamlText && !yamlLoading;
}

function hasWorkloadTarget(
  clusterId: number | undefined,
  workload: K8sWorkloadRow | null,
): workload is K8sWorkloadRow {
  return Boolean(clusterId && workload);
}

async function fetchWorkloadYamlDoc(clusterId: number, workload: K8sWorkloadRow) {
  const resp = await getK8sWorkloadYAML(
    clusterId,
    workload.namespace,
    workload.kind.toLowerCase(),
    workload.name,
  );
  return {
    yaml: resp.yaml ?? '',
    resourceVersion: resp.resourceVersion ?? '',
  };
}

async function saveWorkloadYamlDoc(
  clusterId: number,
  workload: K8sWorkloadRow,
  yamlText: string,
  yamlRv: string,
) {
  const updated = await updateK8sWorkloadYAML(
    clusterId,
    workload.namespace,
    workload.kind.toLowerCase(),
    workload.name,
    { yaml: yamlText, resourceVersion: yamlRv || undefined },
  );
  return {
    yaml: updated.yaml ?? yamlText,
    resourceVersion: updated.resourceVersion ?? yamlRv,
  };
}

function useDeferredEffect(dep: unknown, callback: () => void) {
  const callbackRef = useRef(callback);
  useEffect(() => {
    callbackRef.current = callback;
  });
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) callbackRef.current();
    });
    return () => {
      active = false;
    };
  }, [dep]);
}

function useWorkloadYamlEditor(
  clusterId: number | undefined,
  workload: K8sWorkloadRow | null,
  activeTab: WorkloadDetailTab,
  onUpdated?: () => void,
) {
  const { t } = useTranslation();
  const [yamlOriginal, setYamlOriginal] = useState('');
  const [yamlText, setYamlText] = useState('');
  const [yamlRv, setYamlRv] = useState('');
  const [yamlLoading, setYamlLoading] = useState(false);
  const [yamlSaving, setYamlSaving] = useState(false);
  const [yamlError, setYamlError] = useState<string | null>(null);
  const [yamlDiffPreview, setYamlDiffPreview] = useState(false);

  const loadYaml = useCallback(async () => {
    if (!hasWorkloadTarget(clusterId, workload)) return;
    setYamlLoading(true);
    setYamlError(null);
    try {
      const doc = await fetchWorkloadYamlDoc(clusterId!, workload);
      setYamlOriginal(doc.yaml);
      setYamlText(doc.yaml);
      setYamlRv(doc.resourceVersion);
      setYamlDiffPreview(false);
    } catch {
      setYamlError(t('business.k8s.workload.yamlLoadFailed'));
    } finally {
      setYamlLoading(false);
    }
  }, [clusterId, t, workload]);

  useEffect(() => {
    if (!shouldAutoLoadWorkloadYaml(activeTab, clusterId, workload, yamlText, yamlLoading)) return;
    queueMicrotask(() => {
      void loadYaml();
    });
  }, [activeTab, clusterId, loadYaml, workload, yamlLoading, yamlText]);

  useDeferredEffect(workload, () => {
    setYamlOriginal('');
    setYamlText('');
    setYamlRv('');
    setYamlError(null);
    setYamlDiffPreview(false);
  });

  const handleSaveYaml = useCallback(async () => {
    if (!hasWorkloadTarget(clusterId, workload)) return;
    setYamlSaving(true);
    setYamlError(null);
    try {
      const saved = await saveWorkloadYamlDoc(clusterId!, workload, yamlText, yamlRv);
      setYamlOriginal(saved.yaml);
      setYamlText(saved.yaml);
      setYamlRv(saved.resourceVersion);
      setYamlDiffPreview(false);
      Message.success(t('business.k8s.workload.yamlSaveSuccess'));
      onUpdated?.();
    } catch {
      setYamlError(t('business.k8s.workload.yamlSaveFailed'));
      Message.error(t('business.k8s.workload.yamlSaveFailed'));
    } finally {
      setYamlSaving(false);
    }
  }, [clusterId, onUpdated, t, workload, yamlRv, yamlText]);

  return {
    yamlOriginal,
    yamlText,
    yamlRv,
    yamlLoading,
    yamlSaving,
    yamlError,
    yamlDiffPreview,
    setYamlText,
    setYamlDiffPreview,
    loadYaml,
    handleSaveYaml,
  };
}

export interface WorkloadDetailDrawerProps {
  readonly clusterId: number | undefined;
  readonly workload: K8sWorkloadRow | null;
  readonly canEditYaml?: boolean;
  readonly initialTab?: WorkloadDetailTab;
  readonly onClose: () => void;
  readonly onUpdated?: () => void;
}

export default function WorkloadDetailDrawer({
  clusterId,
  workload,
  canEditYaml = false,
  initialTab = 'overview',
  onClose,
  onUpdated,
}: WorkloadDetailDrawerProps) {
  const { t } = useTranslation();
  const inRouter = useInRouterContext();
  const [activeTab, setActiveTab] = useState<WorkloadDetailTab>(initialTab);
  const [pods, setPods] = useState<K8sPodRow[]>([]);
  const [podsLoading, setPodsLoading] = useState(false);
  const [events, setEvents] = useState<K8sEventRow[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [selectedPod, setSelectedPod] = useState('');
  const yamlEditor = useWorkloadYamlEditor(clusterId, workload, activeTab, onUpdated);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) setActiveTab(initialTab);
    });
    return () => {
      active = false;
    };
  }, [initialTab, workload]);

  const loadOverview = useCallback(async () => {
    if (!clusterId || !workload) return;
    setPodsLoading(true);
    setEventsLoading(true);
    try {
      const { podItems, eventItems } = await fetchWorkloadOverviewSafe(clusterId, workload);
      setPods(podItems);
      setEvents(eventItems);
      setSelectedPod((prev) => chooseSelectedPodName(prev, podItems));
    } finally {
      setPodsLoading(false);
      setEventsLoading(false);
    }
  }, [clusterId, workload]);

  useEffect(() => {
    if (!workload || !clusterId) return;
    queueMicrotask(() => {
      void loadOverview();
    });
  }, [clusterId, loadOverview, workload]);

  useDeferredEffect(workload, () => {
    setSelectedPod('');
    setPods([]);
    setEvents([]);
  });

  const abnormalPods = useMemo(() => pods.filter(isPodAbnormal), [pods]);
  const warningEvents = useMemo(() => events.filter((ev) => ev.type === 'Warning'), [events]);
  const workloadHasAnomaly = useMemo(
    () => computeWorkloadHasAnomaly(workload, abnormalPods.length, warningEvents.length),
    [abnormalPods.length, warningEvents.length, workload],
  );

  const openPodLogs = useCallback((podName: string) => {
    setSelectedPod(podName);
    setActiveTab('logs');
  }, []);

  const podColumns = useMemo<ColumnProps<K8sPodRow>[]>(
    () => buildWorkloadPodColumns(t, openPodLogs),
    [openPodLogs, t],
  );

  return (
    <AppDrawer
      visible={Boolean(workload)}
      title={workload ? `${workload.kind}: ${workload.namespace}/${workload.name}` : ''}
      onCancel={onClose}
      size="xl"
      footer={null}
    >
      {workload && inRouter ? <WorkloadObservabilityActions workload={workload} /> : null}
      {workload ? (
        <Tabs
          destroyOnHide
          activeTab={activeTab}
          onChange={(key) => setActiveTab(key as WorkloadDetailTab)}
        >
          <Tabs.TabPane key="overview" title={t('business.k8s.workload.detail.tabOverview')}>
            <WorkloadOverviewTabContent
              workload={workload}
              pods={pods}
              events={events}
              abnormalPods={abnormalPods}
              warningEvents={warningEvents}
              workloadHasAnomaly={workloadHasAnomaly}
              onSelectTab={setActiveTab}
              onOpenPodLogs={openPodLogs}
            />
          </Tabs.TabPane>

          <Tabs.TabPane key="pods" title={`${t('business.k8s.workload.pods')} (${pods.length})`}>
            <WorkloadPodsTabContent
              pods={pods}
              podsLoading={podsLoading}
              podColumns={podColumns}
              onRefresh={() => void loadOverview()}
            />
          </Tabs.TabPane>

          <Tabs.TabPane
            key="events"
            title={`${t('business.k8s.workload.events')} (${events.length})`}
          >
            <WorkloadEventsTabContent
              events={events}
              eventsLoading={eventsLoading}
              onRefresh={() => void loadOverview()}
            />
          </Tabs.TabPane>

          <Tabs.TabPane key="logs" title={t('business.k8s.workload.detail.tabLogs')}>
            <WorkloadLogsTabContent
              clusterId={clusterId}
              namespace={workload.namespace}
              pods={pods}
              selectedPod={selectedPod}
              onSelectPod={setSelectedPod}
            />
          </Tabs.TabPane>

          <Tabs.TabPane key="yaml" title={t('business.k8s.workload.detail.tabYaml')}>
            <WorkloadYamlTabContent
              canEditYaml={canEditYaml}
              yamlOriginal={yamlEditor.yamlOriginal}
              yamlText={yamlEditor.yamlText}
              yamlRv={yamlEditor.yamlRv}
              yamlLoading={yamlEditor.yamlLoading}
              yamlSaving={yamlEditor.yamlSaving}
              yamlError={yamlEditor.yamlError}
              yamlDiffPreview={yamlEditor.yamlDiffPreview}
              onChangeYaml={yamlEditor.setYamlText}
              onToggleDiff={yamlEditor.setYamlDiffPreview}
              onRefresh={() => void yamlEditor.loadYaml()}
              onSave={() => void yamlEditor.handleSaveYaml()}
            />
          </Tabs.TabPane>
        </Tabs>
      ) : null}
    </AppDrawer>
  );
}
