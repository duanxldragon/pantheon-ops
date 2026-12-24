import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Message,
  Popconfirm,
  Select,
  Space,
  Typography,
} from '@arco-design/web-react';
import {
  IconDesktop,
  IconDelete,
  IconEdit,
  IconExclamationCircle,
  IconPlus,
  IconRefresh,
  IconSync,
} from '@arco-design/web-react/icon';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import {
  AppTable,
  GovernanceInsightDrawer,
  GovernanceRailSummary,
  GovernanceRailToggleButton,
  GovernanceSummaryBar,
  ListHeaderActions,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  SearchToolbar,
  Status,
  TableBatchActionBar,
} from '../../../../components';
import { formatDateTime } from '../../../../core/format/dateTime';
import { usePermission } from '../../../../hooks/usePermission';
import { requestErrorKey } from '../host/requestErrorKey';
import { hostStatusTone } from '../host/statusTone';
import {
  createAgent,
  deleteAgent,
  getAgentList,
  rotateAgentToken,
  setAgentStatus,
  updateAgent,
} from './api';
import CmdbAgentFormModal from './CmdbAgentFormModal';
import CmdbAgentTokenModal, { type AgentTokenModalMode } from './CmdbAgentTokenModal';
import {
  agentHealth,
  agentHealthLabelKey,
  agentHostStatusLabelKey,
  agentStatusLabelKey,
  agentStatusTone,
  type AgentPayload,
  type AgentRow,
} from './agentDsl';
import '../../../../assets/list-page.css';
import '../cmdb.css';

interface TokenModalState {
  visible: boolean;
  mode: AgentTokenModalMode;
  agentName: string;
  token: string;
  tokenHint: string;
}

const CLOSED_TOKEN_MODAL: TokenModalState = {
  visible: false,
  mode: 'guide',
  agentName: '',
  token: '',
  tokenHint: '',
};

function AgentTablePanel({
  loading,
  error,
  data,
  columns,
  onRetry,
}: Readonly<{
  loading: boolean;
  error: unknown;
  data: AgentRow[];
  columns: ColumnProps<AgentRow>[];
  onRetry: () => void | Promise<void>;
}>) {
  const { t } = useTranslation();
  if (loading && data.length === 0) {
    return (
      <Card className="page-panel system-list__table-card">
        <PageLoading />
      </Card>
    );
  }
  if (!loading && error && data.length === 0) {
    return (
      <Card className="page-panel system-list__table-card">
        <PageError
          description={t(requestErrorKey(error), { defaultValue: t('common.loadFailedDesc') })}
          onRetry={onRetry}
        />
      </Card>
    );
  }
  if (!loading && !error && data.length === 0) {
    return (
      <Card className="page-panel system-list__table-card">
        <PageEmpty description={t('business.cmdb.agent.empty')} />
      </Card>
    );
  }
  return (
    <Card className="page-panel system-list__table-card">
      <AppTable
        className="system-list__table"
        columns={columns}
        data={data}
        loading={loading}
        rowKey="id"
        pagination={false}
        scroll={{ x: 'max-content' }}
      />
    </Card>
  );
}

export default function CmdbAgentList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const [data, setData] = useState<AgentRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [railExpanded, setRailExpanded] = useState(false);
  const [formVisible, setFormVisible] = useState(false);
  const [editing, setEditing] = useState<AgentRow | null>(null);
  const [tokenModal, setTokenModal] = useState<TokenModalState>(CLOSED_TOKEN_MODAL);
  const [statePendingId, setStatePendingId] = useState<number | null>(null);
  const [rotatePendingId, setRotatePendingId] = useState<number | null>(null);
  const requestSeqRef = useRef(0);

  const canView = hasPerm('business:cmdb:agent:view');
  const canCreate = hasPerm('business:cmdb:agent:create');
  const canUpdate = hasPerm('business:cmdb:agent:update');
  const canDelete = hasPerm('business:cmdb:agent:delete');
  const canViewHosts = hasPerm('business:cmdb:host:view');

  const translateKey = useCallback(
    (key: string) => (key ? t(key, { defaultValue: t('request.failed') }) : ''),
    [t],
  );

  const loadData = useCallback(async () => {
    const requestId = ++requestSeqRef.current;
    if (!canView) {
      setData([]);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const rows = await getAgentList({
        keyword: keyword || undefined,
        status: statusFilter || undefined,
      });
      if (requestId !== requestSeqRef.current) {
        return;
      }
      setData(rows);
    } catch (loadError) {
      if (requestId !== requestSeqRef.current) {
        return;
      }
      setData([]);
      setError(loadError);
      Message.error(t('common.loadFailed'));
    } finally {
      if (requestId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [canView, keyword, statusFilter, t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData, reloadToken]);

  const openCreate = useCallback(() => {
    setEditing(null);
    setFormVisible(true);
  }, []);

  const openEdit = useCallback((row: AgentRow) => {
    setEditing(row);
    setFormVisible(true);
  }, []);

  const closeForm = useCallback(() => {
    setFormVisible(false);
    setEditing(null);
  }, []);

  const openTokenModal = useCallback((mode: AgentTokenModalMode, row?: AgentRow | null) => {
    setTokenModal({
      visible: true,
      mode,
      agentName: row?.name || '',
      token: row?.token || '',
      tokenHint: row?.tokenHint || '',
    });
  }, []);

  const closeTokenModal = useCallback(() => {
    setTokenModal(CLOSED_TOKEN_MODAL);
  }, []);

  const handleSubmit = useCallback(
    async (payload: AgentPayload) => {
      if (editing) {
        await updateAgent(editing.id, payload);
        Message.success(t('common.updateSuccess'));
        setFormVisible(false);
        setEditing(null);
        setReloadToken((value) => value + 1);
        return;
      }
      const created = await createAgent(payload);
      Message.success(t('common.createSuccess'));
      setFormVisible(false);
      setEditing(null);
      openTokenModal('created', created);
      setReloadToken((value) => value + 1);
    },
    [editing, openTokenModal, t],
  );

  const toggleState = useCallback(
    async (row: AgentRow) => {
      if (statePendingId !== null) {
        return;
      }
      setStatePendingId(row.id);
      try {
        const nextStatus = row.status === 'active' ? 'disabled' : 'active';
        await setAgentStatus(row.id, nextStatus);
        Message.success(t('common.updateSuccess'));
        setReloadToken((value) => value + 1);
      } catch (stateError) {
        Message.error(translateKey(requestErrorKey(stateError)));
      } finally {
        setStatePendingId(null);
      }
    },
    [statePendingId, t, translateKey],
  );

  const rotateToken = useCallback(
    async (row: AgentRow) => {
      if (rotatePendingId !== null) {
        return;
      }
      setRotatePendingId(row.id);
      try {
        const rotated = await rotateAgentToken(row.id);
        Message.success(t('business.cmdb.agent.rotateSuccess'));
        openTokenModal('rotated', rotated);
        setReloadToken((value) => value + 1);
      } catch (rotateError) {
        Message.error(translateKey(requestErrorKey(rotateError)));
      } finally {
        setRotatePendingId(null);
      }
    },
    [openTokenModal, rotatePendingId, t, translateKey],
  );

  const removeRow = useCallback(
    async (row: AgentRow) => {
      try {
        await deleteAgent(row.id);
        Message.success(t('common.deleteSuccess'));
        setReloadToken((value) => value + 1);
      } catch (deleteError) {
        Message.error(translateKey(requestErrorKey(deleteError)));
      }
    },
    [t, translateKey],
  );

  const columns = useMemo<ColumnProps<AgentRow>[]>(
    () => [
      {
        title: t('business.cmdb.agent.column.name'),
        dataIndex: 'name',
        width: 210,
        fixed: 'left',
        render: (value: string) => (
          <Typography.Text className="cmdb-agent-name">{value}</Typography.Text>
        ),
      },
      {
        title: t('business.cmdb.agent.column.host'),
        dataIndex: 'hostName',
        width: 230,
        render: (_: unknown, row) =>
          row.hostName ? (
            <Space direction="vertical" size={2}>
              <Link to={`/business/cmdb/host/${row.hostId}`}>{row.hostName}</Link>
              <Space size={6} wrap>
                <Typography.Text type="secondary" className="cmdb-agent-desc">
                  {row.hostIp}
                </Typography.Text>
                <Status
                  status={hostStatusTone(row.hostStatus)}
                  label={t(agentHostStatusLabelKey(row.hostStatus))}
                  size="small"
                />
              </Space>
            </Space>
          ) : (
            <Typography.Text type="secondary">
              {t('business.cmdb.agent.hostUnavailable')}
            </Typography.Text>
          ),
      },
      {
        title: t('business.cmdb.agent.column.status'),
        dataIndex: 'status',
        width: 110,
        render: (value: AgentRow['status']) => (
          <Status status={agentStatusTone(value)} label={t(agentStatusLabelKey(value))} size="small" />
        ),
      },
      {
        title: t('business.cmdb.agent.column.health'),
        key: 'health',
        width: 180,
        render: (_: unknown, row) => {
          const health = agentHealth(row);
          return (
            <Space direction="vertical" size={2}>
              <Status status={health.tone} label={t(agentHealthLabelKey(health.level))} size="small" />
              <Typography.Text type="secondary" className="cmdb-agent-desc">
                {row.lastReportAt
                  ? formatDateTime(row.lastReportAt)
                  : t('business.cmdb.agent.neverReported')}
              </Typography.Text>
            </Space>
          );
        },
      },
      {
        title: t('business.cmdb.agent.column.reportCount'),
        dataIndex: 'reportCount',
        width: 100,
      },
      {
        title: t('business.cmdb.agent.column.agentVersion'),
        dataIndex: 'lastAgentVersion',
        width: 160,
        render: (value: string) => value || '-',
      },
      {
        title: t('business.cmdb.agent.column.tokenHint'),
        dataIndex: 'tokenHint',
        width: 190,
        render: (value: string) => <Typography.Text code>{value || '-'}</Typography.Text>,
      },
      {
        title: t('business.cmdb.agent.column.updatedAt'),
        dataIndex: 'updatedAt',
        width: 180,
        render: (value: string) => (value ? formatDateTime(value) : '-'),
      },
      {
        title: t('common.action'),
        key: 'action',
        fixed: 'right',
        width: 360,
        render: (_: unknown, row) => (
          <Space size={2} wrap>
            <Button
              type="text"
              size="small"
              icon={<IconDesktop />}
              onClick={() => openTokenModal('guide', row)}
            >
              {t('business.cmdb.agent.action.guide')}
            </Button>
            {canUpdate ? (
              <Popconfirm
                title={t('business.cmdb.agent.rotateConfirm')}
                okText={t('business.cmdb.agent.action.rotate')}
                onOk={() => void rotateToken(row)}
              >
                <Button
                  type="text"
                  size="small"
                  icon={<IconSync />}
                  loading={rotatePendingId === row.id}
                  disabled={rotatePendingId !== null && rotatePendingId !== row.id}
                >
                  {t('business.cmdb.agent.action.rotate')}
                </Button>
              </Popconfirm>
            ) : null}
            {canUpdate ? (
              <Button
                type="text"
                size="small"
                icon={row.status === 'active' ? <IconExclamationCircle /> : <IconRefresh />}
                loading={statePendingId === row.id}
                disabled={statePendingId !== null && statePendingId !== row.id}
                onClick={() => void toggleState(row)}
              >
                {row.status === 'active'
                  ? t('business.cmdb.agent.action.disable')
                  : t('business.cmdb.agent.action.enable')}
              </Button>
            ) : null}
            {canUpdate && canViewHosts ? (
              <Button
                type="text"
                size="small"
                icon={<IconEdit />}
                onClick={() => openEdit(row)}
              >
                {t('common.edit')}
              </Button>
            ) : null}
            {canDelete ? (
              <Popconfirm
                title={t('business.cmdb.agent.deleteConfirm')}
                okText={t('common.delete')}
                onOk={() => removeRow(row)}
              >
                <Button type="text" size="small" status="danger" icon={<IconDelete />}>
                  {t('common.delete')}
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        ),
      },
    ],
    [
      canDelete,
      canUpdate,
      canViewHosts,
      openEdit,
      openTokenModal,
      removeRow,
      rotatePendingId,
      rotateToken,
      statePendingId,
      t,
      toggleState,
    ],
  );

  const metrics = useMemo(() => {
    const active = data.filter((item) => item.status === 'active').length;
    const online = data.filter((item) => agentHealth(item).level === 'online').length;
    return [
      { key: 'total', label: t('business.cmdb.agent.metric.total'), value: data.length },
      { key: 'active', label: t('business.cmdb.agent.metric.active'), value: active },
      { key: 'online', label: t('business.cmdb.agent.metric.online'), value: online },
      {
        key: 'attention',
        label: t('business.cmdb.agent.metric.attention'),
        value: data.length - online,
      },
    ];
  }, [data, t]);

  const summaryItems = useMemo(() => {
    const online = data.filter((item) => agentHealth(item).level === 'online').length;
    const stale = data.filter((item) => agentHealth(item).level === 'stale').length;
    const never = data.filter((item) => agentHealth(item).level === 'never').length;
    const disabled = data.filter((item) => item.status === 'disabled').length;
    return [
      {
        label: t('business.cmdb.agent.rail.scope'),
        value: t('business.cmdb.agent.rail.scopeValue'),
        description: t('business.cmdb.agent.rail.scopeHint'),
      },
      {
        label: t('business.cmdb.agent.metric.online'),
        value: online,
        description: t('business.cmdb.agent.rail.onlineHint'),
      },
      {
        label: t('business.cmdb.agent.rail.attention'),
        value: stale + never + disabled,
        description: t('business.cmdb.agent.rail.attentionHint'),
      },
      {
        label: t('business.cmdb.agent.token.titleGuide'),
        value: '/api/v1/business/cmdb/agent/report',
        description: t('business.cmdb.agent.rail.guideDesc'),
      },
    ];
  }, [data, t]);

  const hasActiveFilters = Boolean(keyword || statusFilter);

  if (!canView) {
    return (
      <PageContainer>
        <Alert type="warning" content={t('business.cmdb.agent.forbidden')} />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          icon={<IconDesktop />}
          title={t('business.cmdb.agent.title')}
          description={t('business.cmdb.agent.description')}
          metrics={metrics}
          action={
            <GovernanceRailToggleButton
              expanded={railExpanded}
              onToggle={() => setRailExpanded((value) => !value)}
            >
              {t('business.cmdb.agent.rail.summaryTitle')}
            </GovernanceRailToggleButton>
          }
        />
        <SearchToolbar
          keyword={keyword}
          keywordPlaceholder={t('business.cmdb.agent.searchPlaceholder')}
          onKeywordChange={setKeyword}
          inlineFilters={
            <Select
              value={statusFilter || undefined}
              allowClear
              placeholder={t('business.cmdb.agent.filter.status')}
              onChange={(value) => setStatusFilter(value || '')}
            >
              <Select.Option value="active">
                {t('business.cmdb.agent.status.active')}
              </Select.Option>
              <Select.Option value="disabled">
                {t('business.cmdb.agent.status.disabled')}
              </Select.Option>
            </Select>
          }
          hasActiveFilters={hasActiveFilters}
          onClearAll={() => {
            setKeyword('');
            setStatusFilter('');
          }}
        />
        <TableBatchActionBar
          selectedCount={0}
          selectedText=""
          clearText=""
          showSelectionSummary={false}
          onClear={() => undefined}
          prefixActions={
            <ListHeaderActions
              utility={
                <Button icon={<IconDesktop />} onClick={() => openTokenModal('guide', null)}>
                  {t('business.cmdb.agent.action.guide')}
                </Button>
              }
              primary={
                canCreate && canViewHosts ? (
                  <Button type="primary" icon={<IconPlus />} onClick={openCreate}>
                    {t('common.add')}
                  </Button>
                ) : undefined
              }
            />
          }
        />
        <AgentTablePanel
          loading={loading}
          error={error}
          data={data}
          columns={columns}
          onRetry={loadData}
        />
      </Space>
      <GovernanceInsightDrawer
        title={t('business.cmdb.agent.rail.summaryTitle')}
        visible={railExpanded}
        onClose={() => setRailExpanded(false)}
        noteTitle={t('business.cmdb.agent.rail.noteTitle')}
        noteDescription={t('business.cmdb.agent.rail.noteDesc')}
      >
        <GovernanceRailSummary items={summaryItems} />
      </GovernanceInsightDrawer>
      <CmdbAgentFormModal
        visible={formVisible}
        agent={editing}
        onClose={closeForm}
        onSubmit={handleSubmit}
      />
      <CmdbAgentTokenModal
        visible={tokenModal.visible}
        mode={tokenModal.mode}
        agentName={tokenModal.agentName}
        token={tokenModal.token}
        tokenHint={tokenModal.tokenHint}
        onClose={closeTokenModal}
      />
    </PageContainer>
  );
}
