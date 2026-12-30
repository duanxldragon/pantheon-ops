import { useState, useEffect, useCallback, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Card, Button, Dropdown, Menu, Tag, Space, Select, Message, Input } from '@arco-design/web-react';
import type { ColumnProps, SorterInfo } from '@arco-design/web-react/es/Table/interface';
import {
  IconPlus,
  IconEdit,
  IconDelete,
  IconDownload,
  IconCode,
  IconEye,
  IconDesktop,
  IconMore,
} from '@arco-design/web-react/icon';
import {
  AppModal,
  AppTable,
  buildStandardPagination,
  SearchToolbar,
  GovernanceInsightDrawer,
  GovernanceRailSummary,
  GovernanceRailToggleButton,
  GovernanceSummaryBar,
  ImportCsvButton,
  ListHeaderActions,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  Status,
  SystemRowActions,
  TableBatchActionBar,
  TABLE_ACTION_COLUMN_WIDTH,
  showAppModalConfirm,
  showAppModalError,
  useGovernanceRail,
} from '../../../../components';
import {
  batchUpdateHostLabels,
  createHost,
  deleteHost,
  downloadHostImportTemplate,
  exportHosts,
  getHostList,
  importHosts,
  previewHosts,
  updateHost,
} from './api';
import type { CreateHostPayload, HostImportPreview, HostListQuery, HostRow } from './api';
import { getBizScopeOptions, type BizScopeOptionItem } from '../../bizscope/api';
import { getGroupList } from '../group/api';
import { getLabelSchemaOptions, type LabelSchemaRow } from '../label/api';
import {
  countActiveHostFilters,
  flattenGroupOptions,
  resolveHostSort,
  type GroupFilterOption,
  type HostSortableField,
} from './hostListQuery';
import { showImportResult } from '../../../../api/importExport';
import { usePermission } from '../../../../hooks/usePermission';
import { formatDateTime } from '../../../../core/format/dateTime';
import { hostReliability } from './reliability';
import { hostStatusTone, reliabilityStatusTone } from './statusTone';
import CmdbHostForm from './CmdbHostForm';
import { loadCmdbIntegrationState } from './integration';
import CmdbBatchCommandModal from './CmdbBatchCommandModal';
import CmdbBatchInspectionModal from './CmdbBatchInspectionModal';
import type { BatchHostTarget } from './hostBatch';
import { HostBatchActionButtons } from './CmdbBatchModalParts';
import '../../../../assets/list-page.css';
import '../../shared/ops-shared.css';
import '../cmdb.css';

const osColorMap: Record<string, string> = {
  linux: 'blue',
  windows: 'arcoblue',
};

interface BuildHostColumnsOptions {
  t: TFunction;
  canUpdate: boolean;
  canDelete: boolean;
  canCollect: boolean;
  sortBy?: HostSortableField;
  sortOrder?: 'asc' | 'desc';
  openDetail: (id: number) => void;
  handleEdit: (row: HostRow) => void;
  handleDelete: (id: number) => void;
  navigate: (to: string) => void;
}

function buildHostColumns({
  t,
  canUpdate,
  canDelete,
  canCollect,
  sortBy,
  sortOrder,
  openDetail,
  handleEdit,
  handleDelete,
  navigate,
}: BuildHostColumnsOptions): ColumnProps<HostRow>[] {
  const sortOrderFor = (field: HostSortableField) => {
    if (sortBy !== field || !sortOrder) {
      return undefined;
    }
    return sortOrder === 'asc' ? 'ascend' : 'descend';
  };
  return [
    {
      title: t('business.cmdb.host.hostname'),
      dataIndex: 'hostname',
      width: 150,
      sorter: true,
      sortOrder: sortOrderFor('hostname'),
      render: (_: unknown, row: HostRow) => (
        <Link to={`/business/cmdb/host/${row.id}`}>{row.hostname}</Link>
      ),
    },
    {
      title: t('business.cmdb.host.ip'),
      dataIndex: 'ip',
      width: 140,
      sorter: true,
      sortOrder: sortOrderFor('ip'),
    },
    {
      title: t('business.cmdb.host.os'),
      dataIndex: 'os',
      width: 180,
      sorter: true,
      sortOrder: sortOrderFor('os'),
      render: (_: unknown, row: HostRow) => (
        <Space direction="vertical" size={2}>
          <Tag color={osColorMap[row.os] || 'gray'}>{t(`business.cmdb.host.os.${row.os}`)}</Tag>
          <span className="ops-text-tertiary-caption">{row.osVersion || '-'}</span>
        </Space>
      ),
    },
    {
      title: t('business.cmdb.host.status'),
      dataIndex: 'status',
      width: 100,
      sorter: true,
      sortOrder: sortOrderFor('status'),
      render: (_: unknown, row: HostRow) => (
        <Status
          status={hostStatusTone(row.status)}
          label={t(`business.cmdb.host.status.${row.status}`)}
          size="small"
        />
      ),
    },
    {
      title: t('business.cmdb.host.source'),
      dataIndex: 'sourceType',
      width: 110,
      render: (_: unknown, row: HostRow) => (
        <Tag color={row.sourceType === 'import' ? 'purple' : 'gray'}>
          {t(`business.cmdb.host.source.${row.sourceType === 'import' ? 'import' : 'manual'}`)}
        </Tag>
      ),
    },
    {
      title: t('business.cmdb.host.reliability'),
      dataIndex: 'connectivityState',
      width: 150,
      sorter: true,
      sortOrder: sortOrderFor('connectivityState'),
      render: (_: unknown, row: HostRow) => {
        const reliability = hostReliability(row);
        return (
          <Space direction="vertical" size={2}>
            <Status
              status={reliabilityStatusTone(reliability.tone)}
              label={t(`business.cmdb.host.reliability.${reliability.level}`)}
              size="small"
            />
            <span className="ops-text-tertiary-caption">
              {row.connectivityObservedAt
                ? formatDateTime(row.connectivityObservedAt)
                : t('business.cmdb.host.reliability.unknown')}
            </span>
          </Space>
        );
      },
    },
    {
      title: t('business.cmdb.host.businessScope'),
      dataIndex: 'businessScopeName',
      width: 180,
      sorter: true,
      sortOrder: sortOrderFor('businessScopeName'),
      render: (_: unknown, row: HostRow) =>
        row.businessScopeName ? (
          <Space direction="vertical" size={2}>
            <span>{row.businessScopeName}</span>
            <span className="ops-text-tertiary-caption">{row.businessScopeCode || '-'}</span>
          </Space>
        ) : (
          '-'
        ),
    },
    {
      title: t('business.cmdb.host.matchedGroups'),
      dataIndex: 'matchedGroups',
      width: 220,
      render: (_: unknown, row: HostRow) =>
        row.matchedGroups?.length ? (
          <Space wrap size={4}>
            {row.matchedGroups.slice(0, 3).map((group) => (
              <Tag key={group.id} color="arcoblue">
                {group.name}
              </Tag>
            ))}
            {row.matchedGroups.length > 3 ? (
              <Tag color="gray">+{row.matchedGroups.length - 3}</Tag>
            ) : null}
          </Space>
        ) : (
          '-'
        ),
    },
    {
      title: t('business.cmdb.host.labels'),
      dataIndex: 'labelValues',
      width: 200,
      render: (_: unknown, row: HostRow) =>
        row.labelValues?.length ? (
          <Space wrap size={4}>
            {row.labelValues.map((l) => (
              <Tag key={`${l.key}-${l.val}`} size="small">
                {l.key}={l.val}
              </Tag>
            ))}
          </Space>
        ) : (
          '-'
        ),
    },
    {
      title: t('common.action'),
      key: 'action',
      fixed: 'right',
      width: TABLE_ACTION_COLUMN_WIDTH.medium,
      render: (_: unknown, row: HostRow) => (
        <SystemRowActions
          maxInlineActions={1}
          actions={[
            {
              key: 'detail',
              text: t('common.detail'),
              icon: <IconEye />,
              onClick: () => openDetail(row.id),
            },
            {
              key: 'edit',
              text: t('common.edit'),
              icon: <IconEdit />,
              hidden: !canUpdate,
              onClick: () => handleEdit(row),
            },
            {
              key: 'collect',
              text: t('business.cmdb.host.collect'),
              icon: <IconCode />,
              hidden: !(canCollect && row.os === 'linux'),
              onClick: () => navigate(`/business/cmdb/host/${row.id}?collect=1`),
            },
            {
              key: 'delete',
              text: t('common.delete'),
              icon: <IconDelete />,
              status: 'danger',
              hidden: !canDelete,
              confirm: {
                title: t('business.cmdb.host.deleteConfirm'),
                onOk: () => handleDelete(row.id),
              },
            },
          ]}
        />
      ),
    },
  ];
}

interface AsyncContentStateProps {
  readonly loading: boolean;
  readonly error: unknown;
  readonly empty: boolean;
  readonly emptyText: string;
  readonly failedText: string;
  readonly onRetry: () => void;
  readonly children: ReactNode;
}

function AsyncContentState({
  loading,
  error,
  empty,
  emptyText,
  failedText,
  onRetry,
  children,
}: AsyncContentStateProps) {
  if (loading) {
    return <PageLoading />;
  }
  if (error) {
    return <PageError description={failedText} onRetry={onRetry} />;
  }
  if (empty) {
    return <PageEmpty description={emptyText} />;
  }
  return <>{children}</>;
}

function initialHostQuery(search: string): HostListQuery {
  // Business-scope and label deep links land here with the filter already applied.
  const params = new URLSearchParams(search);
  const scopeId = Number(params.get('businessScopeId') || 0);
  const labelKey = (params.get('labelKey') || '').trim();
  const labelValue = (params.get('labelValue') || '').trim();
  const next: HostListQuery = { page: 1, pageSize: 10 };
  if (Number.isSafeInteger(scopeId) && scopeId > 0) {
    next.businessScopeId = scopeId;
  }
  if (labelKey) {
    next.labelKey = labelKey;
    if (labelValue) {
      next.labelValue = labelValue;
    }
  }
  return next;
}

interface HostImportPreviewModalProps {
  readonly importPreview: { file: File; preview: HostImportPreview } | null;
  readonly importSubmitting: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
  readonly translatePreviewError: (message: string) => string;
  readonly t: TFunction;
}

function HostImportPreviewModal({
  importPreview,
  importSubmitting,
  onCancel,
  onConfirm,
  translatePreviewError,
  t,
}: HostImportPreviewModalProps) {
  return (
    <AppModal
      visible={Boolean(importPreview)}
      onCancel={onCancel}
      title={t('business.cmdb.host.importPreviewTitle')}
      footer={null}
      size="lg"
    >
      {importPreview ? (
        <Space direction="vertical" size={12} className="cmdb-page__preview">
          <Space wrap size={12}>
            <Tag color="blue">
              {t('business.cmdb.host.importPreviewTotal')}: {importPreview.preview.total}
            </Tag>
            <Tag color="green">
              {t('business.cmdb.host.importPreviewCreate')}: {importPreview.preview.create}
            </Tag>
            <Tag color="arcoblue">
              {t('business.cmdb.host.importPreviewUpdate')}: {importPreview.preview.update}
            </Tag>
            <Tag color={importPreview.preview.failed > 0 ? 'red' : 'gray'}>
              {t('business.cmdb.host.importPreviewFailed')}: {importPreview.preview.failed}
            </Tag>
          </Space>
          {importPreview.preview.failed > 0 ? (
            <>
              <Alert
                type="warning"
                content={t('business.cmdb.host.importPreviewBlocked')}
              />
              <AppTable
                rowKey={(row) => `${row.row}-${row.field}-${row.message}`}
                columns={[
                  {
                    title: t('common.importErrorRow'),
                    dataIndex: 'row',
                    width: 90,
                    render: (value: number) => value,
                  },
                  {
                    title: t('common.importErrorField'),
                    dataIndex: 'field',
                    width: 150,
                  },
                  {
                    title: t('common.importErrorMessage'),
                    dataIndex: 'message',
                    render: (value: string) => translatePreviewError(value),
                  },
                ]}
                data={importPreview.preview.errors}
                pagination={false}
                size="small"
                scroll={{ y: 260 }}
              />
            </>
          ) : (
            <Alert
              type="success"
              content={t('business.cmdb.host.importPreviewNoErrors')}
            />
          )}
          <Space className="cmdb-page__preview-actions">
            <Button
              onClick={() => onCancel()}
              disabled={importSubmitting}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="primary"
              loading={importSubmitting}
              disabled={importPreview.preview.failed > 0}
              onClick={() => onConfirm()}
            >
              {t('business.cmdb.host.importPreviewConfirm')}
            </Button>
          </Space>
        </Space>
      ) : null}
    </AppModal>
  );
}

export default function CmdbHostList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const navigate = useNavigate();
  const location = useLocation();
  const governanceRail = useGovernanceRail();

  const [data, setData] = useState<HostRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState<HostListQuery>(() => initialHostQuery(location.search));
  const [visible, setVisible] = useState(false);
  const [editing, setEditing] = useState<HostRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [scopeOptions, setScopeOptions] = useState<BizScopeOptionItem[]>([]);
  const [ownershipEnabled, setOwnershipEnabled] = useState(true);
  const [groupOptions, setGroupOptions] = useState<GroupFilterOption[]>([]);
  const [labelSchemas, setLabelSchemas] = useState<LabelSchemaRow[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Array<string | number>>([]);
  const [hostNameById, setHostNameById] = useState<Record<number, string>>({});
  const [batchCommandVisible, setBatchCommandVisible] = useState(false);
  const [batchInspectionVisible, setBatchInspectionVisible] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [importPreview, setImportPreview] = useState<{
    file: File;
    preview: HostImportPreview;
  } | null>(null);
  const [importPreviewLoading, setImportPreviewLoading] = useState(false);
  const [importSubmitting, setImportSubmitting] = useState(false);
  const [batchLabelVisible, setBatchLabelVisible] = useState(false);
  const [batchAddKey, setBatchAddKey] = useState('');
  const [batchAddVal, setBatchAddVal] = useState('');
  const [batchRemoveKeys, setBatchRemoveKeys] = useState('');

  const canCreate = hasPerm('business:cmdb:host:create');
  const canUpdate = hasPerm('business:cmdb:host:update');
  const canDelete = hasPerm('business:cmdb:host:delete');
  const canCollect = hasPerm('business:cmdb:host:collect');
  const canExport = hasPerm('business:cmdb:host:export');
  const canImport = hasPerm('business:cmdb:host:import');
  const canCommand = hasPerm('business:cmdb:host:command-exec');
  const canInspect = hasPerm('business:cmdb:host:inspect');
  const canReadGovernance = hasPerm('business:module-governance:view');

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(async () => {
      const state = await loadCmdbIntegrationState(canReadGovernance);
      if (!cancelled) {
        setOwnershipEnabled(state.ownershipEnabled);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [canReadGovernance]);

  const loadData = useCallback(
    async (nextQuery = query) => {
      setLoading(true);
      setError(null);
      try {
        const result = await getHostList(nextQuery);
        setData(result.items);
        setTotal(result.total);
        setHostNameById((previous) => {
          let changed = false;
          const next = { ...previous };
          for (const item of result.items) {
            if (next[item.id] !== item.hostname) {
              next[item.id] = item.hostname;
              changed = true;
            }
          }
          return changed ? next : previous;
        });
      } catch (err) {
        setError(err);
        Message.error(t('common.loadFailed'));
      } finally {
        setLoading(false);
      }
    },
    [query, t],
  );

  useEffect(() => {
    queueMicrotask(() => {
      loadData();
    });
  }, [loadData]);

  useEffect(() => {
    queueMicrotask(async () => {
      const [scopes, groups, labels] = await Promise.allSettled([
        getBizScopeOptions(),
        getGroupList(),
        getLabelSchemaOptions({ status: 'enabled' }),
      ]);
      setScopeOptions(scopes.status === 'fulfilled' ? scopes.value : []);
      setGroupOptions(groups.status === 'fulfilled' ? flattenGroupOptions(groups.value) : []);
      setLabelSchemas(labels.status === 'fulfilled' ? labels.value : []);
    });
  }, []);

  const selectedBatchHosts = useMemo<BatchHostTarget[]>(
    () =>
      selectedRowKeys
        .map((key) => {
          const id = Number(key);
          return { id, hostname: hostNameById[id] || `#${id}` };
        })
        .filter((host) => Number.isSafeInteger(host.id) && host.id > 0),
    [hostNameById, selectedRowKeys],
  );

  const selectedLabelValues = useMemo(() => {
    if (!query.labelKey) {
      return [];
    }
    return labelSchemas.find((schema) => schema.key === query.labelKey)?.options || [];
  }, [labelSchemas, query.labelKey]);

  const updateQuery = (patch: Partial<HostListQuery>) => {
    setSelectedRowKeys([]);
    setQuery((prev) => ({
      ...prev,
      page: 1,
      ...patch,
    }));
  };

  const handleReset = () => {
    setSelectedRowKeys([]);
    setQuery({ page: 1, pageSize: 10 });
  };

  const heroStats = useMemo(
    () => [
      {
        key: 'total',
        label: t('business.cmdb.host.hero.total'),
        value: total,
        hint: t('business.cmdb.host.hero.totalHint'),
      },
      {
        key: 'online',
        label: t('business.cmdb.host.hero.online'),
        value: data.filter((item) => item.status === 'online').length,
        hint: t('business.cmdb.host.hero.onlineHint'),
      },
      {
        key: 'maintenance',
        label: t('business.cmdb.host.hero.maintenance'),
        value: data.filter((item) => item.status === 'maintenance').length,
        hint: t('business.cmdb.host.hero.maintenanceHint'),
      },
      {
        key: 'assigned',
        label: t('business.cmdb.host.hero.assigned'),
        value: data.filter((item) => item.status === 'assigned').length,
        hint: t('business.cmdb.host.hero.assignedHint'),
      },
      {
        key: 'os',
        label: t('business.cmdb.host.hero.osSummary'),
        value: data.length
          ? `${t('business.cmdb.host.os.linux')} ${data.filter((item) => item.os === 'linux').length} / ${t('business.cmdb.host.os.windows')} ${data.filter((item) => item.os === 'windows').length}`
          : '-',
        hint: t('business.cmdb.host.hero.osSummaryHint'),
      },
    ],
    [data, t, total],
  );

  const governanceSummaryItems = useMemo(
    () => [
      {
        label: t('business.cmdb.host.hero.scope'),
        value: t('business.cmdb.host.hero.scopeValue'),
        description: t('business.cmdb.host.hero.scopeHint'),
      },
      {
        label: t('business.cmdb.host.hero.status'),
        value: data.filter((item) => item.status === 'online').length,
        description: t('business.cmdb.host.hero.statusHint'),
      },
      {
        label: t('business.cmdb.host.hero.assigned'),
        value: data.filter((item) => item.status === 'assigned').length,
        description: t('business.cmdb.host.hero.assignedHint'),
      },
      {
        label: t('business.cmdb.host.hero.os'),
        value: data.length
          ? `${data.filter((item) => item.os === 'linux').length} / ${data.filter((item) => item.os === 'windows').length}`
          : '-',
        description: t('business.cmdb.host.hero.osHint'),
      },
      {
        label: t('business.cmdb.host.hero.labels'),
        value: data.reduce((sum, item) => sum + (item.labelValues?.length || 0), 0),
        description: t('business.cmdb.host.hero.labelsHint'),
      },
      {
        label: t('business.cmdb.host.hero.components'),
        value: data.reduce((sum, item) => sum + (item.installedComponents?.length || 0), 0),
        description: t('business.cmdb.host.hero.componentsHint'),
      },
    ],
    [data, t],
  );

  const handleDelete = async (id: number) => {
    await deleteHost(id);
    Message.success(t('common.deleteSuccess'));
    loadData(query);
  };

  const handleFormSubmit = async (values: CreateHostPayload) => {
    setSubmitting(true);
    try {
      if (editing) {
        await updateHost(editing.id, {
          ...values,
          expectedStateVersion: editing.stateVersion,
        });
        Message.success(t('common.updateSuccess'));
      } else {
        await createHost(values);
        Message.success(t('common.createSuccess'));
      }
      setVisible(false);
      setEditing(null);
      loadData(query);
      setSelectedRowKeys([]);
    } finally {
      setSubmitting(false);
    }
  };

  const handleBatchDelete = async () => {
    if (selectedRowKeys.length === 0) {
      return;
    }
    setSubmitting(true);
    try {
      const targetedKeys = selectedRowKeys.map(Number);
      const nameById = new Map<number, string>(data.map((item) => [item.id, item.hostname]));
      const results = await Promise.allSettled(targetedKeys.map((id) => deleteHost(id)));
      const successNames: string[] = [];
      const failedLines: string[] = [];
      const translateDeleteReason = (reason: unknown) => {
        let raw = '';
        if (reason instanceof Error) {
          raw = reason.message;
        } else if (typeof reason === 'string') {
          raw = reason;
        }
        if (raw === 'permission.denied') {
          return t('business.cmdb.host.action.permissionDenied');
        }
        if (raw === 'business.cmdb.host.activeServiceReference') {
          return t('business.cmdb.host.action.activeServiceReference');
        }
        if (raw === 'business.cmdb.host.notFound' || raw === 'request.failed') {
          return t('business.cmdb.host.action.deleteFailed');
        }
        return raw || t('request.failed');
      };
      results.forEach((item, index) => {
        const id = targetedKeys[index];
        const name = nameById.get(id) || `#${id}`;
        if (item.status === 'fulfilled') {
          successNames.push(name);
          return;
        }
        const reason = translateDeleteReason(item.reason);
        const detail = reason ? ` (${reason})` : '';
        failedLines.push(`${name}${detail}`);
      });
      const failed = failedLines.length;
      if (failed === 0) {
        Message.success(t('common.deleteSuccess'));
      } else {
        const lines = [
          t('business.cmdb.host.batchDeletePartial', {
            success: successNames.length,
            failed,
          }),
          ...(successNames.length
            ? [`${t('common.deleteSuccess')}: ${successNames.join(', ')}`]
            : []),
          ...failedLines.map((line) => `${t('business.cmdb.host.batchDeleteFailedItem')}: ${line}`),
        ];
        showAppModalError({
          title: t('business.cmdb.host.batchDeleteResultTitle'),
          content: lines.join('\n'),
        });
      }
      setSelectedRowKeys([]);
      await loadData(query);
    } finally {
      setSubmitting(false);
    }
  };

  const openBatchLabelModal = () => {
    setBatchAddKey('');
    setBatchAddVal('');
    setBatchRemoveKeys('');
    setBatchLabelVisible(true);
  };

  const handleBatchLabels = async () => {
    if (selectedRowKeys.length === 0) return;
    const key = batchAddKey.trim();
    const val = batchAddVal.trim();
    const removeKeys = batchRemoveKeys
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if ((key && !val) || (!key && val) || (!key && !val && removeKeys.length === 0)) {
      Message.warning(t('business.cmdb.host.batchLabelsIncomplete'));
      return;
    }
    setSubmitting(true);
    try {
      const hostIds = selectedRowKeys.map(Number);
      const result = await batchUpdateHostLabels({
        hostIds,
        addLabels: key ? [{ key, val }] : [],
        removeLabelKeys: removeKeys,
      });
      if (result.failedCount === 0) {
        Message.success(
          t('business.cmdb.host.batchLabelsSuccess', { count: result.successCount }),
        );
      } else {
        const nameById = new Map<number, string>(data.map((item) => [item.id, item.hostname]));
        const lines = [
          t('business.cmdb.host.batchLabelsPartial', {
            success: result.successCount,
            failed: result.failedCount,
          }),
          ...result.items
            .filter((item) => !item.success)
            .map((item) => {
              const name = nameById.get(item.hostId) || `#${item.hostId}`;
              const errorKey = item.errorKey || 'request.failed';
              const reason = t(errorKey, { defaultValue: errorKey });
              return `${name}: ${reason}`;
            }),
        ];
        showAppModalError({
          title: t('business.cmdb.host.batchLabelsResultTitle'),
          content: lines.join('\n'),
        });
      }
      setBatchLabelVisible(false);
      setSelectedRowKeys([]);
      await loadData(query);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (row: HostRow) => {
    setEditing(row);
    setVisible(true);
  };

  const handleExport = async () => {
    await exportHosts(query);
  };

  const handleDownloadTemplate = async () => {
    await downloadHostImportTemplate();
  };

  const handleImport = async (file: File) => {
    setImportPreviewLoading(true);
    try {
      const preview = await previewHosts(file);
      setImportPreview({ file, preview });
    } catch {
      setImportPreview(null);
    } finally {
      setImportPreviewLoading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview) {
      return;
    }
    setImportSubmitting(true);
    try {
      const result = await importHosts(importPreview.file);
      showImportResult(result, t);
      setImportPreview(null);
      if (result.applied) {
        await loadData(query);
      }
    } catch {
      // apiRequest displays the translated backend error; keep the preview open for correction/retry.
    } finally {
      setImportSubmitting(false);
    }
  };

  const handleTableChange = (
    _pagination: unknown,
    sorter: SorterInfo | SorterInfo[],
    _filters?: unknown,
    extra?: { action?: 'sort' | 'filter' | 'paginate' },
  ) => {
    if (extra?.action && extra.action !== 'sort') {
      return;
    }
    const current = Array.isArray(sorter) ? sorter[0] : sorter;
    const next = resolveHostSort(current?.field ? String(current.field) : undefined, current?.direction);
    updateQuery({ sortBy: next.sortBy, sortOrder: next.sortOrder });
  };

  const translatePreviewError = (message: string) => {
    const duplicateMatch = /^import\.duplicate\.row\.(\d+)$/.exec(message);
    if (duplicateMatch?.[1]) {
      return t('import.duplicate.row', { row: Number(duplicateMatch[1]) });
    }
    if (message === 'permission.denied') {
      return t('business.cmdb.host.action.permissionDenied');
    }
    if (message === 'common.param_invalid') {
      return t('business.cmdb.host.importInvalidValue');
    }
    return t(message, { defaultValue: t('request.failed') });
  };

  const handleCreate = () => {
    setEditing(null);
    setVisible(true);
  };

  const openDetail = (id: number) => {
    navigate(`/business/cmdb/host/${id}`);
  };

  const columns = buildHostColumns({
    t,
    canUpdate,
    canDelete,
    canCollect,
    sortBy: query.sortBy as HostSortableField | undefined,
    sortOrder: query.sortOrder,
    openDetail,
    handleEdit,
    handleDelete,
    navigate,
  });

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          icon={<IconDesktop />}
          title={t('business.cmdb.host.title')}
          description={t('business.cmdb.host.hero.title')}
          metrics={heroStats.slice(0, 4).map((item) => ({
            key: item.key,
            label: item.label,
            value: item.value,
          }))}
          action={
            <GovernanceRailToggleButton
              expanded={governanceRail.expanded}
              onToggle={governanceRail.toggle}
            >
              {t('business.cmdb.host.hero.summaryTitle')}
            </GovernanceRailToggleButton>
          }
        />
        {!ownershipEnabled ? (
          <Alert type="info" content={t('business.cmdb.host.bizscopeIntegrationDisabled')} />
        ) : null}
        <SearchToolbar
          keyword={query.keyword || ''}
          keywordPlaceholder={t('common.keyword')}
          onKeywordChange={(value) => updateQuery({ keyword: value })}
          inlineFilters={
            <>
              <Select
                value={query.status || undefined}
                onChange={(value) => {
                  updateQuery({ status: value || '' });
                }}
                placeholder={t('business.cmdb.host.status')}
                allowClear
              >
                {['pending', 'assigned', 'online', 'offline', 'maintenance'].map((s) => (
                  <Select.Option key={s} value={s}>
                    {t(`business.cmdb.host.status.${s}`)}
                  </Select.Option>
                ))}
              </Select>
              <Select
                value={query.connectivityState || undefined}
                onChange={(value) => {
                  updateQuery({ connectivityState: value || undefined });
                }}
                placeholder={t('business.cmdb.host.filter.connectivity')}
                allowClear
              >
                {['unknown', 'reachable', 'unreachable'].map((state) => (
                  <Select.Option key={state} value={state}>
                    {t(`business.cmdb.host.connectivity.${state}`)}
                  </Select.Option>
                ))}
              </Select>
              <Select
                value={query.os || undefined}
                onChange={(value) => {
                  updateQuery({ os: value || '' });
                }}
                placeholder={t('business.cmdb.host.os')}
                allowClear
              >
                {['linux', 'windows'].map((o) => (
                  <Select.Option key={o} value={o}>
                    {t(`business.cmdb.host.os.${o}`)}
                  </Select.Option>
                ))}
              </Select>
            </>
          }
          advancedFilters={
            <>
              {ownershipEnabled ? (
                <Select
                  value={query.businessScopeId}
                  onChange={(value) => {
                    setData([]);
                    setTotal(0);
                    updateQuery({ businessScopeId: value || undefined });
                  }}
                  placeholder={t('business.cmdb.host.businessScope')}
                  allowClear
                >
                  {scopeOptions.map((item) => (
                    <Select.Option key={item.id} value={item.id}>
                      {item.name}
                    </Select.Option>
                  ))}
                </Select>
              ) : null}
              <Select
                value={query.groupId}
                onChange={(value) => {
                  updateQuery({ groupId: value || undefined });
                }}
                placeholder={t('business.cmdb.host.filter.group')}
                allowClear
              >
                {groupOptions.map((item) => (
                  <Select.Option key={item.id} value={item.id}>
                    {item.fullPath}
                  </Select.Option>
                ))}
              </Select>
              <Select
                value={query.labelKey || undefined}
                onChange={(value) => {
                  updateQuery({ labelKey: value || undefined, labelValue: undefined });
                }}
                placeholder={t('business.cmdb.host.filter.labelKey')}
                allowClear
              >
                {labelSchemas.map((schema) => (
                  <Select.Option key={schema.key} value={schema.key}>
                    {schema.name} ({schema.key})
                  </Select.Option>
                ))}
              </Select>
              {query.labelKey ? (
                <Select
                  value={query.labelValue || undefined}
                  onChange={(value) => {
                    updateQuery({ labelValue: value || undefined });
                  }}
                  placeholder={t('business.cmdb.host.filter.labelValue')}
                  allowClear
                  allowCreate
                  showSearch
                >
                  {selectedLabelValues.map((value) => (
                    <Select.Option key={value} value={value}>
                      {value}
                    </Select.Option>
                  ))}
                </Select>
              ) : null}
              <Select
                value={query.sourceType || undefined}
                onChange={(value) => {
                  updateQuery({ sourceType: value || undefined });
                }}
                placeholder={t('business.cmdb.host.filter.source')}
                allowClear
              >
                {['manual', 'import'].map((source) => (
                  <Select.Option key={source} value={source}>
                    {t(`business.cmdb.host.source.${source}`)}
                  </Select.Option>
                ))}
              </Select>
            </>
          }
          advancedActiveCount={
            [
              query.businessScopeId,
              query.groupId,
              query.labelKey,
              query.labelValue,
              query.sourceType,
            ].filter((value) => value !== undefined && value !== null && value !== '').length
          }
          hasActiveFilters={countActiveHostFilters(query) > 0}
          onClearAll={handleReset}
        />
        {query.labelKey ? (
          <Tag closable onClose={() => updateQuery({ labelKey: undefined, labelValue: undefined })}>
            {t('business.cmdb.host.labelFilter', {
              label: query.labelValue ? `${query.labelKey}=${query.labelValue}` : query.labelKey,
            })}
          </Tag>
        ) : null}
        <TableBatchActionBar
          selectedCount={selectedRowKeys.length}
          selectedText={t('common.selectedCount', { count: selectedRowKeys.length })}
          clearText={t('common.clearSelection')}
          clearSuccessText={t('common.clearSelectionSuccess')}
          onClear={() => setSelectedRowKeys([])}
          prefixActions={
            <ListHeaderActions
              utility={
                <>
                  <Button icon={<IconDownload />} onClick={handleExport} disabled={!canExport}>
                    {t('common.export')}
                  </Button>
                  <Button onClick={handleDownloadTemplate} disabled={!canImport}>
                    {t('common.downloadTemplate')}
                  </Button>
                  <ImportCsvButton
                    disabled={!canImport || importPreviewLoading}
                    onSelect={handleImport}
                  >
                    {t('common.import')}
                  </ImportCsvButton>
                </>
              }
              primary={
                canCreate ? (
                  <Button type="primary" icon={<IconPlus />} onClick={handleCreate}>
                    {t('common.add')}
                  </Button>
                ) : undefined
              }
            />
          }
          actions={
            <Space wrap size={8}>
              <HostBatchActionButtons
                canCommand={canCommand}
                canInspect={canInspect}
                disabled={selectedRowKeys.length === 0 || submitting}
                onCommand={() => setBatchCommandVisible(true)}
                onInspect={() => setBatchInspectionVisible(true)}
              />
              {canUpdate || canDelete ? (
                <Dropdown
                  trigger="click"
                  position="br"
                  droplist={
                    <Menu
                      onClickMenuItem={(key) => {
                        if (selectedRowKeys.length === 0 || submitting) {
                          return;
                        }
                        if (key === 'batch-labels') {
                          openBatchLabelModal();
                        } else if (key === 'batch-delete') {
                          showAppModalConfirm({
                            title: t('common.deleteConfirm'),
                            okText: t('common.delete'),
                            onOk: async () => {
                              await handleBatchDelete();
                            },
                          });
                        }
                      }}
                    >
                      {canUpdate ? (
                        <Menu.Item
                          key="batch-labels"
                          disabled={selectedRowKeys.length === 0 || submitting}
                        >
                          {t('business.cmdb.host.batchLabelsAction')}
                        </Menu.Item>
                      ) : null}
                      {canDelete ? (
                        <Menu.Item
                          key="batch-delete"
                          disabled={selectedRowKeys.length === 0 || submitting}
                        >
                          {t('common.deleteSelected')}
                        </Menu.Item>
                      ) : null}
                    </Menu>
                  }
                >
                  <Button
                    icon={<IconMore />}
                    disabled={selectedRowKeys.length === 0 || submitting}
                    aria-label={t('common.actions')}
                  >
                    {t('common.actions')}
                  </Button>
                </Dropdown>
              ) : null}
            </Space>
          }
        />
        <Card className="page-panel system-list__table-card">
          <AsyncContentState
            loading={loading && data.length === 0}
            error={data.length === 0 ? error : null}
            empty={data.length === 0}
            emptyText={t('business.cmdb.host.empty')}
            failedText={t('common.loadFailedDesc')}
            onRetry={() => loadData(query)}
          >
            <AppTable
              className="system-list__table"
              columns={columns}
              data={data}
              loading={loading}
              rowSelection={{
                type: 'checkbox',
                selectedRowKeys,
                checkCrossPage: true,
                preserveSelectedRowKeys: true,
                fixed: true,
                onChange: (rowKeys) => setSelectedRowKeys(rowKeys),
              }}
              pagination={buildStandardPagination(t, {
                current: query.page || 1,
                pageSize: query.pageSize || 10,
                total,
                onChange: (nextPage, nextPageSize) => {
                  setQuery((prev) => ({
                    ...prev,
                    page: nextPage || 1,
                    pageSize: nextPageSize && nextPageSize > 0 ? nextPageSize : prev.pageSize || 10,
                  }));
                },
                pageSizeChangeResetCurrent: true,
              })}
              rowKey="id"
              scroll={{ x: 'max-content' }}
              onChange={handleTableChange}
            />
          </AsyncContentState>
        </Card>
      </Space>
      <GovernanceInsightDrawer
        title={t('business.cmdb.host.hero.summaryTitle')}
        visible={governanceRail.expanded}
        onClose={governanceRail.close}
        noteTitle={t('business.cmdb.host.hero.summaryTitle')}
        noteDescription={t('business.cmdb.host.hero.sideDesc')}
      >
        <GovernanceRailSummary items={governanceSummaryItems} />
      </GovernanceInsightDrawer>
      <CmdbBatchCommandModal
        visible={batchCommandVisible}
        hosts={selectedBatchHosts}
        onClose={() => setBatchCommandVisible(false)}
      />
      <CmdbBatchInspectionModal
        visible={batchInspectionVisible}
        hosts={selectedBatchHosts}
        onClose={() => setBatchInspectionVisible(false)}
      />
      <AppModal
        visible={batchLabelVisible}
        onCancel={() => setBatchLabelVisible(false)}
        title={t('business.cmdb.host.batchLabelsTitle')}
        footer={null}
      >
        <Space direction="vertical" size={12} className="ops-full-width">
          <Alert
            type="info"
            content={t('business.cmdb.host.batchLabelsHint', { count: selectedRowKeys.length })}
          />
          <label>
            <span className="ops-text-caption">{t('business.cmdb.host.batchLabelsAddKey')}</span>
            <Input
              value={batchAddKey}
              onChange={setBatchAddKey}
              placeholder={t('business.cmdb.host.batchLabelsAddKeyPlaceholder')}
            />
          </label>
          <label>
            <span className="ops-text-caption">{t('business.cmdb.host.batchLabelsAddValue')}</span>
            <Input
              value={batchAddVal}
              onChange={setBatchAddVal}
              placeholder={t('business.cmdb.host.batchLabelsAddValuePlaceholder')}
            />
          </label>
          <label>
            <span className="ops-text-caption">{t('business.cmdb.host.batchLabelsRemoveKeys')}</span>
            <Input
              value={batchRemoveKeys}
              onChange={setBatchRemoveKeys}
              placeholder={t('business.cmdb.host.batchLabelsRemoveKeysPlaceholder')}
            />
          </label>
          <Space>
            <Button onClick={() => setBatchLabelVisible(false)} disabled={submitting}>
              {t('common.cancel')}
            </Button>
            <Button type="primary" loading={submitting} onClick={() => void handleBatchLabels()}>
              {t('common.confirm')}
            </Button>
          </Space>
        </Space>
      </AppModal>
      <AppModal
        visible={visible}
        onCancel={() => {
          setVisible(false);
          setEditing(null);
        }}
        title={editing ? t('business.cmdb.host.editTitle') : t('business.cmdb.host.createTitle')}
        footer={null}
        size="lg"
      >
        <CmdbHostForm
          editing={editing}
          ownershipEnabled={ownershipEnabled}
          onSubmit={handleFormSubmit}
          onCancel={() => {
            setVisible(false);
            setEditing(null);
          }}
          submitting={submitting}
        />
      </AppModal>
      <HostImportPreviewModal
        importPreview={importPreview}
        importSubmitting={importSubmitting}
        onCancel={() => {
          if (!importSubmitting) {
            setImportPreview(null);
          }
        }}
        onConfirm={() => void handleConfirmImport()}
        translatePreviewError={translatePreviewError}
        t={t}
      />
    </PageContainer>
  );
}
