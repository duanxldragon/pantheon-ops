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
  Radio,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Tree,
  Typography,
} from '@arco-design/web-react';
import type { TreeDataType } from '@arco-design/web-react/es/Tree/interface';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconLaunch, IconRefresh, IconSync, IconUndo } from '@arco-design/web-react/icon';
import { AppDrawer, AppTable, PageEmpty, PageLoading } from '../../../../components';
import CodeDiffViewer from '../../../../components/operational/CodeDiffViewer';
import { formatDateTime } from '../../../../core/format/dateTime';
import ArgoCDResourceFlowGraph from './ArgoCDResourceFlowGraph';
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
import '../../shared/ops-shared.css';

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

function isDiffModified(item: ArgoCDDiffItem): boolean {
  const live = prettyManifest(item.normalizedLiveState || item.liveState).trim();
  const desired = prettyManifest(item.predictedLiveState || item.targetState).trim();
  return live !== desired;
}

function nodeKey(node: ArgoCDResourceTreeNode): string {
  return node.uid || `${node.kind}/${node.namespace || ''}/${node.name}`;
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
  const [treeViewMode, setTreeViewMode] = useState<'flow' | 'tree'>('flow');
  const [treeLoading, setTreeLoading] = useState(false);

  const [diffItems, setDiffItems] = useState<ArgoCDDiffItem[]>([]);
  const [onlyModifiedDiff, setOnlyModifiedDiff] = useState(false);
  const [selectedDiffKey, setSelectedDiffKey] = useState('');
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
      setOnlyModifiedDiff(false);
      setSelectedDiffKey('');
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
      const items = res.items ?? [];
      setDiffItems(items);
      const firstModified = items.find(isDiffModified) ?? items[0];
      setSelectedDiffKey(
        firstModified ? `${firstModified.kind}/${firstModified.namespace || ''}/${firstModified.name}` : '',
      );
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

  const pollStatusOnce = useCallback(
    async (appId: number) => {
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
    },
    [onChanged, stopPolling],
  );

  useEffect(() => {
    if (!app) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (activeTab === 'tree' && treeNodes.length === 0 && !treeLoading) void loadTree();
      if (activeTab === 'diff' && diffItems.length === 0 && !diffLoading) void loadDiff();
      if (activeTab === 'history' && historyItems.length === 0 && !historyLoading) void loadHistory();
    });
    return () => {
      active = false;
    };
  }, [
    activeTab,
    app,
    diffItems.length,
    diffLoading,
    historyItems.length,
    historyLoading,
    loadDiff,
    loadHistory,
    loadTree,
    treeLoading,
    treeNodes.length,
  ]);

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

  const handleInlineRollback = useCallback(
    async (rev: string) => {
      if (!app) return;
      try {
        await rollbackArgoCDApplication(app.id, rev);
        Message.success(t(key('syncAccepted')));
        await loadHistory();
        onChanged?.();
      } catch {
        Message.error(t(key('operationFailed')));
      }
    },
    [app, loadHistory, onChanged, t],
  );

  // Build true hierarchical tree from parentRefs (V-06).
  const hierarchicalTreeData = useMemo<TreeDataType[]>(() => {
    if (treeNodes.length === 0) return [];
    const byUid = new Map<string, ArgoCDResourceTreeNode>();
    const byTriple = new Map<string, ArgoCDResourceTreeNode>();
    for (const node of treeNodes) {
      if (node.uid) byUid.set(node.uid, node);
      byTriple.set(`${node.kind}/${node.namespace || ''}/${node.name}`, node);
    }

    const childrenByParent = new Map<string, ArgoCDResourceTreeNode[]>();
    const roots: ArgoCDResourceTreeNode[] = [];

    for (const node of treeNodes) {
      let parent: ArgoCDResourceTreeNode | undefined;
      for (const ref of node.parentRefs || []) {
        parent =
          (ref.uid ? byUid.get(ref.uid) : undefined) ||
          byTriple.get(`${ref.kind || ''}/${node.namespace || ''}/${ref.name || ''}`);
        if (parent) break;
      }
      if (parent && nodeKey(parent) !== nodeKey(node)) {
        const pKey = nodeKey(parent);
        const list = childrenByParent.get(pKey) ?? [];
        list.push(node);
        childrenByParent.set(pKey, list);
      } else {
        roots.push(node);
      }
    }

    const visited = new Set<string>();
    const toTreeNode = (node: ArgoCDResourceTreeNode): TreeDataType => {
      const k = nodeKey(node);
      visited.add(k);
      const kids = (childrenByParent.get(k) ?? [])
        .filter((child) => !visited.has(nodeKey(child)))
        .map(toTreeNode);
      const health = node.health?.status || node.status || '-';
      const workloadKind = node.kind.toLowerCase();
      const isWorkload = ['deployment', 'statefulset', 'daemonset'].includes(workloadKind);
      return {
        key: k,
        title: (
          <Space size={6} wrap>
            <Tag color="arcoblue" size="small">{node.kind}</Tag>
            <Typography.Text className="ops-text-strong">{node.name}</Typography.Text>
            {node.namespace ? <Tag size="small">{node.namespace}</Tag> : null}
            <Tag color={statusTagColor(health)} size="small">{health}</Tag>
            {node.syncStatus ? <Tag color={statusTagColor(node.syncStatus)} size="small">{node.syncStatus}</Tag> : null}
            {isWorkload ? (
              <Button
                type="text"
                size="mini"
                icon={<IconLaunch />}
                onClick={(e) => {
                  e.stopPropagation();
                  const params = new URLSearchParams();
                  if (node.namespace) params.set('namespace', node.namespace);
                  params.set('kind', workloadKind);
                  params.set('keyword', node.name);
                  navigate(`/business/k8s/workload?${params.toString()}`);
                }}
              >
                {t(key('detail.openK8sWorkload'))}
              </Button>
            ) : null}
          </Space>
        ),
        children: kids.length > 0 ? kids : undefined,
      };
    };

    const result = roots.map(toTreeNode);
    for (const node of treeNodes) {
      if (!visited.has(nodeKey(node))) {
        result.push(toTreeNode(node));
      }
    }
    return result;
  }, [navigate, t, treeNodes]);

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

  const visibleDiffItems = useMemo(
    () => (onlyModifiedDiff ? diffItems.filter(isDiffModified) : diffItems),
    [diffItems, onlyModifiedDiff],
  );
  const currentDiff = useMemo(
    () =>
      visibleDiffItems.find((item) => `${item.kind}/${item.namespace || ''}/${item.name}` === selectedDiffKey) ??
      visibleDiffItems[0] ??
      null,
    [selectedDiffKey, visibleDiffItems],
  );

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
            <Space direction="vertical" size={16} className="ops-full-width">
              <div className="ops-gitops-pipeline" role="region" aria-label={t(key('flow.pipelineTitle'))}>
                <div className="ops-gitops-pipeline__stage">
                  <Typography.Text type="secondary" className="ops-text-caption">
                    {t(key('flow.stageSource'))}
                  </Typography.Text>
                  <Typography.Text className="ops-text-strong" ellipsis={{ showTooltip: true }}>
                    {app.sourceTargetRev || 'HEAD'}
                  </Typography.Text>
                  <Typography.Text type="secondary" className="ops-text-caption" ellipsis={{ showTooltip: true }}>
                    {app.sourcePath || app.sourceRepoUrl}
                  </Typography.Text>
                </div>
                <span className="ops-gitops-pipeline__connector" aria-hidden="true">→</span>
                <div className="ops-gitops-pipeline__stage">
                  <Typography.Text type="secondary" className="ops-text-caption">
                    {t(key('flow.stageController'))}
                  </Typography.Text>
                  <Typography.Text className="ops-text-strong" ellipsis={{ showTooltip: true }}>
                    {serverName || `#${app.serverId}`}
                  </Typography.Text>
                  <Typography.Text type="secondary" className="ops-text-caption">
                    {app.project || 'default'}
                  </Typography.Text>
                </div>
                <span className="ops-gitops-pipeline__connector" aria-hidden="true">→</span>
                <div className="ops-gitops-pipeline__stage">
                  <Typography.Text type="secondary" className="ops-text-caption">
                    {t(key('flow.stageTarget'))}
                  </Typography.Text>
                  <Typography.Text className="ops-text-strong" ellipsis={{ showTooltip: true }}>
                    {app.destinationNamespace || 'default'}
                  </Typography.Text>
                  <Typography.Text type="secondary" className="ops-text-caption">
                    {t(key('detail.tabResourceTree'))}: {treeNodes.length || '-'}
                  </Typography.Text>
                </div>
                <span className="ops-gitops-pipeline__connector" aria-hidden="true">→</span>
                <div className="ops-gitops-pipeline__stage">
                  <Typography.Text type="secondary" className="ops-text-caption">
                    {t(key('flow.stageState'))}
                  </Typography.Text>
                  <Space size={4} wrap>
                    <Tag size="small" color={statusTagColor(syncStatus?.syncStatus || app.syncStatus || app.status)}>
                      {syncStatus?.syncStatus || app.syncStatus || app.status}
                    </Tag>
                    <Tag size="small" color={statusTagColor(syncStatus?.healthStatus || app.healthStatus)}>
                      {syncStatus?.healthStatus || app.healthStatus || '-'}
                    </Tag>
                  </Space>
                </div>
              </div>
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
                  <Space wrap size={16}>
                    <Input
                      value={revision}
                      onChange={setRevision}
                      placeholder={t(key('field.revision'))}
                      className="ops-select-md"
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
                </Card>
              ) : null}
            </Space>
          </Tabs.TabPane>

          <Tabs.TabPane key="tree" title={`${t(key('detail.tabResourceTree'))} (${treeNodes.length})`}>
            <Space direction="vertical" size={12} className="ops-full-width">
              <Space wrap>
                <Button size="small" icon={<IconRefresh />} loading={treeLoading} onClick={() => void loadTree()}>
                  {t('common.refresh')}
                </Button>
                <Radio.Group
                  type="button"
                  size="small"
                  value={treeViewMode}
                  onChange={(val) => setTreeViewMode(val as 'flow' | 'tree')}
                >
                  <Radio value="flow">{t(key('flow.modeGraph'))}</Radio>
                  <Radio value="tree">{t(key('flow.modeTree'))}</Radio>
                </Radio.Group>
              </Space>
              {treeLoading ? <PageLoading /> : null}
              {!treeLoading && treeNodes.length === 0 ? <PageEmpty description={t(key('detail.treeEmpty'))} /> : null}
              {!treeLoading && treeNodes.length > 0 && treeViewMode === 'flow' ? (
                <ArgoCDResourceFlowGraph
                  app={app}
                  nodes={treeNodes}
                  syncStatus={syncStatus?.syncStatus || app.syncStatus || app.status}
                  healthStatus={syncStatus?.healthStatus || app.healthStatus}
                  onSelectResource={(node) => {
                    const targetKey = `${node.kind}/${node.namespace || ''}/${node.name}`;
                    setSelectedDiffKey(targetKey);
                    setActiveTab('diff');
                    if (diffItems.length === 0 && !diffLoading) void loadDiff();
                  }}
                  onOpenWorkload={(node) => {
                    const params = new URLSearchParams();
                    if (node.namespace) params.set('namespace', node.namespace);
                    params.set('kind', node.kind.toLowerCase());
                    params.set('keyword', node.name);
                    navigate(`/business/k8s/workload?${params.toString()}`);
                  }}
                />
              ) : null}
              {!treeLoading && treeViewMode === 'tree' && hierarchicalTreeData.length > 0 ? (
                <Tree
                  autoExpandParent
                  showLine
                  treeData={hierarchicalTreeData}
                  onSelect={(keys) => {
                    const chosen = String(keys[0] ?? '');
                    const matched = diffItems.find(
                      (item) => `${item.kind}/${item.namespace || ''}/${item.name}` === chosen,
                    );
                    if (matched) {
                      setSelectedDiffKey(chosen);
                      setActiveTab('diff');
                    }
                  }}
                />
              ) : null}
            </Space>
          </Tabs.TabPane>

          <Tabs.TabPane key="diff" title={`${t(key('detail.tabManifestDiff'))} (${diffItems.length})`}>
            <Space direction="vertical" size={12} className="ops-full-width">
              <Space wrap>
                <Button size="small" icon={<IconRefresh />} loading={diffLoading} onClick={() => void loadDiff()}>
                  {t('common.refresh')}
                </Button>
                <Space size={6}>
                  <Switch size="small" checked={onlyModifiedDiff} onChange={setOnlyModifiedDiff} />
                  <Typography.Text className="ops-text-caption">
                    {`${diffItems.filter(isDiffModified).length}/${diffItems.length}`}
                  </Typography.Text>
                </Space>
                {visibleDiffItems.length > 0 ? (
                  <Select
                    value={
                      currentDiff
                        ? `${currentDiff.kind}/${currentDiff.namespace || ''}/${currentDiff.name}`
                        : undefined
                    }
                    onChange={(val) => setSelectedDiffKey(String(val ?? ''))}
                    className="ops-select-lg"
                  >
                    {visibleDiffItems.map((item) => {
                      const itemKey = `${item.kind}/${item.namespace || ''}/${item.name}`;
                      const modPrefix = isDiffModified(item) ? '[*] ' : '';
                      return (
                        <Select.Option key={itemKey} value={itemKey}>
                          {`${modPrefix}${item.kind}: ${item.namespace ? `${item.namespace}/` : ''}${item.name}`}
                        </Select.Option>
                      );
                    })}
                  </Select>
                ) : null}
              </Space>
              {diffLoading ? <PageLoading /> : null}
              {!diffLoading && visibleDiffItems.length === 0 ? (
                <PageEmpty description={t(key('detail.diffEmpty'))} />
              ) : null}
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
            <Space direction="vertical" size={12} className="ops-full-width">
              <Button size="small" icon={<IconRefresh />} loading={historyLoading} onClick={() => void loadHistory()}>
                {t('common.refresh')}
              </Button>
              {historyLoading ? <PageLoading /> : null}
              {!historyLoading && historyItems.length === 0 ? <PageEmpty description={t(key('historyEmpty'))} /> : null}
              {!historyLoading && historyItems.length > 0 ? (
                <AppTable className="system-list__table" rowKey="id" columns={historyColumns} data={historyItems} pagination={false} scroll={{ x: 'max-content' }} />
              ) : null}
            </Space>
          </Tabs.TabPane>
        </Tabs>
      ) : null}
    </AppDrawer>
  );
}
