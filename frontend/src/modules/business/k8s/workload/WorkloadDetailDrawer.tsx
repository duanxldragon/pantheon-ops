import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Descriptions,
  Message,
  Select,
  Space,
  Tabs,
  Tag,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconRefresh, IconSave } from '@arco-design/web-react/icon';
import { AppDrawer, AppTable, PageEmpty, PageLoading } from '../../../../components';
import CodeEditor from '../../../../components/operational/CodeEditor';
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

export interface WorkloadDetailDrawerProps {
  readonly clusterId: number | undefined;
  readonly workload: K8sWorkloadRow | null;
  readonly canEditYaml?: boolean;
  readonly initialTab?: 'overview' | 'logs' | 'yaml';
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
  const [activeTab, setActiveTab] = useState<'overview' | 'logs' | 'yaml'>(initialTab);
  const [pods, setPods] = useState<K8sPodRow[]>([]);
  const [podsLoading, setPodsLoading] = useState(false);
  const [events, setEvents] = useState<K8sEventRow[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [selectedPod, setSelectedPod] = useState('');

  const [yamlText, setYamlText] = useState('');
  const [yamlRv, setYamlRv] = useState('');
  const [yamlLoading, setYamlLoading] = useState(false);
  const [yamlSaving, setYamlSaving] = useState(false);
  const [yamlError, setYamlError] = useState<string | null>(null);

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
      const [podResp, eventResp] = await Promise.all([
        getK8sWorkloadPods(clusterId, workload.namespace, workload.kind.toLowerCase(), workload.name, 100),
        getK8sWorkloadEvents(clusterId, workload.namespace, workload.kind.toLowerCase(), workload.name),
      ]);
      setPods(podResp.items ?? []);
      setEvents(eventResp.items ?? []);
      if (podResp.items?.length) {
        setSelectedPod((prev) =>
          podResp.items.some((item) => item.name === prev) ? prev : podResp.items[0].name,
        );
      } else {
        setSelectedPod('');
      }
    } catch {
      setPods([]);
      setEvents([]);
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
      setYamlText(resp.yaml ?? '');
      setYamlRv(resp.resourceVersion ?? '');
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
      setYamlText('');
      setYamlRv('');
      setYamlError(null);
    });
    return () => {
      active = false;
    };
  }, [workload]);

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
      setYamlText(updated.yaml ?? yamlText);
      setYamlRv(updated.resourceVersion ?? yamlRv);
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
      { title: t('business.k8s.workload.pod.restarts'), dataIndex: 'restarts', width: 90 },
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
      { title: t('business.k8s.workload.event.message'), dataIndex: 'message' },
      { title: t('business.k8s.workload.event.count'), dataIndex: 'count', width: 70 },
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
        <Tabs activeTab={activeTab} onChange={(key) => setActiveTab(key as 'overview' | 'logs' | 'yaml')}>
          <Tabs.TabPane key="overview" title={t('business.k8s.workload.detail.tabOverview')}>
            <Space direction="vertical" size={16} style={{ width: '100%' }}>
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

              <Space style={{ justifyContent: 'space-between', width: '100%' }}>
                <strong>{t('business.k8s.workload.pods')}</strong>
                <Button size="mini" icon={<IconRefresh />} onClick={() => void loadOverview()}>
                  {t('common.refresh')}
                </Button>
              </Space>
              {podsLoading ? <PageLoading /> : null}
              {!podsLoading && pods.length === 0 ? (
                <PageEmpty description={t('business.k8s.workload.podsEmpty')} />
              ) : null}
              {!podsLoading && pods.length > 0 ? (
                <AppTable rowKey="name" columns={podColumns} data={pods} pagination={false} scroll={{ x: 'max-content' }} />
              ) : null}

              <strong>{t('business.k8s.workload.events')}</strong>
              {eventsLoading ? <PageLoading /> : null}
              {!eventsLoading && events.length === 0 ? (
                <PageEmpty description={t('business.k8s.workload.eventsEmpty')} />
              ) : null}
              {!eventsLoading && events.length > 0 ? (
                <AppTable
                  rowKey={(row) => `${row.object}/${row.lastSeen}/${row.reason}/${row.message}`}
                  columns={eventColumns}
                  data={events}
                  pagination={false}
                  scroll={{ x: 'max-content' }}
                />
              ) : null}
            </Space>
          </Tabs.TabPane>

          <Tabs.TabPane key="logs" title={t('business.k8s.workload.detail.tabLogs')}>
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <Space>
                <span>{t('business.k8s.workload.pod.name')}</span>
                <Select
                  value={selectedPod || undefined}
                  placeholder={t('business.k8s.workload.detail.selectPod')}
                  onChange={(value) => setSelectedPod(String(value ?? ''))}
                  style={{ width: 280 }}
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
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <Space style={{ justifyContent: 'space-between', width: '100%' }}>
                <Space>
                  {yamlRv ? <Tag color="arcoblue">{`RV: ${yamlRv}`}</Tag> : null}
                </Space>
                <Space>
                  <Button size="small" icon={<IconRefresh />} loading={yamlLoading} onClick={() => void loadYaml()}>
                    {t('common.refresh')}
                  </Button>
                  {canEditYaml ? (
                    <Button
                      type="primary"
                      size="small"
                      icon={<IconSave />}
                      loading={yamlSaving}
                      disabled={yamlLoading || !yamlText.trim()}
                      onClick={() => void handleSaveYaml()}
                    >
                      {t('common.save')}
                    </Button>
                  ) : null}
                </Space>
              </Space>
              {yamlError ? <Alert type="error" content={yamlError} /> : null}
              {yamlLoading ? (
                <PageLoading />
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
