import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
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
import { AppDrawer, AppTable, PageEmpty, PageLoading, Status } from '../../../../components';
import CodeDiffViewer from '../../../../components/operational/CodeDiffViewer';
import { formatDateTime } from '../../../../core/format/dateTime';
import { usePermission } from '../../../../hooks/usePermission';
import ArgoCDResourceFlowGraph from './ArgoCDResourceFlowGraph';
import { useVisibilityPolling } from '../../shared/useVisibilityPolling';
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

import { argoStatusTone } from './statusTone';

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

type ArgoDetailTab = 'overview' | 'tree' | 'diff' | 'history';
type ArgoFeedbackState = 'failed' | 'running' | 'outofsync' | 'synced';
type TranslateFn = TFunction;

function nodeKey(node: ArgoCDResourceTreeNode): string {
  return node.uid || `${node.kind}/${node.namespace || ''}/${node.name}`;
}

function diffItemKey(item: ArgoCDDiffItem): string {
  return `${item.kind}/${item.namespace || ''}/${item.name}`;
}

function formatQualifiedResourceName(item: { namespace?: string; name: string }): string {
  return item.namespace ? `${item.namespace}/${item.name}` : item.name;
}

function resolveFeedbackAlertType(
  state: ArgoFeedbackState,
): 'error' | 'warning' | 'info' | 'success' {
  if (state === 'failed') return 'error';
  if (state === 'outofsync') return 'warning';
  if (state === 'running') return 'info';
  return 'success';
}

function buildWorkloadSearchUrl(node: { namespace?: string; kind: string; name: string }): string {
  const params = new URLSearchParams();
  if (node.namespace) params.set('namespace', node.namespace);
  params.set('kind', node.kind.toLowerCase());
  params.set('keyword', node.name);
  return `/business/k8s/workload?${params.toString()}`;
}

function findFirstParentNode(
  node: ArgoCDResourceTreeNode,
  byUid: Map<string, ArgoCDResourceTreeNode>,
  byTriple: Map<string, ArgoCDResourceTreeNode>,
): ArgoCDResourceTreeNode | undefined {
  for (const ref of node.parentRefs || []) {
    const byId = ref.uid ? byUid.get(ref.uid) : undefined;
    const found =
      byId || byTriple.get(`${ref.kind || ''}/${node.namespace || ''}/${ref.name || ''}`);
    if (found) return found;
  }
  return undefined;
}

function groupArgoTreeChildren(treeNodes: ArgoCDResourceTreeNode[]) {
  const byUid = new Map<string, ArgoCDResourceTreeNode>();
  const byTriple = new Map<string, ArgoCDResourceTreeNode>();
  for (const node of treeNodes) {
    if (node.uid) byUid.set(node.uid, node);
    byTriple.set(`${node.kind}/${node.namespace || ''}/${node.name}`, node);
  }

  const childrenByParent = new Map<string, ArgoCDResourceTreeNode[]>();
  const roots: ArgoCDResourceTreeNode[] = [];

  for (const node of treeNodes) {
    const parent = findFirstParentNode(node, byUid, byTriple);
    if (parent && nodeKey(parent) !== nodeKey(node)) {
      const pKey = nodeKey(parent);
      const list = childrenByParent.get(pKey) ?? [];
      list.push(node);
      childrenByParent.set(pKey, list);
    } else {
      roots.push(node);
    }
  }
  return { roots, childrenByParent };
}

function ArgoTreeNodeTitle({
  node,
  canViewK8sWorkload,
  onOpenWorkload,
}: Readonly<{
  node: ArgoCDResourceTreeNode;
  canViewK8sWorkload: boolean;
  onOpenWorkload: (node: ArgoCDResourceTreeNode) => void;
}>) {
  const { t } = useTranslation();
  const health = node.health?.status || node.status || '-';
  const isWorkload = ['deployment', 'statefulset', 'daemonset'].includes(node.kind.toLowerCase());

  return (
    <Space size={6} wrap>
      <Tag color="arcoblue" size="small">
        {node.kind}
      </Tag>
      <Typography.Text className="ops-text-strong">{node.name}</Typography.Text>
      {node.namespace ? <Tag size="small">{node.namespace}</Tag> : null}
      <Status status={argoStatusTone(health)} label={health} size="small" />
      {node.syncStatus ? (
        <Status status={argoStatusTone(node.syncStatus)} label={node.syncStatus} size="small" />
      ) : null}
      {isWorkload && canViewK8sWorkload ? (
        <Button
          type="text"
          size="mini"
          icon={<IconLaunch />}
          onClick={(e) => {
            e.stopPropagation();
            onOpenWorkload(node);
          }}
        >
          {t(key('detail.openK8sWorkload'))}
        </Button>
      ) : null}
    </Space>
  );
}

function buildHierarchicalArgoTree(
  treeNodes: ArgoCDResourceTreeNode[],
  canViewK8sWorkload: boolean,
  onOpenWorkload: (node: ArgoCDResourceTreeNode) => void,
): TreeDataType[] {
  if (treeNodes.length === 0) return [];
  const { roots, childrenByParent } = groupArgoTreeChildren(treeNodes);
  const visited = new Set<string>();

  const toTreeNode = (node: ArgoCDResourceTreeNode): TreeDataType => {
    const k = nodeKey(node);
    visited.add(k);
    const kids = (childrenByParent.get(k) ?? [])
      .filter((child) => !visited.has(nodeKey(child)))
      .map(toTreeNode);
    return {
      key: k,
      title: (
        <ArgoTreeNodeTitle
          node={node}
          canViewK8sWorkload={canViewK8sWorkload}
          onOpenWorkload={onOpenWorkload}
        />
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
}

function computeArgoFeedbackState(opts: {
  operationPhase: string;
  effectiveSync: string;
  effectiveHealth: string;
  lastError?: string;
  modifiedDiffCount: number;
}): ArgoFeedbackState {
  const phaseLower = opts.operationPhase.toLowerCase();
  const syncLower = opts.effectiveSync.toLowerCase();
  const healthLower = opts.effectiveHealth.toLowerCase();
  const isFailed =
    ['failed', 'error'].includes(phaseLower) ||
    syncLower === 'error' ||
    ['degraded', 'missing'].includes(healthLower) ||
    Boolean(opts.lastError);
  if (isFailed) return 'failed';

  const isRunning =
    ['running', 'progressing'].includes(phaseLower) ||
    syncLower === 'progressing' ||
    healthLower === 'progressing';
  if (isRunning) return 'running';

  if (syncLower === 'outofsync' || opts.modifiedDiffCount > 0) {
    return 'outofsync';
  }
  return 'synced';
}

function computeArgoFeedbackMessage(opts: {
  feedbackState: ArgoFeedbackState;
  syncStatus: ArgoCDSyncStatusResp | null;
  app: ArgoCDApplicationRow | null;
  latestHistory: ArgoCDSyncHistoryRow | null;
  modifiedDiffCount: number;
  t: TranslateFn;
}): string {
  const { feedbackState, syncStatus, app, latestHistory, modifiedDiffCount, t } = opts;
  if (feedbackState === 'failed') {
    const historyErr = latestHistory?.status === 'Failed' ? latestHistory.message : '';
    const rawErr = syncStatus?.operationMessage || app?.lastError || historyErr || '';
    return rawErr ? t(rawErr, { defaultValue: rawErr }) : t(key('feedback.failedDesc'));
  }
  if (feedbackState === 'running') {
    return syncStatus?.operationMessage || t(key('feedback.runningDesc'));
  }
  if (feedbackState === 'outofsync') {
    return t(key('feedback.outOfSyncDesc'), { count: modifiedDiffCount });
  }
  return t(key('feedback.syncedDesc'));
}

function buildArgoHistoryColumns(
  t: TranslateFn,
  canManage: boolean,
  onRollback: (revision: string) => void,
): ColumnProps<ArgoCDSyncHistoryRow>[] {
  return [
    { title: t(key('field.revision')), dataIndex: 'revision', width: 160 },
    {
      title: t(key('field.status')),
      dataIndex: 'status',
      width: 110,
      render: (val: string) => <Status status={argoStatusTone(val)} label={val} size="small" />,
    },
    {
      title: t(key('field.message')),
      dataIndex: 'message',
      ellipsis: true,
      render: (v?: string) => v || '-',
    },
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
            onOk={() => onRollback(row.revision)}
          >
            <Button type="text" size="small" icon={<IconUndo />}>
              {t(key('detail.rollbackToRevision'))}
            </Button>
          </Popconfirm>
        ) : null,
    },
  ];
}

function resolveArgoTabAutoLoads(opts: {
  appId: number;
  activeTab: ArgoDetailTab;
  treeCount: number;
  treeLoading: boolean;
  diffLoadedAppId: number | null;
  diffLoading: boolean;
  historyLoadedAppId: number | null;
  historyLoading: boolean;
}) {
  const needsDiff = opts.activeTab === 'overview' || opts.activeTab === 'diff';
  const needsHistory = opts.activeTab === 'overview' || opts.activeTab === 'history';
  return {
    shouldLoadTree: opts.activeTab === 'tree' && opts.treeCount === 0 && !opts.treeLoading,
    shouldLoadDiff: needsDiff && opts.diffLoadedAppId !== opts.appId && !opts.diffLoading,
    shouldLoadHistory:
      needsHistory && opts.historyLoadedAppId !== opts.appId && !opts.historyLoading,
  };
}

function ArgoOverviewPipelineSection({
  app,
  serverName,
  treeCount,
  effectiveSync,
  effectiveHealth,
}: Readonly<{
  app: ArgoCDApplicationRow;
  serverName?: string;
  treeCount: number;
  effectiveSync: string;
  effectiveHealth: string;
}>) {
  const { t } = useTranslation();
  return (
    <section className="ops-gitops-pipeline" aria-label={t(key('flow.pipelineTitle'))}>
      <div className="ops-gitops-pipeline__stage">
        <Typography.Text type="secondary" className="ops-text-caption">
          {t(key('flow.stageSource'))}
        </Typography.Text>
        <Typography.Text className="ops-text-strong" ellipsis={{ showTooltip: true }}>
          {app.sourceTargetRev || 'HEAD'}
        </Typography.Text>
        <Typography.Text
          type="secondary"
          className="ops-text-caption"
          ellipsis={{ showTooltip: true }}
        >
          {app.sourcePath || app.sourceRepoUrl}
        </Typography.Text>
      </div>
      <span className="ops-gitops-pipeline__connector" aria-hidden="true">
        →
      </span>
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
      <span className="ops-gitops-pipeline__connector" aria-hidden="true">
        →
      </span>
      <div className="ops-gitops-pipeline__stage">
        <Typography.Text type="secondary" className="ops-text-caption">
          {t(key('flow.stageTarget'))}
        </Typography.Text>
        <Typography.Text className="ops-text-strong" ellipsis={{ showTooltip: true }}>
          {app.destinationNamespace || 'default'}
        </Typography.Text>
        <Typography.Text type="secondary" className="ops-text-caption">
          {t(key('detail.tabResourceTree'))}: {treeCount || '-'}
        </Typography.Text>
      </div>
      <span className="ops-gitops-pipeline__connector" aria-hidden="true">
        →
      </span>
      <div className="ops-gitops-pipeline__stage">
        <Typography.Text type="secondary" className="ops-text-caption">
          {t(key('flow.stageState'))}
        </Typography.Text>
        <Space size={4} wrap>
          <Status status={argoStatusTone(effectiveSync)} label={effectiveSync} size="small" />
          <Status status={argoStatusTone(effectiveHealth)} label={effectiveHealth} size="small" />
        </Space>
      </div>
    </section>
  );
}

function ArgoOverviewFeedbackSection({
  app,
  feedbackState,
  feedbackMessage,
  effectiveSync,
  effectiveHealth,
  operationPhase,
  modifiedDiffCount,
  latestHistory,
  canViewK8sWorkload,
  onViewDiff,
  onViewHistory,
  onOpenNamespaceWorkloads,
}: Readonly<{
  app: ArgoCDApplicationRow;
  feedbackState: ArgoFeedbackState;
  feedbackMessage: string;
  effectiveSync: string;
  effectiveHealth: string;
  operationPhase: string;
  modifiedDiffCount: number;
  latestHistory: ArgoCDSyncHistoryRow | null;
  canViewK8sWorkload: boolean;
  onViewDiff: () => void;
  onViewHistory: () => void;
  onOpenNamespaceWorkloads: (namespace: string) => void;
}>) {
  const { t } = useTranslation();
  const showViewDiff = modifiedDiffCount > 0 || effectiveSync.toLowerCase() === 'outofsync';

  return (
    <section aria-label={t(key('feedback.title'))}>
      <Alert
        type={resolveFeedbackAlertType(feedbackState)}
        title={t(key(`feedback.headline.${feedbackState}`))}
        content={
          <Space direction="vertical" size={8} className="ops-full-width">
            <Space size={6} wrap>
              <Status
                status={argoStatusTone(effectiveSync)}
                label={`${t(key('field.status'))}: ${effectiveSync}`}
                size="small"
              />
              <Status
                status={argoStatusTone(effectiveHealth)}
                label={`${t(key('field.health'))}: ${effectiveHealth}`}
                size="small"
              />
              {operationPhase ? (
                <Status
                  status={argoStatusTone(operationPhase)}
                  label={`${t(key('detail.operationPhase'))}: ${operationPhase}`}
                  size="small"
                />
              ) : null}
              {modifiedDiffCount > 0 ? (
                <Status
                  status="warning"
                  label={t(key('feedback.modifiedCount'), { count: modifiedDiffCount })}
                  size="small"
                />
              ) : null}
              {latestHistory?.revision ? (
                <Status
                  status="neutral"
                  label={`Rev: ${latestHistory.revision} (${latestHistory.status})`}
                  variant="tag"
                  size="small"
                  showDot={false}
                />
              ) : null}
            </Space>
            <Typography.Text className="ops-text-caption">{feedbackMessage}</Typography.Text>
            <Space size={8} wrap>
              {showViewDiff ? (
                <Button size="mini" type="primary" onClick={onViewDiff}>
                  {t(key('feedback.viewDiff'), { count: modifiedDiffCount })}
                </Button>
              ) : null}
              {latestHistory ? (
                <Button size="mini" onClick={onViewHistory}>
                  {t(key('feedback.viewHistory'))}
                </Button>
              ) : null}
              {app.destinationNamespace && canViewK8sWorkload ? (
                <Button
                  size="mini"
                  icon={<IconLaunch />}
                  onClick={() => onOpenNamespaceWorkloads(app.destinationNamespace!)}
                >
                  {t(key('feedback.openNamespaceWorkloads'))}
                </Button>
              ) : null}
            </Space>
          </Space>
        }
      />
    </section>
  );
}

function ArgoOverviewTabPanel({
  app,
  serverName,
  treeCount,
  syncStatus,
  effectiveSync,
  effectiveHealth,
  operationPhase,
  feedbackState,
  feedbackMessage,
  modifiedDiffCount,
  latestHistory,
  canManage,
  canViewK8sWorkload,
  revision,
  prune,
  dryRun,
  syncing,
  onChangeRevision,
  onChangePrune,
  onChangeDryRun,
  onSync,
  onViewDiff,
  onViewHistory,
  onOpenNamespaceWorkloads,
}: Readonly<{
  app: ArgoCDApplicationRow;
  serverName?: string;
  treeCount: number;
  syncStatus: ArgoCDSyncStatusResp | null;
  effectiveSync: string;
  effectiveHealth: string;
  operationPhase: string;
  feedbackState: ArgoFeedbackState;
  feedbackMessage: string;
  modifiedDiffCount: number;
  latestHistory: ArgoCDSyncHistoryRow | null;
  canManage: boolean;
  canViewK8sWorkload: boolean;
  revision: string;
  prune: boolean;
  dryRun: boolean;
  syncing: boolean;
  onChangeRevision: (val: string) => void;
  onChangePrune: (val: boolean) => void;
  onChangeDryRun: (val: boolean) => void;
  onSync: () => void;
  onViewDiff: () => void;
  onViewHistory: () => void;
  onOpenNamespaceWorkloads: (namespace: string) => void;
}>) {
  const { t } = useTranslation();
  return (
    <Space direction="vertical" size={16} className="ops-full-width">
      <ArgoOverviewPipelineSection
        app={app}
        serverName={serverName}
        treeCount={treeCount}
        effectiveSync={effectiveSync}
        effectiveHealth={effectiveHealth}
      />

      <ArgoOverviewFeedbackSection
        app={app}
        feedbackState={feedbackState}
        feedbackMessage={feedbackMessage}
        effectiveSync={effectiveSync}
        effectiveHealth={effectiveHealth}
        operationPhase={operationPhase}
        modifiedDiffCount={modifiedDiffCount}
        latestHistory={latestHistory}
        canViewK8sWorkload={canViewK8sWorkload}
        onViewDiff={onViewDiff}
        onViewHistory={onViewHistory}
        onOpenNamespaceWorkloads={onOpenNamespaceWorkloads}
      />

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
            value: (
              <Status status={argoStatusTone(effectiveSync)} label={effectiveSync} size="small" />
            ),
          },
          {
            label: t(key('field.health')),
            value: (
              <Status
                status={argoStatusTone(effectiveHealth)}
                label={effectiveHealth}
                size="small"
              />
            ),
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
              onChange={onChangeRevision}
              placeholder={t(key('field.revision'))}
              className="ops-select-md"
            />
            <Space size={6}>
              <span>{t(key('detail.prune'))}</span>
              <Switch checked={prune} onChange={onChangePrune} />
            </Space>
            <Space size={6}>
              <span>{t(key('detail.dryRun'))}</span>
              <Switch checked={dryRun} onChange={onChangeDryRun} />
            </Space>
            <Button type="primary" icon={<IconSync />} loading={syncing} onClick={onSync}>
              {t(key('action.sync'))}
            </Button>
          </Space>
        </Card>
      ) : null}
    </Space>
  );
}

function ArgoResourceTreeTabPanel({
  app,
  treeNodes,
  treeLoading,
  treeViewMode,
  hierarchicalTreeData,
  effectiveSync,
  effectiveHealth,
  diffItems,
  canViewK8sWorkload,
  onChangeMode,
  onRefresh,
  onSelectFlowResource,
  onSelectMatchedDiffKey,
  onOpenWorkload,
}: Readonly<{
  app: ArgoCDApplicationRow;
  treeNodes: ArgoCDResourceTreeNode[];
  treeLoading: boolean;
  treeViewMode: 'flow' | 'tree';
  hierarchicalTreeData: TreeDataType[];
  effectiveSync: string;
  effectiveHealth: string;
  diffItems: ArgoCDDiffItem[];
  canViewK8sWorkload: boolean;
  onChangeMode: (mode: 'flow' | 'tree') => void;
  onRefresh: () => void;
  onSelectFlowResource: (node: ArgoCDResourceTreeNode) => void;
  onSelectMatchedDiffKey: (chosenKey: string) => void;
  onOpenWorkload: (node: ArgoCDResourceTreeNode) => void;
}>) {
  const { t } = useTranslation();
  const showFlow = !treeLoading && treeNodes.length > 0 && treeViewMode === 'flow';
  const showTree = !treeLoading && treeViewMode === 'tree' && hierarchicalTreeData.length > 0;

  return (
    <Space direction="vertical" size={12} className="ops-full-width">
      <Space wrap>
        <Button size="small" icon={<IconRefresh />} loading={treeLoading} onClick={onRefresh}>
          {t('common.refresh')}
        </Button>
        <Radio.Group
          type="button"
          size="small"
          value={treeViewMode}
          onChange={(val) => onChangeMode(val as 'flow' | 'tree')}
        >
          <Radio value="flow">{t(key('flow.modeGraph'))}</Radio>
          <Radio value="tree">{t(key('flow.modeTree'))}</Radio>
        </Radio.Group>
      </Space>
      {treeLoading ? <PageLoading /> : null}
      {!treeLoading && treeNodes.length === 0 ? (
        <PageEmpty description={t(key('detail.treeEmpty'))} />
      ) : null}
      {showFlow ? (
        <ArgoCDResourceFlowGraph
          app={app}
          nodes={treeNodes}
          syncStatus={effectiveSync}
          healthStatus={effectiveHealth}
          onSelectResource={onSelectFlowResource}
          onOpenWorkload={canViewK8sWorkload ? onOpenWorkload : undefined}
        />
      ) : null}
      {showTree ? (
        <Tree
          autoExpandParent
          showLine
          treeData={hierarchicalTreeData}
          onSelect={(keys) => {
            const chosen = String(keys[0] ?? '');
            if (diffItems.some((item) => diffItemKey(item) === chosen)) {
              onSelectMatchedDiffKey(chosen);
            }
          }}
        />
      ) : null}
    </Space>
  );
}

function ArgoManifestDiffTabPanel({
  diffItems,
  visibleDiffItems,
  currentDiff,
  diffLoading,
  onlyModifiedDiff,
  modifiedDiffCount,
  onToggleOnlyModified,
  onSelectDiffKey,
  onRefresh,
}: Readonly<{
  diffItems: ArgoCDDiffItem[];
  visibleDiffItems: ArgoCDDiffItem[];
  currentDiff: ArgoCDDiffItem | null;
  diffLoading: boolean;
  onlyModifiedDiff: boolean;
  modifiedDiffCount: number;
  onToggleOnlyModified: (val: boolean) => void;
  onSelectDiffKey: (val: string) => void;
  onRefresh: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <Space direction="vertical" size={12} className="ops-full-width">
      <Space wrap>
        <Button size="small" icon={<IconRefresh />} loading={diffLoading} onClick={onRefresh}>
          {t('common.refresh')}
        </Button>
        <Space size={6}>
          <Switch size="small" checked={onlyModifiedDiff} onChange={onToggleOnlyModified} />
          <Typography.Text className="ops-text-caption">
            {`${modifiedDiffCount}/${diffItems.length}`}
          </Typography.Text>
        </Space>
        {visibleDiffItems.length > 0 ? (
          <Select
            value={currentDiff ? diffItemKey(currentDiff) : undefined}
            onChange={(val) => onSelectDiffKey(String(val ?? ''))}
            className="ops-select-lg"
          >
            {visibleDiffItems.map((item) => {
              const itemKey = diffItemKey(item);
              const modPrefix = isDiffModified(item) ? '[*] ' : '';
              return (
                <Select.Option key={itemKey} value={itemKey}>
                  {`${modPrefix}${item.kind}: ${formatQualifiedResourceName(item)}`}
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
          title={`${currentDiff.kind} ${formatQualifiedResourceName(currentDiff)}`}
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
  );
}

function ArgoHistoryTabPanel({
  historyItems,
  historyLoading,
  historyColumns,
  onRefresh,
}: Readonly<{
  historyItems: ArgoCDSyncHistoryRow[];
  historyLoading: boolean;
  historyColumns: ColumnProps<ArgoCDSyncHistoryRow>[];
  onRefresh: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <Space direction="vertical" size={12} className="ops-full-width">
      <Button size="small" icon={<IconRefresh />} loading={historyLoading} onClick={onRefresh}>
        {t('common.refresh')}
      </Button>
      {historyLoading ? <PageLoading /> : null}
      {!historyLoading && historyItems.length === 0 ? (
        <PageEmpty description={t(key('historyEmpty'))} />
      ) : null}
      {!historyLoading && historyItems.length > 0 ? (
        <AppTable
          className="system-list__table"
          rowKey="id"
          columns={historyColumns}
          data={historyItems}
          pagination={false}
          scroll={{ x: 'max-content' }}
        />
      ) : null}
    </Space>
  );
}

function useDeferredResetOnApp(app: ArgoCDApplicationRow | null, onReset: () => void) {
  const onResetRef = useRef(onReset);
  useEffect(() => {
    onResetRef.current = onReset;
  });
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) onResetRef.current();
    });
    return () => {
      active = false;
    };
  }, [app]);
}

function isTerminalOperationPhase(phase?: string): boolean {
  const lower = (phase ?? '').toLowerCase();
  return Boolean(lower && lower !== 'running' && lower !== 'progressing');
}

function runArgoAutoLoadPlan(
  plan: ReturnType<typeof resolveArgoTabAutoLoads>,
  loadTree: () => Promise<void>,
  loadDiff: () => Promise<void>,
  loadHistory: () => Promise<void>,
) {
  if (plan.shouldLoadTree) void loadTree();
  if (plan.shouldLoadDiff) void loadDiff();
  if (plan.shouldLoadHistory) void loadHistory();
}

function useArgoResourceTreeState(app: ArgoCDApplicationRow | null) {
  const [treeNodes, setTreeNodes] = useState<ArgoCDResourceTreeNode[]>([]);
  const [treeViewMode, setTreeViewMode] = useState<'flow' | 'tree'>('flow');
  const [treeLoading, setTreeLoading] = useState(false);

  useDeferredResetOnApp(app, () => {
    setTreeNodes([]);
  });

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

  return { treeNodes, treeViewMode, setTreeViewMode, treeLoading, loadTree };
}

async function fetchArgoDiffItemsSafe(appId: number): Promise<ArgoCDDiffItem[]> {
  const res = await Promise.resolve(getArgoCDApplicationDiff(appId));
  return res?.items ?? [];
}

function pickInitialSelectedDiffKey(items: ArgoCDDiffItem[]): string {
  const firstModified = items.find(isDiffModified) ?? items[0];
  return firstModified ? diffItemKey(firstModified) : '';
}

function useArgoDiffState(app: ArgoCDApplicationRow | null) {
  const [diffItems, setDiffItems] = useState<ArgoCDDiffItem[]>([]);
  const [onlyModifiedDiff, setOnlyModifiedDiff] = useState(false);
  const [selectedDiffKey, setSelectedDiffKey] = useState('');
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffLoadedAppId, setDiffLoadedAppId] = useState<number | null>(null);

  useDeferredResetOnApp(app, () => {
    setDiffItems([]);
    setDiffLoadedAppId(null);
    setOnlyModifiedDiff(false);
    setSelectedDiffKey('');
  });

  const loadDiff = useCallback(async () => {
    if (!app) return;
    setDiffLoading(true);
    try {
      const items = await fetchArgoDiffItemsSafe(app.id);
      setDiffItems(items);
      setSelectedDiffKey(pickInitialSelectedDiffKey(items));
    } catch {
      setDiffItems([]);
    } finally {
      setDiffLoadedAppId(app.id);
      setDiffLoading(false);
    }
  }, [app]);

  const modifiedDiffCount = useMemo(() => diffItems.filter(isDiffModified).length, [diffItems]);
  const visibleDiffItems = useMemo(
    () => (onlyModifiedDiff ? diffItems.filter(isDiffModified) : diffItems),
    [diffItems, onlyModifiedDiff],
  );
  const currentDiff = useMemo(
    () =>
      visibleDiffItems.find((item) => diffItemKey(item) === selectedDiffKey) ??
      visibleDiffItems[0] ??
      null,
    [selectedDiffKey, visibleDiffItems],
  );

  return {
    diffItems,
    onlyModifiedDiff,
    setOnlyModifiedDiff,
    selectedDiffKey,
    setSelectedDiffKey,
    diffLoading,
    diffLoadedAppId,
    loadDiff,
    modifiedDiffCount,
    visibleDiffItems,
    currentDiff,
  };
}

function useArgoHistoryState(app: ArgoCDApplicationRow | null) {
  const [historyItems, setHistoryItems] = useState<ArgoCDSyncHistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyLoadedAppId, setHistoryLoadedAppId] = useState<number | null>(null);

  useDeferredResetOnApp(app, () => {
    setHistoryItems([]);
    setHistoryLoadedAppId(null);
  });

  const loadHistory = useCallback(async () => {
    if (!app) return;
    setHistoryLoading(true);
    try {
      const res = await Promise.resolve(getArgoCDSyncHistory(app.id));
      setHistoryItems(Array.isArray(res) ? res : []);
    } catch {
      setHistoryItems([]);
    } finally {
      setHistoryLoadedAppId(app.id);
      setHistoryLoading(false);
    }
  }, [app]);

  return { historyItems, historyLoading, historyLoadedAppId, loadHistory };
}

function useArgoSyncPolling(app: ArgoCDApplicationRow | null, onChanged?: () => void) {
  const [syncStatus, setSyncStatus] = useState<ArgoCDSyncStatusResp | null>(null);
  const [pollingAppId, setPollingAppId] = useState<number | null>(null);

  const stopPolling = useCallback(() => {
    setPollingAppId(null);
  }, []);

  useDeferredResetOnApp(app, () => {
    setPollingAppId(null);
    setSyncStatus(null);
  });

  const pollStatusOnce = useCallback(
    async (appId: number) => {
      try {
        const status = await getArgoCDSyncStatus(appId);
        setSyncStatus(status);
        if (isTerminalOperationPhase(status.operationPhase)) {
          stopPolling();
          onChanged?.();
        }
      } catch {
        stopPolling();
      }
    },
    [onChanged, stopPolling],
  );

  useVisibilityPolling(
    async () => {
      if (pollingAppId !== null) {
        await pollStatusOnce(pollingAppId);
      }
    },
    {
      enabled: pollingAppId !== null && pollingAppId === app?.id,
      intervalMs: 3000,
      maxTicks: 100,
      onMaxTicksReached: stopPolling,
    },
  );

  return { syncStatus, setPollingAppId, pollStatusOnce };
}

function useArgoSyncActions(opts: {
  app: ArgoCDApplicationRow | null;
  onChanged?: () => void;
  loadDiff: () => Promise<void>;
  loadHistory: () => Promise<void>;
}) {
  const { app, onChanged, loadDiff, loadHistory } = opts;
  const { t } = useTranslation();
  const [revision, setRevision] = useState('');
  const [prune, setPrune] = useState(false);
  const [dryRun, setDryRun] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const { syncStatus, setPollingAppId, pollStatusOnce } = useArgoSyncPolling(app, onChanged);

  useDeferredResetOnApp(app, () => {
    setRevision(app?.sourceTargetRev ?? '');
    setPrune(false);
    setDryRun(false);
  });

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
      void loadDiff();
      void loadHistory();
      if (!dryRun) setPollingAppId(app.id);
      onChanged?.();
    } catch {
      Message.error(t(key('operationFailed')));
    } finally {
      setSyncing(false);
    }
  }, [
    app,
    dryRun,
    loadDiff,
    loadHistory,
    onChanged,
    pollStatusOnce,
    prune,
    revision,
    setPollingAppId,
    t,
  ]);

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

  return {
    revision,
    setRevision,
    prune,
    setPrune,
    dryRun,
    setDryRun,
    syncing,
    syncStatus,
    handleSync,
    handleInlineRollback,
  };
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
  const { hasPerm } = usePermission();
  const canViewK8sWorkload = hasPerm('business:k8s:workload:list');
  const [activeTab, setActiveTab] = useState<ArgoDetailTab>('overview');

  useDeferredResetOnApp(app, () => {
    setActiveTab('overview');
  });

  const { treeNodes, treeViewMode, setTreeViewMode, treeLoading, loadTree } =
    useArgoResourceTreeState(app);
  const {
    diffItems,
    onlyModifiedDiff,
    setOnlyModifiedDiff,
    setSelectedDiffKey,
    diffLoading,
    diffLoadedAppId,
    loadDiff,
    modifiedDiffCount,
    visibleDiffItems,
    currentDiff,
  } = useArgoDiffState(app);
  const { historyItems, historyLoading, historyLoadedAppId, loadHistory } =
    useArgoHistoryState(app);
  const {
    revision,
    setRevision,
    prune,
    setPrune,
    dryRun,
    setDryRun,
    syncing,
    syncStatus,
    handleSync,
    handleInlineRollback,
  } = useArgoSyncActions({ app, onChanged, loadDiff, loadHistory });

  useEffect(() => {
    if (!app) return;
    const plan = resolveArgoTabAutoLoads({
      appId: app.id,
      activeTab,
      treeCount: treeNodes.length,
      treeLoading,
      diffLoadedAppId,
      diffLoading,
      historyLoadedAppId,
      historyLoading,
    });
    let active = true;
    queueMicrotask(() => {
      if (active) runArgoAutoLoadPlan(plan, loadTree, loadDiff, loadHistory);
    });
    return () => {
      active = false;
    };
  }, [
    activeTab,
    app,
    diffLoadedAppId,
    diffLoading,
    historyLoadedAppId,
    historyLoading,
    loadDiff,
    loadHistory,
    loadTree,
    treeLoading,
    treeNodes.length,
  ]);

  const openWorkloadNode = useCallback(
    (node: ArgoCDResourceTreeNode) => {
      navigate(buildWorkloadSearchUrl(node));
    },
    [navigate],
  );

  const handleSelectFlowResource = useCallback(
    (node: ArgoCDResourceTreeNode) => {
      setSelectedDiffKey(`${node.kind}/${node.namespace || ''}/${node.name}`);
      setActiveTab('diff');
      if (diffItems.length === 0 && !diffLoading) void loadDiff();
    },
    [diffItems.length, diffLoading, loadDiff, setSelectedDiffKey],
  );

  // Build true hierarchical tree from parentRefs (V-06).
  const hierarchicalTreeData = useMemo<TreeDataType[]>(
    () => buildHierarchicalArgoTree(treeNodes, canViewK8sWorkload, openWorkloadNode),
    [canViewK8sWorkload, openWorkloadNode, treeNodes],
  );

  const historyColumns = useMemo<ColumnProps<ArgoCDSyncHistoryRow>[]>(
    () => buildArgoHistoryColumns(t, canManage, (rev) => void handleInlineRollback(rev)),
    [canManage, handleInlineRollback, t],
  );

  const effectiveSync = syncStatus?.syncStatus || app?.syncStatus || app?.status || '-';
  const effectiveHealth = syncStatus?.healthStatus || app?.healthStatus || '-';
  const operationPhase = syncStatus?.operationPhase || '';
  const latestHistory = historyItems[0] ?? null;
  const feedbackState = useMemo<ArgoFeedbackState>(
    () =>
      computeArgoFeedbackState({
        operationPhase,
        effectiveSync,
        effectiveHealth,
        lastError: app?.lastError,
        modifiedDiffCount,
      }),
    [app?.lastError, effectiveHealth, effectiveSync, modifiedDiffCount, operationPhase],
  );

  const feedbackMessage = useMemo(
    () =>
      computeArgoFeedbackMessage({
        feedbackState,
        syncStatus,
        app,
        latestHistory,
        modifiedDiffCount,
        t,
      }),
    [app, feedbackState, latestHistory, modifiedDiffCount, syncStatus, t],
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
        <Tabs activeTab={activeTab} onChange={(val) => setActiveTab(val as ArgoDetailTab)}>
          <Tabs.TabPane key="overview" title={t(key('detail.tabOverview'))}>
            <ArgoOverviewTabPanel
              app={app}
              serverName={serverName}
              treeCount={treeNodes.length}
              syncStatus={syncStatus}
              effectiveSync={effectiveSync}
              effectiveHealth={effectiveHealth}
              operationPhase={operationPhase}
              feedbackState={feedbackState}
              feedbackMessage={feedbackMessage}
              modifiedDiffCount={modifiedDiffCount}
              latestHistory={latestHistory}
              canManage={canManage}
              canViewK8sWorkload={canViewK8sWorkload}
              revision={revision}
              prune={prune}
              dryRun={dryRun}
              syncing={syncing}
              onChangeRevision={setRevision}
              onChangePrune={setPrune}
              onChangeDryRun={setDryRun}
              onSync={() => void handleSync()}
              onViewDiff={() => {
                setOnlyModifiedDiff(modifiedDiffCount > 0);
                setActiveTab('diff');
              }}
              onViewHistory={() => setActiveTab('history')}
              onOpenNamespaceWorkloads={(ns) =>
                navigate(`/business/k8s/workload?namespace=${encodeURIComponent(ns)}`)
              }
            />
          </Tabs.TabPane>

          <Tabs.TabPane
            key="tree"
            title={`${t(key('detail.tabResourceTree'))} (${treeNodes.length})`}
          >
            <ArgoResourceTreeTabPanel
              app={app}
              treeNodes={treeNodes}
              treeLoading={treeLoading}
              treeViewMode={treeViewMode}
              hierarchicalTreeData={hierarchicalTreeData}
              effectiveSync={effectiveSync}
              effectiveHealth={effectiveHealth}
              diffItems={diffItems}
              canViewK8sWorkload={canViewK8sWorkload}
              onChangeMode={setTreeViewMode}
              onRefresh={() => void loadTree()}
              onSelectFlowResource={handleSelectFlowResource}
              onSelectMatchedDiffKey={(chosen) => {
                setSelectedDiffKey(chosen);
                setActiveTab('diff');
              }}
              onOpenWorkload={openWorkloadNode}
            />
          </Tabs.TabPane>

          <Tabs.TabPane
            key="diff"
            title={`${t(key('detail.tabManifestDiff'))} (${diffItems.length})`}
          >
            <ArgoManifestDiffTabPanel
              diffItems={diffItems}
              visibleDiffItems={visibleDiffItems}
              currentDiff={currentDiff}
              diffLoading={diffLoading}
              onlyModifiedDiff={onlyModifiedDiff}
              modifiedDiffCount={modifiedDiffCount}
              onToggleOnlyModified={setOnlyModifiedDiff}
              onSelectDiffKey={setSelectedDiffKey}
              onRefresh={() => void loadDiff()}
            />
          </Tabs.TabPane>

          <Tabs.TabPane
            key="history"
            title={`${t(key('detail.tabHistory'))} (${historyItems.length})`}
          >
            <ArgoHistoryTabPanel
              historyItems={historyItems}
              historyLoading={historyLoading}
              historyColumns={historyColumns}
              onRefresh={() => void loadHistory()}
            />
          </Tabs.TabPane>
        </Tabs>
      ) : null}
    </AppDrawer>
  );
}
