import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Input,
  Message,
  Popconfirm,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconLaunch, IconRefresh, IconSync, IconUndo } from '@arco-design/web-react/icon';
import { AppDrawer, AppTable, PageEmpty, PageLoading } from '../../../../components';
import CodeDiffViewer from '../../../../components/operational/CodeDiffViewer';
import { formatDateTime } from '../../../../core/format/dateTime';
import {
  getArgoCDApplicationDiff,
  getArgoCDResourceTree,
  getArgoCDSyncHistory,
  getArgoCDSyncStatus,
  rollbackArgoCDApplication,
  syncArgoCDApplication,
  type ArgoCDApplicationRow,
  type ArgoCDDiffItem,
  type ArgoCDResourceTreeNode,
  type ArgoCDSyncHistoryRow,
  type ArgoCDSyncStatusResp,
} from './api';

const key = (suffix: string) => `business.cicd.argocd.${suffix}`;

function statusTagColor(status?: string): string {
  const lower = (status ?? '').toLowerCase();
  if (lower === 'synced' || lower === 'healthy' || lower === 'succeeded') return 'green';
  if (lower === 'outofsync' || lower === 'degraded' || lower === 'suspended') return 'orange';
  if (lower === 'error' || lower === 'failed' || lower === 'missing') return 'red';
  if (lower === 'progressing' || lower === 'running') return 'arcoblue';
  return 'gray';
}

function prettyManifest(raw?: string): string {
  if (!raw) return '';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export interface ArgoCDAppDetailDrawerProps {
  readonly app: ArgoCDApplicationRow | null;
  readonly serverName?: string;
  readonly canManage?: boolean;
  readonly onClose: () => void;
  readonly onChanged?: () => void;
}

export default function ArgoCDAppDetailDrawer({
  app,
  serverName,
  canManage = false,
  onClose,
  onChanged,
}: ArgoCDAppDetailDrawerProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'overview' | 'tree' | 'diff' | 'history'>('overview');

  const [revision, setRevision] = useState('');
  const [prune, setPrune] = useState(false);
  const [dryRun, setDryRun] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<ArgoCDSyncStatusResp | null>(null);
  const pollRef = useRef<number | null>(null);

  const [treeNodes, setTreeNodes] = useState<ArgoCDResourceTreeNode[]>([]);
  const [treeLoading, setTreeLoading] = useState(false);

  const [diffItems, setDiffItems] = useState<ArgoCDDiffItem[]>([]);
  const [selectedDiffIdx, setSelectedDiffIdx] = useState(0);
  const [diffLoading, setDiffLoading] = useState(false);

  const [historyItems, setHistoryItems] = useState<ArgoCDSyncHistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => {
    stopPolling();
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setActiveTab('overview');
      setRevision(app?.sourceTargetRev ?? '');
      setPrune(false);
      setDryRun(false);
      setSyncStatus(null);
      setTreeNodes([]);
      setDiffItems([]);
      setSelectedDiffIdx(0);
      setHistoryItems([]);
    });
    return () => {
      active = false;
    };
  }, [app, stopPolling]);

  useEffect(() => () => stopPolling(), [stopPolling]);

  const loadTree = useCallback(async () => {
    if (!app) return;
    setTreeLoading(true);
    try {
      const res = await getArgoCDResourceTree(app.id);
      setTreeNodes(res.nodes ?? []);
    } catch {
      setTreeNodes([]);
    } finally {
      setTreeLoading(false);
    }
  }, [app]);

  const loadDiff = useCallback(async () => {
    if (!app) return;
    setDiffLoading(true);
    try {
      const res = await getArgoCDApplicationDiff(app.id);
      setDiffItems(res.items ?? []);
      setSelectedDiffIdx(0);
    } catch {
      setDiffItems([]);
    } finally {
      setDiffLoading(false);
    }
  }, [app]);

  const loadHistory = useCallback(async () => {
    if (!app) return;
    setHistoryLoading(true);
    try {
      const res = await getArgoCDSyncHistory(app.id);
      setHistoryItems(Array.isArray(res) ? res : []);
    } catch {
      setHistoryItems([]);
    } finally {
      setHistoryLoading(false);
    }
  }, [app]);

  const pollStatusOnce = useCallback(async (appId: number) => {
    try {
      const status = await getArgoCDSyncStatus(appId);
      setSyncStatus(status);
      const phase = (status.operationPhase ?? '').toLowerCase();
      if (phase && phase !== 'running' && phase !== 'progressing') {
        stopPolling();
        onChanged?.();
      }
    } catch {
      stopPolling();
    }
  }, [onChanged, stopPolling]);

  useEffect(() => {
    if (!app) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (activeTab === 'tree' && treeNodes.length === 0 && !treeLoading) {
        void loadTree();
      }
      if (activeTab === 'diff' && diffItems.length === 0 && !diffLoading) {
        void loadDiff();
      }
      if (activeTab === 'history' && historyItems.length === 0 && !historyLoading) {
        void loadHistory();
      }
    });
    return () => {
      active = false;
    };
  }, [activeTab, app, diffItems.length, diffLoading, historyItems.length, historyLoading, loadDiff, loadHistory, loadTree, treeLoading, treeNodes.length]);

  const handleSync = useCallback(async () => {
    if (!app) return;
    setSyncing(true);
    try {
      await syncArgoCDApplication(app.id, {
        revision: revision.trim() || undefined,
        prune,
        dryRun,
      });
      Message.success(t(key('syncAccepted')));
      await pollStatusOnce(app.id);
      if (!dryRun) {
        stopPolling();
        pollRef.current = window.setInterval(() => {
          void pollStatusOnce(app.id);
        }, 3000);
      }
      onChanged?.();
    } catch {
      Message.error(t(key('operationFailed')));
    } finally {
      setSyncing(false);
    }
  }, [app, dryRun, onChanged, pollStatusOnce, prune, revision, stopPolling, t]);

  const handleInlineRollback = useCallback(async (rev: string) => {
    if (!app) return;
    try {
      await rollbackArgoCDApplication(app.id, rev);
      Message.success(t(key('syncAccepted')));
      await loadHistory();
      onChanged?.();
    } catch {
      Message.error(t(key('operationFailed')));
    }
  }, [app, loadHistory, onChanged, t]);

  const treeColumns = useMemo<ColumnProps<ArgoCDResourceTreeNode>[]>(
    () => [
      {
        title: t(key('detail.kind')),
        dataIndex: 'kind',
        width: 150,
        render: (val: string, row) => (
          <Space size={4}>
            {row.parentRefs && row.parentRefs.length > 0 ? <span>↳</span> : null}
            <Tag color="arcoblue">{val}</Tag>
          </Space>
        ),
      },
      { title: t(key('field.name')), dataIndex: 'name', width: 220 },
      { title: t(key('field.destinationNamespace')), dataIndex: 'namespace', width: 150, render: (val?: string) => val || '-' },
      {
        title: t(key('field.health')),
        dataIndex: 'health',
        width: 130,
        render: (_: unknown, row) => {
          const st = row.health?.status || row.status || '-';
          return <Tag color={statusTagColor(st)}>{st}</Tag>;
        },
      },
      {
        title: t(key('field.status')),
        dataIndex: 'syncStatus',
        width: 120,
        render: (val?: string) => (val ? <Tag color={statusTagColor(val)}>{val}</Tag> : '-'),
      },
      {
        title: t('common.action'),
        width: 160,
        fixed: 'right',
        render: (_: unknown, row) => {
          const workloadKind = row.kind.toLowerCase();
          if (!['deployment', 'statefulset', 'daemonset'].includes(workloadKind)) {
            return null;
          }
          return (
            <Button
              type="text"
              size="small"
              icon={<IconLaunch />}
              onClick={() => {
                const params = new URLSearchParams();
                if (row.namespace) params.set('namespace', row.namespace);
                params.set('kind', workloadKind);
                params.set('keyword', row.name);
                navigate(`/business/k8s/workload?${params.toString()}`);
              }}
            >
              {t(key('detail.openK8sWorkload'))}
            </Button>
          );
        },
      },
    ],
    [navigate, t],
  );

  const historyColumns = useMemo<ColumnProps<ArgoCDSyncHistoryRow>[]>(
    () => [
      { title: t(key('field.revision')), dataIndex: 'revision', width: 160 },
      {
        title: t(key('field.status')),
        dataIndex: 'status',
        width: 110,
        render: (val: string) => <Tag color={statusTagColor(val)}>{val}</Tag>,
      },
      { title: t(key('field.message')), dataIndex: 'message', ellipsis: true, render: (v?: string) => v || '-' },
      {
        title: t(key('field.startedAt')),
        dataIndex: 'startedAt',
        width: 170,
        render: (val?: string) => (val ? formatDateTime(val) : '-'),
      },
      {
        title: t('common.action'),
        width: 160,
        fixed: 'right',
        render: (_: unknown, row) =>
          canManage && row.revision ? (
            <Popconfirm
              title={t(key('detail.rollbackRevisionConfirm'), { revision: row.revision })}
              onOk={() => void handleInlineRollback(row.revision)}
            >
              <Button type="text" size="small" icon={<IconUndo />}>
                {t(key('detail.rollbackToRevision'))}
              </Button>
            </Popconfirm>
          ) : null,
      },
    ],
    [canManage, handleInlineRollback, t],
  );

  const currentDiff = diffItems[selectedDiffIdx] ?? null;

  return (
    <AppDrawer
      visible={Boolean(app)}
      title={app ? `${app.name} (${app.project || 'default'})` : ''}
      onCancel={onClose}
      size="xl"
      footer={null}
    >
      {app ? (
        <Tabs activeTab={activeTab} onChange={(val) => setActiveTab(val as typeof activeTab)}>
          <Tabs.TabPane key="overview" title={t(key('detail.tabOverview'))}>
            <Space direction="vertical" size={16} style={{ width: '100%' }}>
              <Descriptions
                column={2}
                data={[
                  { label: t(key('field.name')), value: app.name },
                  { label: t(key('field.server')), value: serverName || `#${app.serverId}` },
                  { label: t(key('field.project')), value: app.project || 'default' },
                  { label: t(key('field.sourceRepoUrl')), value: app.sourceRepoUrl },
                  { label: t(key('field.sourcePath')), value: app.sourcePath || '-' },
                  { label: t(key('field.revision')), value: app.sourceTargetRev || 'HEAD' },
                  { label: t(key('field.destinationNamespace')), value: app.destinationNamespace || '-' },
                  {
                    label: t(key('field.status')),
                    value: <Tag color={statusTagColor(syncStatus?.syncStatus || app.syncStatus || app.status)}>{syncStatus?.syncStatus || app.syncStatus || app.status}</Tag>,
                  },
                  {
                    label: t(key('field.health')),
                    value: <Tag color={statusTagColor(syncStatus?.healthStatus || app.healthStatus)}>{syncStatus?.healthStatus || app.healthStatus || '-'}</Tag>,
                  },
                  {
                    label: t(key('field.lastSyncedAt')),
                    value: app.lastSyncedAt ? formatDateTime(app.lastSyncedAt) : '-',
                  },
                ]}
              />

              {syncStatus?.operationPhase ? (
                <Alert
                  type={syncStatus.operationPhase.toLowerCase() === 'failed' ? 'error' : 'info'}
                  title={`${t(key('detail.operationPhase'))}: ${syncStatus.operationPhase}`}
                  content={syncStatus.operationMessage || syncStatus.revision || '-'}
                />
              ) : null}

              {canManage ? (
                <Card size="small" title={t(key('detail.syncOptionsTitle'))}>
                  <Space direction="vertical" size={12} style={{ width: '100%' }}>
                    <Space wrap size={16}>
                      <Input
                        value={revision}
                        onChange={setRevision}
                        placeholder={t(key('field.revision'))}
                        style={{ width: 220 }}
                      />
                      <Space size={6}>
                        <span>{t(key('detail.prune'))}</span>
                        <Switch checked={prune} onChange={setPrune} />
                      </Space>
                      <Space size={6}>
                        <span>{t(key('detail.dryRun'))}</span>
                        <Switch checked={dryRun} onChange={setDryRun} />
                      </Space>
                      <Button type="primary" icon={<IconSync />} loading={syncing} onClick={() => void handleSync()}>
                        {t(key('action.sync'))}
                      </Button>
                    </Space>
                  </Space>
                </Card>
              ) : null}
            </Space>
          </Tabs.TabPane>

          <Tabs.TabPane key="tree" title={`${t(key('detail.tabResourceTree'))} (${treeNodes.length})`}>
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <Button size="small" icon={<IconRefresh />} loading={treeLoading} onClick={() => void loadTree()}>
                {t('common.refresh')}
              </Button>
              {treeLoading ? <PageLoading /> : null}
              {!treeLoading && treeNodes.length === 0 ? <PageEmpty description={t(key('detail.treeEmpty'))} /> : null}
              {!treeLoading && treeNodes.length > 0 ? (
                <AppTable
                  rowKey={(row) => row.uid || `${row.kind}/${row.namespace || ''}/${row.name}`}
                  columns={treeColumns}
                  data={treeNodes}
                  pagination={false}
                  scroll={{ x: 'max-content' }}
                />
              ) : null}
            </Space>
          </Tabs.TabPane>

          <Tabs.TabPane key="diff" title={`${t(key('detail.tabManifestDiff'))} (${diffItems.length})`}>
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <Space wrap>
                <Button size="small" icon={<IconRefresh />} loading={diffLoading} onClick={() => void loadDiff()}>
                  {t('common.refresh')}
                </Button>
                {diffItems.length > 0 ? (
                  <Select
                    value={selectedDiffIdx}
                    onChange={(val) => setSelectedDiffIdx(Number(val) || 0)}
                    style={{ width: 320 }}
                  >
                    {diffItems.map((item, idx) => (
                      <Select.Option key={`${item.kind}/${item.namespace || ''}/${item.name}`} value={idx}>
                        {`${item.kind}: ${item.namespace ? `${item.namespace}/` : ''}${item.name}`}
                      </Select.Option>
                    ))}
                  </Select>
                ) : null}
              </Space>
              {diffLoading ? <PageLoading /> : null}
              {!diffLoading && diffItems.length === 0 ? <PageEmpty description={t(key('detail.diffEmpty'))} /> : null}
              {!diffLoading && currentDiff ? (
                <CodeDiffViewer
                  title={`${currentDiff.kind} ${currentDiff.namespace ? `${currentDiff.namespace}/` : ''}${currentDiff.name}`}
                  original={prettyManifest(currentDiff.normalizedLiveState || currentDiff.liveState)}
                  modified={prettyManifest(currentDiff.predictedLiveState || currentDiff.targetState)}
                  language="json"
                  height={420}
                  labels={{
                    original: t(key('detail.liveState')),
                    modified: t(key('detail.desiredState')),
                  }}
                />
              ) : null}
            </Space>
          </Tabs.TabPane>

          <Tabs.TabPane key="history" title={`${t(key('detail.tabHistory'))} (${historyItems.length})`}>
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <Button size="small" icon={<IconRefresh />} loading={historyLoading} onClick={() => void loadHistory()}>
                {t('common.refresh')}
              </Button>
              {historyLoading ? <PageLoading /> : null}
              {!historyLoading && historyItems.length === 0 ? <PageEmpty description={t(key('historyEmpty'))} /> : null}
              {!historyLoading && historyItems.length > 0 ? (
                <AppTable rowKey="id" columns={historyColumns} data={historyItems} pagination={false} scroll={{ x: 'max-content' }} />
              ) : null}
            </Space>
          </Tabs.TabPane>
        </Tabs>
      ) : null}
    </AppDrawer>
  );
}
