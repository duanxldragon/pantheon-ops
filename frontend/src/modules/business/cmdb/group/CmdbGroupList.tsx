import { useState, useEffect, useCallback, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Card,
  Button,
  Tag,
  Space,
  Popconfirm,
  Message,
  Typography,
  Tree,
} from '@arco-design/web-react';
import {
  IconPlus,
  IconEdit,
  IconDelete,
  IconEye,
  IconBranch,
  IconDownload,
} from '@arco-design/web-react/icon';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import type { TreeDataType } from '@arco-design/web-react/es/Tree/interface';
import {
  AppDrawer,
  AppModal,
  AppTable,
  SearchToolbar,
  GovernanceInsightDrawer,
  GovernanceRailSummary,
  GovernanceRailToggleButton,
  GovernanceSummaryBar,
  ListHeaderActions,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  TableBatchActionBar,
  TABLE_ACTION_COLUMN_WIDTH,
  ImportCsvButton,
  buildStandardPagination,
  useGovernanceRail,
} from '../../../../components';
import {
  getGroupList,
  getGroupMembers,
  createGroup,
  updateGroup,
  deleteGroup,
  exportGroups,
  downloadGroupImportTemplate,
  importGroups,
} from './api';
import type { CreateGroupPayload, GroupRow, GroupMemberResp, GroupMemberRow } from './api';
import CmdbGroupForm from './CmdbGroupForm';
import { usePermission } from '../../../../hooks/usePermission';
import '../../../../assets/list-page.css';
import '../cmdb.css';

function flattenGroups(groups: GroupRow[]): GroupRow[] {
  return groups.flatMap((group) => [group, ...flattenGroups(group.children || [])]);
}

function findGroupById(groups: GroupRow[], id: number | null): GroupRow | null {
  if (!id) return null;
  for (const group of groups) {
    if (group.id === id) return group;
    const child = findGroupById(group.children || [], id);
    if (child) return child;
  }
  return null;
}

function findFirstGroup(groups: GroupRow[]): GroupRow | null {
  return groups[0] || null;
}

function matchesGroupKeyword(group: GroupRow, keyword: string): boolean {
  if (!keyword) {
    return true;
  }
  const normalizedKeyword = keyword.trim().toLowerCase();
  if (!normalizedKeyword) {
    return true;
  }
  const haystacks = [
    group.name,
    group.description,
    ...(group.conditions?.rules?.map((rule) => `${rule.key} ${rule.op} ${rule.val}`) || []),
  ]
    .filter(Boolean)
    .map((value) => String(value).toLowerCase());
  return haystacks.some((value) => value.includes(normalizedKeyword));
}

function filterGroupTree(groups: GroupRow[], keyword: string): GroupRow[] {
  if (!keyword.trim()) {
    return groups;
  }
  return groups.reduce<GroupRow[]>((acc, group) => {
    const children = filterGroupTree(group.children || [], keyword);
    if (matchesGroupKeyword(group, keyword) || children.length > 0) {
      acc.push({
        ...group,
        children,
      });
    }
    return acc;
  }, []);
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

export default function CmdbGroupList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const governanceRail = useGovernanceRail();

  const [data, setData] = useState<GroupRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [visible, setVisible] = useState(false);
  const [editing, setEditing] = useState<GroupRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [membersDrawer, setMembersDrawer] = useState(false);
  const [memberData, setMemberData] = useState<GroupMemberResp | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [treeFilterGroupId, setTreeFilterGroupId] = useState<number | null>(null);
  const [initialParentId, setInitialParentId] = useState<number | null>(null);
  const [queryKeyword, setQueryKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Array<string | number>>([]);

  const canCreate = hasPerm('business:cmdb:group:create');
  const canUpdate = hasPerm('business:cmdb:group:update');
  const canDelete = hasPerm('business:cmdb:group:delete');
  const canDetail = hasPerm('business:cmdb:group:detail');
  const canExport = hasPerm('business:cmdb:group:export');
  const canImport = hasPerm('business:cmdb:group:import');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getGroupList();
      setData(result);
      const first = findFirstGroup(result);
      setSelectedGroupId((current) => current ?? first?.id ?? null);
    } catch (err) {
      setError(err);
      Message.error(t('common.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const filteredTreeData = useMemo(() => filterGroupTree(data, queryKeyword), [data, queryKeyword]);
  const filteredFlatData = useMemo(() => flattenGroups(filteredTreeData), [filteredTreeData]);
  const tableFlatData = useMemo(() => {
    if (!treeFilterGroupId) {
      return filteredFlatData;
    }
    const targetNode = findGroupById(filteredTreeData, treeFilterGroupId);
    return targetNode ? flattenGroups([targetNode]) : filteredFlatData;
  }, [filteredFlatData, filteredTreeData, treeFilterGroupId]);
  const pagedFlatData = useMemo(
    () => tableFlatData.slice((page - 1) * pageSize, page * pageSize),
    [tableFlatData, page, pageSize],
  );

  useEffect(() => {
    queueMicrotask(() => {
      const flat = filteredFlatData;
      if (!selectedGroupId && flat.length > 0) {
        setSelectedGroupId(flat[0].id);
      }
      if (selectedGroupId && !flat.some((item) => item.id === selectedGroupId)) {
        setSelectedGroupId(flat[0]?.id ?? null);
      }
      if (treeFilterGroupId && !flat.some((item) => item.id === treeFilterGroupId)) {
        setTreeFilterGroupId(null);
      }
    });
  }, [filteredFlatData, selectedGroupId, treeFilterGroupId]);

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(tableFlatData.length / pageSize));
    if (page > maxPage) {
      queueMicrotask(() => {
        setPage(maxPage);
      });
    }
  }, [tableFlatData.length, page, pageSize]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const handleDelete = async (id: number) => {
    await deleteGroup(id);
    Message.success(t('common.deleteSuccess'));
    void loadData();
  };

  const handleBatchDelete = async () => {
    if (selectedRowKeys.length === 0) {
      return;
    }
    setSubmitting(true);
    try {
      await Promise.all(selectedRowKeys.map((rowKey) => deleteGroup(Number(rowKey))));
      setSelectedRowKeys([]);
      Message.success(t('common.deleteSuccess'));
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = async (values: CreateGroupPayload) => {
    setSubmitting(true);
    try {
      if (editing) {
        await updateGroup(editing.id, values);
        Message.success(t('common.updateSuccess'));
      } else {
        await createGroup(values);
        Message.success(t('common.createSuccess'));
      }
      setVisible(false);
      setEditing(null);
      setInitialParentId(null);
      void loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewMembers = async (row: GroupRow) => {
    if (!canDetail) return;
    const result = await getGroupMembers(row.id);
    setMemberData(result);
    setMembersDrawer(true);
  };

  const handleExport = async () => {
    try {
      await exportGroups({
        keyword: queryKeyword,
      });
      Message.success(t('common.exportSuccess'));
    } catch {
      Message.error(t('common.exportFailed'));
    }
  };

  const handleImport = async (file: File) => {
    try {
      await importGroups(file);
      Message.success(t('common.importSuccess'));
      await loadData();
    } catch (err) {
      Message.error(t('common.importFailed'));
      throw err;
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      await downloadGroupImportTemplate();
      Message.success(t('common.downloadSuccess'));
    } catch {
      Message.error(t('common.downloadFailed'));
    }
  };

  const selectedGroup = useMemo(
    () => findGroupById(filteredTreeData, selectedGroupId) || findFirstGroup(filteredTreeData) || null,
    [filteredTreeData, selectedGroupId],
  );

  const flatData = useMemo(() => flattenGroups(data), [data]);

  const groupTreeData = useMemo<TreeDataType[]>(() => {
    const toNode = (group: GroupRow): TreeDataType => ({
      title: (
        <div className="cmdb-page__tree-node">
          <span className="cmdb-page__tree-node-copy">
            <span className="cmdb-page__tree-node-title">{group.name}</span>
            <span className="cmdb-page__tree-node-subtitle">
              {t('business.cmdb.group.memberCount')}
              {' '}
              {group.memberCount}
              {' · '}
              {t('business.cmdb.group.aggregateMemberCount')}
              {' '}
              {group.aggregateMemberCount ?? group.memberCount}
            </span>
          </span>
          <Tag size="small" color={group.id === selectedGroupId ? 'arcoblue' : 'gray'}>
            {group.aggregateMemberCount ?? group.memberCount}
          </Tag>
        </div>
      ),
      key: String(group.id),
      searchText: `${group.name} ${group.description} ${group.conditions?.rules
        ?.map((rule) => `${rule.key} ${rule.op} ${rule.val}`)
        .join(' ')}`,
      children: group.children?.map(toNode),
    }) as TreeDataType;
    return filteredTreeData.map(toNode);
  }, [filteredTreeData, selectedGroupId, t]);

  const defaultExpandedKeys = useMemo(
    () => filteredFlatData.map((group) => String(group.id)),
    [filteredFlatData],
  );

  const heroStats = useMemo(
    () => [
      {
        key: 'total',
        label: t('business.cmdb.group.hero.total'),
        value: flatData.length,
        hint: t('business.cmdb.group.hero.totalHint'),
      },
      {
        key: 'members',
        label: t('business.cmdb.group.hero.aggregateMembers'),
        value: selectedGroup?.aggregateMemberCount ?? selectedGroup?.memberCount ?? 0,
        hint: t('business.cmdb.group.hero.aggregateMembersHint'),
      },
      {
        key: 'children',
        label: t('business.cmdb.group.hero.children'),
        value: selectedGroup?.descendantGroupCount ?? selectedGroup?.childCount ?? 0,
        hint: t('business.cmdb.group.hero.childrenHint'),
      },
      {
        key: 'scope',
        label: t('business.cmdb.group.hero.scope'),
        value: t('business.cmdb.group.hero.scopeValue'),
        hint: t('business.cmdb.group.hero.scopeHint'),
      },
      {
        key: 'rules',
        label: t('business.cmdb.group.hero.rules'),
        value: selectedGroup?.conditions?.rules?.length || 0,
        hint: t('business.cmdb.group.hero.rulesHint'),
      },
    ],
    [flatData.length, selectedGroup, t],
  );

  const governanceSummaryItems = useMemo(
    () => [
      {
        label: t('business.cmdb.group.hero.scope'),
        value: t('business.cmdb.group.hero.scopeValue'),
        description: t('business.cmdb.group.hero.scopeHint'),
      },
      {
        label: t('business.cmdb.group.hero.members'),
        value: selectedGroup?.memberCount ?? 0,
        description: t('business.cmdb.group.hero.membersHint'),
      },
      {
        label: t('business.cmdb.group.hero.aggregateMembers'),
        value: selectedGroup?.aggregateMemberCount ?? selectedGroup?.memberCount ?? 0,
        description: t('business.cmdb.group.hero.aggregateMembersHint'),
      },
      {
        label: t('business.cmdb.group.hero.children'),
        value: selectedGroup?.descendantGroupCount ?? selectedGroup?.childCount ?? 0,
        description: t('business.cmdb.group.hero.childrenHint'),
      },
      {
        label: t('business.cmdb.group.hero.rules'),
        value: selectedGroup?.conditions?.rules?.length || 0,
        description: t('business.cmdb.group.hero.rulesHint'),
      },
    ],
    [selectedGroup, t],
  );

  const columns: ColumnProps<GroupRow>[] = [
    {
      title: t('business.cmdb.group.name'),
      dataIndex: 'name',
      width: 200,
      render: (_: unknown, row: GroupRow) => (
        <Space>
          <IconBranch />
          {row.name}
        </Space>
      ),
    },
    {
      title: t('business.cmdb.group.parent'),
      dataIndex: 'parentId',
      width: 160,
      render: (_: unknown, row: GroupRow) =>
        row.parentId
          ? findGroupById(data, row.parentId)?.name || '-'
          : t('business.cmdb.group.noParent'),
    },
    {
      title: t('business.cmdb.group.description'),
      dataIndex: 'description',
      width: 300,
      render: (_: unknown, row: GroupRow) => row.description || '-',
    },
    {
      title: t('business.cmdb.group.conditions'),
      dataIndex: 'conditions',
      width: 300,
      render: (_: unknown, row: GroupRow) =>
        row.conditions?.rules?.length ? (
          <Space wrap size={4}>
            {row.conditions.rules.map((r) => (
              <Tag key={`${r.key}-${r.op}-${r.val}`} size="small">
                {r.key} {r.op} {r.val}
              </Tag>
            ))}
          </Space>
        ) : (
          '-'
        ),
    },
    {
      title: t('business.cmdb.group.memberCount'),
      dataIndex: 'memberCount',
      width: 100,
      render: (_: unknown, row: GroupRow) => (
        <Tag color="arcoblue">{row.memberCount}</Tag>
      ),
    },
    {
      title: t('business.cmdb.group.aggregateMemberCount'),
      dataIndex: 'aggregateMemberCount',
      width: 120,
      render: (_: unknown, row: GroupRow) => (
        <Tag color="green">{row.aggregateMemberCount ?? row.memberCount}</Tag>
      ),
    },
    {
      title: t('business.cmdb.group.descendantGroupCount'),
      dataIndex: 'descendantGroupCount',
      width: 120,
      render: (_: unknown, row: GroupRow) => (
        <Tag color="purple">{row.descendantGroupCount ?? row.childCount ?? 0}</Tag>
      ),
    },
    {
      title: t('common.action'),
      key: 'action',
      fixed: 'right',
      width: TABLE_ACTION_COLUMN_WIDTH.wide,
      render: (_: unknown, row: GroupRow) => (
        <Space className="system-list__actions">
          {canDetail && (
            <Button
              type="text"
              size="small"
              icon={<IconEye />}
              onClick={() => handleViewMembers(row)}
            >
              {t('business.cmdb.group.members')}
            </Button>
          )}
          {canUpdate && (
            <Button
              type="text"
              size="small"
              icon={<IconEdit />}
              onClick={() => {
                setEditing(row);
                setInitialParentId(null);
                setVisible(true);
              }}
            >
              {t('common.edit')}
            </Button>
          )}
          {canCreate && (
            <Button
              type="text"
              size="small"
              icon={<IconPlus />}
              onClick={() => {
                setEditing(null);
                setInitialParentId(row.id);
                setVisible(true);
              }}
            >
              {t('business.cmdb.group.createChild')}
            </Button>
          )}
          {canDelete && (
            <Popconfirm
              title={t('business.cmdb.group.deleteConfirm')}
              onOk={() => handleDelete(row.id)}
            >
              <Button type="text" size="small" status="danger" icon={<IconDelete />}>
                {t('common.delete')}
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          icon={<IconBranch />}
          eyebrow={t('business.cmdb.group.hero.eyebrow')}
          title={t('business.cmdb.group.title')}
          description={t('business.cmdb.group.hero.title')}
          metrics={heroStats.slice(0, 3).map((item) => ({
            key: item.key,
            label: item.label,
            value: item.value,
          }))}
          action={
            <GovernanceRailToggleButton
              expanded={governanceRail.expanded}
              onToggle={governanceRail.toggle}
            >
              {t('business.cmdb.group.hero.summaryTitle')}
            </GovernanceRailToggleButton>
          }
        />
        <SearchToolbar
          keyword={queryKeyword}
          keywordPlaceholder={t('common.keyword')}
          onKeywordChange={(value) => {
            setQueryKeyword(value);
            setPage(1);
            setSelectedRowKeys([]);
          }}
          hasActiveFilters={Boolean(queryKeyword)}
          onClearAll={() => {
            setQueryKeyword('');
            setPage(1);
            setSelectedRowKeys([]);
          }}
        />
        <TableBatchActionBar
          selectedCount={selectedRowKeys.length}
          selectedText={t('common.selectedCount', { count: selectedRowKeys.length })}
          clearText={t('common.clearSelection')}
          clearSuccessText={t('common.clearSelectionSuccess')}
          onClear={() => setSelectedRowKeys([])}
          prefixActions={
            canCreate || canExport || canImport ? (
              <ListHeaderActions
                primary={
                  canCreate ? (
                    <Button
                      type="primary"
                      icon={<IconPlus />}
                      onClick={() => {
                        setEditing(null);
                        setInitialParentId(null);
                        setVisible(true);
                      }}
                    >
                      {t('common.add')}
                    </Button>
                  ) : undefined
                }
                utility={
                  canExport || canImport ? (
                    <>
                      {canExport ? (
                        <Button icon={<IconDownload />} onClick={handleExport}>
                          {t('common.export')}
                        </Button>
                      ) : null}
                      {canImport ? (
                        <>
                          <Button icon={<IconDownload />} onClick={handleDownloadTemplate}>
                            {t('common.downloadTemplate')}
                          </Button>
                          <ImportCsvButton disabled={!canImport} onSelect={handleImport}>
                            {t('common.import')}
                          </ImportCsvButton>
                        </>
                      ) : null}
                    </>
                  ) : undefined
                }
              />
            ) : undefined
          }
          actions={
            canDelete ? (
              <Popconfirm
                title={t('common.deleteConfirm')}
                onOk={() => {
                  void handleBatchDelete();
                }}
                disabled={selectedRowKeys.length === 0 || submitting}
              >
                <Button
                  status="danger"
                  icon={<IconDelete />}
                  disabled={selectedRowKeys.length === 0 || submitting}
                  loading={submitting}
                >
                  {t('common.deleteSelected')}
                </Button>
              </Popconfirm>
            ) : undefined
          }
        />
        <div className="cmdb-page__split">
          <Card className="page-panel cmdb-page__side-panel">
            <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 8 }}>
              <Typography.Text className="cmdb-page__side-title" style={{ marginBottom: 0 }}>
                {t('business.cmdb.group.tree.title')}
              </Typography.Text>
              {treeFilterGroupId ? (
                <Button
                  type="text"
                  size="mini"
                  onClick={() => {
                    setTreeFilterGroupId(null);
                    setPage(1);
                  }}
                >
                  {t('common.all')}
                </Button>
              ) : null}
            </Space>
            <AsyncContentState
              loading={loading && data.length === 0}
              error={data.length === 0 ? error : null}
              empty={filteredTreeData.length === 0}
              emptyText={t('business.cmdb.group.empty')}
              failedText={t('common.loadFailedDesc')}
              onRetry={loadData}
            >
              <Tree
                blockNode
                showLine
                defaultExpandedKeys={defaultExpandedKeys}
                treeData={groupTreeData}
                selectedKeys={treeFilterGroupId ? [String(treeFilterGroupId)] : []}
                onSelect={(keys) => {
                  const nextKey = keys[0];
                  if (!nextKey) {
                    setTreeFilterGroupId(null);
                    setPage(1);
                    return;
                  }
                  const nextId = Number(nextKey);
                  if (!Number.isNaN(nextId)) {
                    setSelectedGroupId(nextId);
                    setTreeFilterGroupId((current) => (current === nextId ? null : nextId));
                    setPage(1);
                  }
                }}
              />
            </AsyncContentState>
          </Card>
          <div className="cmdb-page__content-stack">
            <Card className="page-panel system-list__table-card cmdb-page__group-table-card">
              <AsyncContentState
                loading={loading && data.length === 0}
                error={data.length === 0 ? error : null}
                empty={tableFlatData.length === 0}
                emptyText={t('business.cmdb.group.empty')}
                failedText={t('common.loadFailedDesc')}
                onRetry={loadData}
              >
                <AppTable
                  className="system-list__table"
                  columns={columns}
                  data={pagedFlatData}
                  loading={loading}
                  rowSelection={{
                    type: 'checkbox',
                    selectedRowKeys,
                    checkCrossPage: true,
                    preserveSelectedRowKeys: true,
                    onChange: (rowKeys) => setSelectedRowKeys(rowKeys),
                  }}
                  pagination={buildStandardPagination(t, {
                    current: page,
                    pageSize,
                    total: tableFlatData.length,
                    onChange: (nextPage, nextPageSize) => {
                      setPage(nextPage || 1);
                      if (nextPageSize && nextPageSize !== pageSize) {
                        setPageSize(nextPageSize);
                        setPage(1);
                      }
                    },
                    pageSizeChangeResetCurrent: true,
                  })}
                  rowKey="id"
                  rowClassName={(record) =>
                    record.id === selectedGroupId ? 'cmdb-page__group-row--active' : ''
                  }
                />
              </AsyncContentState>
            </Card>
          </div>
        </div>
      </Space>
      <GovernanceInsightDrawer
        title={t('business.cmdb.group.hero.summaryTitle')}
        visible={governanceRail.expanded}
        onClose={governanceRail.close}
        noteTitle={t('business.cmdb.group.hero.sideLead')}
        noteDescription={t('business.cmdb.group.hero.sideDesc')}
      >
        <GovernanceRailSummary items={governanceSummaryItems} />
      </GovernanceInsightDrawer>
      <AppModal
        visible={visible}
        onCancel={() => {
          setVisible(false);
          setEditing(null);
          setInitialParentId(null);
        }}
        title={
          editing
            ? t('business.cmdb.group.editTitle')
            : t('business.cmdb.group.createTitle')
        }
        footer={null}
        size="lg"
      >
        <CmdbGroupForm
          editing={editing}
          initialParentId={initialParentId}
          groupOptions={data}
          onSubmit={handleFormSubmit}
          onCancel={() => {
            setVisible(false);
            setEditing(null);
            setInitialParentId(null);
          }}
          submitting={submitting}
        />
      </AppModal>
      <AppDrawer
        visible={membersDrawer}
        onCancel={() => setMembersDrawer(false)}
        title={
          memberData
            ? `${t('business.cmdb.group.members')} - ${memberData.groupName}`
            : t('business.cmdb.group.members')
        }
        size="lg"
        footer={null}
      >
        {memberData?.members?.length ? (
          <AppTable
            data={memberData.members}
            columns={[
              {
                title: t('business.cmdb.host.hostname'),
                dataIndex: 'hostname',
                render: (_: unknown, row: GroupMemberRow) => (
                  <Link to={`/business/cmdb/host/${row.id}`}>{row.hostname}</Link>
                ),
              },
              { title: t('business.cmdb.host.ip'), dataIndex: 'ip' },
              {
                title: t('business.cmdb.host.status'),
                dataIndex: 'status',
                render: (_: unknown, row: GroupMemberRow) => (
                  <Tag color={row.status === 'online' ? 'green' : 'gray'}>
                    {t(`business.cmdb.host.status.${row.status}`)}
                  </Tag>
                ),
              },
            ]}
            rowKey="id"
            pagination={false}
            size="small"
            scroll={{ x: 'max-content' }}
          />
        ) : (
          <div style={{ color: 'var(--text-tertiary)' }}>
            {t('business.cmdb.group.empty')}
          </div>
        )}
      </AppDrawer>
    </PageContainer>
  );
}
