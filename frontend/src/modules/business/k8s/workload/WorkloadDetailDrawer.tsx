import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
import { IconRefresh, IconSave } from '@arco-design/web-react/icon';
import { AppDrawer, AppTable, PageEmpty, PageLoading } from '../../../../components';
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
import '../../shared/ops-shared.css';

export type WorkloadDetailTab = 'overview' | 'pods' | 'events' | 'logs' | 'yaml';

function isPodAbnormal(pod: K8sPodRow): boolean {
  return (pod.status !== 'Running' && pod.status !== 'Succeeded') || (pod.restarts ?? 0) > 0;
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
  const [activeTab, setActiveTab] = useState<WorkloadDetailTab>(initialTab);
  const [pods, setPods] = useState<K8sPodRow[]>([]);
  const [podsLoading, setPodsLoading] = useState(false);
  const [events, setEvents] = useState<K8sEventRow[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [selectedPod, setSelectedPod] = useState('');

  const [yamlOriginal, setYamlOriginal] = useState('');
  const [yamlText, setYamlText] = useState('');
  const [yamlRv, setYamlRv] = useState('');
  const [yamlLoading, setYamlLoading] = useState(false);
  const [yamlSaving, setYamlSaving] = useState(false);
  const [yamlError, setYamlError] = useState<string | null>(null);
  const [yamlDiffPreview, setYamlDiffPreview] = useState(false);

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
      const [podResult, eventResult] = await Promise.allSettled([
        getK8sWorkloadPods(clusterId, workload.namespace, workload.kind.toLowerCase(), workload.name, 100),
        getK8sWorkloadEvents(clusterId, workload.namespace, workload.kind.toLowerCase(), workload.name),
      ]);
      const podItems = podResult.status === 'fulfilled' ? (podResult.value.items ?? []) : [];
      const eventItems = eventResult.status === 'fulfilled' ? (eventResult.value.items ?? []) : [];
      setPods(podItems);
      setEvents(eventItems);
      if (podItems.length > 0) {
        const preferredPod = podItems.find(isPodAbnormal) ?? podItems[0];
        setSelectedPod((prev) =>
          podItems.some((item) => item.name === prev) ? prev : preferredPod.name,
        );
      } else {
        setSelectedPod('');
      }
    } finally {
      setPodsLoading(false);
      setEventsLoading(false);
    }
  }, [clusterId, workload]);

  const loadYaml = useCallback(async () => {
    if (!clusterId || !workload) return;
    setYamlLoading(true);
    setYamlError(null);
    try {
      const resp = await getK8sWorkloadYAML(clusterId, workload.namespace, workload.kind.toLowerCase(), workload.name);
      const nextYaml = resp.yaml ?? '';
      setYamlOriginal(nextYaml);
      setYamlText(nextYaml);
      setYamlRv(resp.resourceVersion ?? '');
      setYamlDiffPreview(false);
    } catch {
      setYamlError(t('business.k8s.workload.yamlLoadFailed'));
    } finally {
      setYamlLoading(false);
    }
  }, [clusterId, t, workload]);

  useEffect(() => {
    if (!workload || !clusterId) return;
    queueMicrotask(() => {
      void loadOverview();
    });
  }, [clusterId, loadOverview, workload]);

  useEffect(() => {
    if (activeTab === 'yaml' && workload && clusterId && !yamlText && !yamlLoading) {
      queueMicrotask(() => {
        void loadYaml();
      });
    }
  }, [activeTab, clusterId, loadYaml, workload, yamlLoading, yamlText]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setSelectedPod('');
      setPods([]);
      setEvents([]);
      setYamlOriginal('');
      setYamlText('');
      setYamlRv('');
      setYamlError(null);
      setYamlDiffPreview(false);
    });
    return () => {
      active = false;
    };
  }, [workload]);

  const abnormalPods = useMemo(() => pods.filter(isPodAbnormal), [pods]);
  const warningEvents = useMemo(
    () => events.filter((ev) => ev.type === 'Warning'),
    [events],
  );
  const workloadHasAnomaly = useMemo(() => {
    if (!workload) return false;
    const workloadSelfAbnormal =
      !(workload.status === 'scaled_down' && workload.replicas === 0) &&
      (workload.status !== 'ready' ||
        (workload.replicas > 0 && workload.readyReplicas < workload.replicas));
    return workloadSelfAbnormal || abnormalPods.length > 0 || warningEvents.length > 0;
  }, [abnormalPods.length, warningEvents.length, workload]);

  const yamlModified = yamlText !== yamlOriginal;

  const handleSaveYaml = useCallback(async () => {
    if (!clusterId || !workload) return;
    setYamlSaving(true);
    setYamlError(null);
    try {
      const updated = await updateK8sWorkloadYAML(
        clusterId,
        workload.namespace,
        workload.kind.toLowerCase(),
        workload.name,
        { yaml: yamlText, resourceVersion: yamlRv || undefined },
      );
      const nextYaml = updated.yaml ?? yamlText;
      setYamlOriginal(nextYaml);
      setYamlText(nextYaml);
      setYamlRv(updated.resourceVersion ?? yamlRv);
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
      { title: t('business.k8s.workload.pod.node'), dataIndex: 'nodeName', width: 160 },
      {
        title: t('business.k8s.workload.pod.restarts'),
        dataIndex: 'restarts',
        width: 90,
        render: (_: unknown, row) =>
          row.restarts > 0 ? (
            <Tag color="orange" size="small">
              {row.restarts}
            </Tag>
          ) : (
            row.restarts
          ),
      },
      {
        title: t('common.action'),
        width: 100,
        render: (_: unknown, row) => (
          <Button
            type="text"
            size="small"
            onClick={() => {
              setSelectedPod(row.name);
              setActiveTab('logs');
            }}
          >
            {t('business.k8s.workload.log.view')}
          </Button>
        ),
      },
    ],
    [t],
  );

  return (
    <AppDrawer
      visible={Boolean(workload)}
      title={workload ? `${workload.kind}: ${workload.namespace}/${workload.name}` : ''}
      onCancel={onClose}
      size="xl"
      footer={null}
    >
      {workload ? (
        <Tabs destroyOnHide activeTab={activeTab} onChange={(key) => setActiveTab(key as WorkloadDetailTab)}>
          <Tabs.TabPane key="overview" title={t('business.k8s.workload.detail.tabOverview')}>
            <Space direction="vertical" size={16} className="ops-full-width">
              {workloadHasAnomaly ? (
                <section
                  role="region"
                  aria-label={t('business.k8s.workload.triage.title')}
                >
                  <Alert
                    type={
                      workload.status === 'degraded' ||
                      abnormalPods.some((p) => p.status !== 'Running' && p.status !== 'Succeeded')
                        ? 'error'
                        : 'warning'
                    }
                    title={t('business.k8s.workload.triage.title')}
                    content={
                      <Space direction="vertical" size={8} className="ops-full-width">
                        <Space size={8} wrap>
                          <Tag color={workload.readyReplicas < workload.replicas ? 'orange' : 'green'} size="small">
                            {`${t('business.k8s.workload.field.replicas')}: ${workload.readyReplicas}/${workload.replicas}`}
                          </Tag>
                          <Tag color={abnormalPods.length > 0 ? 'red' : 'gray'} size="small">
                            {t('business.k8s.workload.triage.abnormalPods', { count: abnormalPods.length })}
                          </Tag>
                          <Tag color={warningEvents.length > 0 ? 'orange' : 'gray'} size="small">
                            {t('business.k8s.workload.triage.warningEvents', { count: warningEvents.length })}
                          </Tag>
                        </Space>
                        {abnormalPods[0] ? (
                          <Typography.Text className="ops-text-caption">
                            {`${t('business.k8s.workload.triage.focusPod')}: ${abnormalPods[0].name} (${abnormalPods[0].status}, ${t('business.k8s.workload.pod.restarts')}: ${abnormalPods[0].restarts})`}
                          </Typography.Text>
                        ) : null}
                        {warningEvents[0] ? (
                          <Typography.Text className="ops-text-caption">
                            {`[${warningEvents[0].reason}] ${warningEvents[0].message}`}
                          </Typography.Text>
                        ) : null}
                        <Space size={8} wrap>
                          {warningEvents.length > 0 ? (
                            <Button
                              size="mini"
                              onClick={() => setActiveTab('events')}
                            >
                              {t('business.k8s.workload.triage.openWarningEvents', {
                                count: warningEvents.length,
                              })}
                            </Button>
                          ) : null}
                          {(abnormalPods[0] ?? pods[0]) ? (
                            <Button
                              size="mini"
                              type="primary"
                              onClick={() => {
                                const targetPod = abnormalPods[0] ?? pods[0];
                                if (targetPod) {
                                  setSelectedPod(targetPod.name);
                                  setActiveTab('logs');
                                }
                              }}
                            >
                              {t('business.k8s.workload.triage.openAbnormalPodLogs')}
                            </Button>
                          ) : null}
                        </Space>
                      </Space>
                    }
                  />
                </section>
              ) : null}
              <Descriptions
                column={2}
                data={[
                  { label: t('business.k8s.workload.field.kind'), value: workload.kind },
                  { label: t('business.k8s.workload.field.namespace'), value: workload.namespace },
                  { label: t('business.k8s.workload.field.replicas'), value: `${workload.readyReplicas}/${workload.replicas}` },
                  {
                    label: t('business.k8s.workload.field.status'),
                    value: (
                      <Tag color={workload.status === 'ready' ? 'green' : 'orange'}>
                        {t(`business.k8s.workload.status.${workload.status}`)}
                      </Tag>
                    ),
                  },
                  {
                    label: t('business.k8s.workload.field.images'),
                    value: (
                      <Space size={4} wrap>
                        {(workload.images ?? []).map((img) => (
                          <Tag key={img} color="gray">{img}</Tag>
                        ))}
                      </Space>
                    ),
                  },
                  { label: t('business.k8s.workload.field.age'), value: workload.age || '-' },
                ]}
              />
              <Space>
                <Button size="small" onClick={() => setActiveTab('pods')}>
                  {`${t('business.k8s.workload.pods')} (${pods.length})`}
                </Button>
                <Button size="small" onClick={() => setActiveTab('events')}>
                  {`${t('business.k8s.workload.events')} (${events.length})`}
                </Button>
                <Button size="small" onClick={() => setActiveTab('logs')}>
                  {t('business.k8s.workload.detail.tabLogs')}
                </Button>
                <Button size="small" onClick={() => setActiveTab('yaml')}>
                  {t('business.k8s.workload.detail.tabYaml')}
                </Button>
              </Space>
            </Space>
          </Tabs.TabPane>

          <Tabs.TabPane key="pods" title={`${t('business.k8s.workload.pods')} (${pods.length})`}>
            <Space direction="vertical" size={12} className="ops-full-width">
              <Space>
                <Button size="mini" icon={<IconRefresh />} onClick={() => void loadOverview()}>
                  {t('common.refresh')}
                </Button>
              </Space>
              {podsLoading ? <PageLoading /> : null}
              {!podsLoading && pods.length === 0 ? (
                <PageEmpty description={t('business.k8s.workload.podsEmpty')} />
              ) : null}
              {!podsLoading && pods.length > 0 ? (
                <AppTable className="system-list__table" rowKey="name" columns={podColumns} data={pods} pagination={false} scroll={{ x: 'max-content' }} />
              ) : null}
            </Space>
          </Tabs.TabPane>

          <Tabs.TabPane key="events" title={`${t('business.k8s.workload.events')} (${events.length})`}>
            <Space direction="vertical" size={12} className="ops-full-width">
              <Space>
                <Button size="mini" icon={<IconRefresh />} onClick={() => void loadOverview()}>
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
                          <Tag color={ev.type === 'Warning' ? 'red' : 'green'} size="small">
                            {ev.type || 'Normal'}
                          </Tag>
                          <Typography.Text className="ops-text-strong">{ev.reason}</Typography.Text>
                          {ev.object ? <Tag size="small" color="gray">{ev.object}</Tag> : null}
                          {ev.count > 1 ? <Tag size="small">{`x${ev.count}`}</Tag> : null}
                        </Space>
                        <Typography.Text type="secondary">{ev.message}</Typography.Text>
                      </Space>
                    </Timeline.Item>
                  ))}
                </Timeline>
              ) : null}
            </Space>
          </Tabs.TabPane>

          <Tabs.TabPane key="logs" title={t('business.k8s.workload.detail.tabLogs')}>
            <Space direction="vertical" size={12} className="ops-full-width">
              <Space>
                <span>{t('business.k8s.workload.pod.name')}</span>
                <Select
                  value={selectedPod || undefined}
                  placeholder={t('business.k8s.workload.detail.selectPod')}
                  onChange={(value) => setSelectedPod(String(value ?? ''))}
                  className="ops-select-lg"
                >
                  {pods.map((pod) => (
                    <Select.Option key={pod.name} value={pod.name}>
                      {`${pod.name} (${pod.status})`}
                    </Select.Option>
                  ))}
                </Select>
              </Space>
              {clusterId && selectedPod ? (
                <PodLogViewer
                  clusterId={clusterId}
                  namespace={workload.namespace}
                  podName={selectedPod}
                />
              ) : (
                <PageEmpty description={t('business.k8s.workload.podsEmpty')} />
              )}
            </Space>
          </Tabs.TabPane>

          <Tabs.TabPane key="yaml" title={t('business.k8s.workload.detail.tabYaml')}>
            <Space direction="vertical" size={12} className="ops-full-width">
              <Space wrap>
                {yamlRv ? <Tag color="arcoblue">{`RV: ${yamlRv}`}</Tag> : null}
                {yamlModified ? <Tag color="orange">{t('common.edit')}</Tag> : null}
                <Button size="small" icon={<IconRefresh />} loading={yamlLoading} onClick={() => void loadYaml()}>
                  {t('common.refresh')}
                </Button>
                {canEditYaml && yamlModified ? (
                  <Space size={6}>
                    <Switch size="small" checked={yamlDiffPreview} onChange={setYamlDiffPreview} />
                    <Typography.Text className="ops-text-caption">Diff</Typography.Text>
                  </Space>
                ) : null}
                {canEditYaml ? (
                  <Button
                    type="primary"
                    size="small"
                    icon={<IconSave />}
                    loading={yamlSaving}
                    disabled={yamlLoading || !yamlText.trim() || !yamlModified}
                    onClick={() => void handleSaveYaml()}
                  >
                    {t('common.save')}
                  </Button>
                ) : null}
              </Space>
              {yamlError ? <Alert type="error" content={yamlError} /> : null}
              {yamlLoading ? (
                <PageLoading />
              ) : yamlDiffPreview ? (
                <CodeDiffViewer
                  original={yamlOriginal}
                  modified={yamlText}
                  language="yaml"
                  height={460}
                />
              ) : (
                <CodeEditor
                  language="yaml"
                  value={yamlText}
                  onChange={setYamlText}
                  readOnly={!canEditYaml}
                  height={460}
                  showCopy
                  validate
                  ariaLabel={t('business.k8s.workload.detail.tabYaml')}
                />
              )}
            </Space>
          </Tabs.TabPane>
        </Tabs>
      ) : null}
    </AppDrawer>
  );
}
