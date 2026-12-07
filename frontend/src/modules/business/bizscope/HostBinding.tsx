import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, Card, Select, Space, Tag } from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import {
  AppTable,
  GovernanceInsightDrawer,
  GovernanceRailSummary,
  GovernanceRailToggleButton,
  GovernanceSummaryBar,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  buildStandardPagination,
  useGovernanceRail,
} from '../../../components';
import { usePermission } from '../../../hooks/usePermission';
import { getBizScopeHosts, getBizScopeOptions, type BizScopeHostRow } from './api';
import '../../../assets/list-page.css';
import '../shared/ops-shared.css';

const key = (suffix: string) => `business.bizscope.hostBinding.${suffix}`;

export default function HostBinding() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hasPerm } = usePermission();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialScopeId = (() => {
    const raw = Number(searchParams.get('businessScopeId') || 0);
    return Number.isSafeInteger(raw) && raw > 0 ? raw : undefined;
  })();

  const [scopes, setScopes] = useState<{ label: string; value: number }[]>([]);
  const [scopeId, setScopeId] = useState<number | undefined>(initialScopeId);
  const [data, setData] = useState<BizScopeHostRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const governanceRail = useGovernanceRail();

  const canViewHostDetail = hasPerm('business:cmdb:host:detail') || hasPerm('business:cmdb:host:view');
  const canViewScopeDetail = hasPerm('business:bizscope:view') || hasPerm('business:bizscope:list');

  useEffect(() => {
    getBizScopeOptions()
      .then((items) => setScopes((items ?? []).map((item) => ({ label: item.name, value: item.id }))))
      .catch(() => undefined);
  }, []);

  const handleScopeChange = useCallback(
    (value: number | undefined) => {
      setScopeId(value);
      setPage(1);
      const next = new URLSearchParams(searchParams);
      if (value) {
        next.set('businessScopeId', String(value));
      } else {
        next.delete('businessScopeId');
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const loadData = useCallback(async (nextScope: number | undefined) => {
    if (!nextScope) {
      setData([]);
      setTotal(0);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await getBizScopeHosts(nextScope);
      setData(result.items);
      setTotal(result.total);
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData(scopeId);
    });
  }, [loadData, scopeId]);

  const heroMetrics = useMemo(
    () => [{ key: 'total', label: t(key('total')), value: total }],
    [t, total],
  );

  const governanceSummaryItems = useMemo(
    () => [{ label: t(key('total')), value: total, description: '' }],
    [t, total],
  );

  const columns = useMemo<ColumnProps<BizScopeHostRow>[]>(
    () => [
      { title: t(key('field.scope')), dataIndex: 'businessScopeName', minWidth: 140 },
      {
        title: t('business.cmdb.host.hostname'),
        dataIndex: 'hostname',
        minWidth: 180,
        render: (_: unknown, row) =>
          canViewHostDetail && row.id ? (
            <Link to={`/business/cmdb/host/${row.id}`}>{row.hostname}</Link>
          ) : (
            row.hostname
          ),
      },
      { title: t('business.cmdb.host.ip'), dataIndex: 'ip', width: 150 },
      { title: t('business.cmdb.host.os'), dataIndex: 'os', width: 160 },
      {
        title: t('business.cmdb.host.status'),
        dataIndex: 'status',
        width: 110,
        render: (_: unknown, row) => (
          <Tag color={row.status === 'online' ? 'green' : 'gray'}>{t(`business.cmdb.host.status.${row.status}`)}</Tag>
        ),
      },
    ],
    [canViewHostDetail, t],
  );

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          eyebrow={t('business.bizscope.hero.eyebrow')}
          title={t('operations.bizscope.hostBinding.menu')}
          description={t(key('description'))}
          metrics={heroMetrics}
          action={
            <Space size={8} wrap>
              {scopeId && canViewScopeDetail ? (
                <Button type="primary" onClick={() => navigate(`/business/business-scope/${scopeId}`)}>
                  {t('business.bizscope.bindHosts')}
                </Button>
              ) : null}
              <GovernanceRailToggleButton expanded={governanceRail.expanded} onToggle={governanceRail.toggle}>
                {t('operations.bizscope.hostBinding.menu')}
              </GovernanceRailToggleButton>
            </Space>
          }
        />
        <Card className="page-panel system-list__table-card">
          <Space className="ops-mb-md" wrap>
            <Select
              allowClear
              placeholder={t(key('field.scope'))}
              value={scopeId}
              onChange={(value) => handleScopeChange(value as number | undefined)}
              className="ops-select-lg"
            >
              {(scopes ?? []).map((scope) => (
                <Select.Option key={scope.value} value={scope.value}>
                  {scope.label}
                </Select.Option>
              ))}
            </Select>
            {total > 0 ? <Tag color="arcoblue">{t(key('total'))}: {total}</Tag> : null}
          </Space>
          {!scopeId ? <PageEmpty description={t(key('field.scope'))} /> : null}
          {scopeId && loading ? <PageLoading /> : null}
          {scopeId && error ? <PageError onRetry={() => void loadData(scopeId)} /> : null}
          {scopeId && !loading && !error && data.length === 0 ? <PageEmpty description={t(key('empty'))} /> : null}
          {scopeId && !loading && !error && data.length > 0 ? (
            <AppTable
              className="system-list__table"
              rowKey="id"
              data={data}
              columns={columns}
              scroll={{ x: 'max-content' }}
              pagination={buildStandardPagination(t, {
                current: page,
                pageSize,
                total,
                onChange: (p, ps) => {
                  setPage(p);
                  setPageSize(ps);
                },
                pageSizeChangeResetCurrent: true,
              })}
            />
          ) : null}
        </Card>
      </Space>
      <GovernanceInsightDrawer visible={governanceRail.expanded} title={t('operations.bizscope.hostBinding.menu')} onClose={governanceRail.close}>
        <GovernanceRailSummary items={governanceSummaryItems} />
      </GovernanceInsightDrawer>
    </PageContainer>
  );
}
