import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useInRouterContext, useLocation, useNavigate } from 'react-router-dom';
import { Button, Select, Space, Tag } from '@arco-design/web-react';
import { IconLaunch } from '@arco-design/web-react/icon';
import { usePermission } from '../../../../hooks/usePermission';
import { useOpsContext } from '../../shared/opsContextStore';
import StatusBadge from '../../shared/StatusBadge';
import { buildK8sObservabilityLinks } from './observabilityLinks';
import {
  getK8sClusterList,
  getK8sNamespaces,
  type K8sClusterRow,
  type K8sNamespaceRow,
} from '../api';
import '../../shared/ops-shared.css';

function ClusterContextQuickActions({ clusterId, namespace }: { readonly clusterId: number; readonly namespace?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { hasPerm } = usePermission();
  const canViewCluster = hasPerm('business:k8s:cluster:view');
  const canViewAccess = hasPerm('business:k8s:rbac:view');
  const canViewMetrics = hasPerm('business:observability:metric_source:view');
  const canViewLogs = hasPerm('business:observability:logs:view');
  const canViewTraces = hasPerm('business:observability:traces:view');
  const clusterDetailPath = `/business/k8s/cluster/${clusterId}`;
  const observabilityLinks = namespace ? buildK8sObservabilityLinks({ namespace }) : null;

  return (
    <Space size={4} wrap>
      {canViewCluster && location.pathname !== clusterDetailPath ? (
        <Button
          type="text"
          size="mini"
          onClick={() => navigate(clusterDetailPath)}
        >
          {t('business.k8s.contextBar.viewClusterScope')}
        </Button>
      ) : null}
      {observabilityLinks && canViewMetrics ? (
        <Button type="text" size="mini" icon={<IconLaunch />} onClick={() => navigate(observabilityLinks.metricsUrl)}>
          {t('business.k8s.observability.openMetrics')}
        </Button>
      ) : null}
      {observabilityLinks && canViewLogs ? (
        <Button type="text" size="mini" icon={<IconLaunch />} onClick={() => navigate(observabilityLinks.logsUrl)}>
          {t('business.k8s.observability.openLogs')}
        </Button>
      ) : null}
      {observabilityLinks && canViewTraces ? (
        <Button type="text" size="mini" icon={<IconLaunch />} onClick={() => navigate(observabilityLinks.tracesUrl)}>
          {t('business.k8s.observability.openTraces')}
        </Button>
      ) : null}
      {canViewAccess && location.pathname !== '/business/k8s/access' ? (
        <Button
          type="text"
          size="mini"
          onClick={() => navigate(`/business/k8s/access?clusterId=${clusterId}`)}
        >
          {t('business.k8s.contextBar.verifyPermissions')}
        </Button>
      ) : null}
    </Space>
  );
}

export interface K8sContextBarProps {
  readonly clusterId?: number;
  readonly namespace?: string;
  readonly showNamespace?: boolean;
  readonly allowClearCluster?: boolean;
  readonly allowClearNamespace?: boolean;
  readonly autoSelectFirstCluster?: boolean;
  readonly extra?: React.ReactNode;
  readonly onClusterChange?: (clusterId: number | undefined, cluster?: K8sClusterRow) => void;
  readonly onNamespaceChange?: (namespace: string) => void;
  readonly onClustersLoaded?: (clusters: K8sClusterRow[]) => void;
  readonly onNamespacesLoaded?: (namespaces: K8sNamespaceRow[]) => void;
}

export default function K8sContextBar({
  clusterId: controlledClusterId,
  namespace: controlledNamespace,
  showNamespace = true,
  allowClearCluster = false,
  allowClearNamespace = true,
  autoSelectFirstCluster = true,
  extra,
  onClusterChange,
  onNamespaceChange,
  onClustersLoaded,
  onNamespacesLoaded,
}: K8sContextBarProps) {
  const { t } = useTranslation();
  const inRouter = useInRouterContext();
  const { context, setClusterId: setStoreClusterId, setNamespace: setStoreNamespace } = useOpsContext();
  const [clusters, setClusters] = useState<K8sClusterRow[]>([]);
  const [namespaces, setNamespaces] = useState<K8sNamespaceRow[]>([]);
  const [loadingClusters, setLoadingClusters] = useState(false);
  const [loadingNamespaces, setLoadingNamespaces] = useState(false);

  const effectiveClusterId = controlledClusterId ?? context.clusterId;
  const effectiveNamespace = controlledNamespace ?? context.namespace ?? '';

  const onClusterChangeRef = useRef(onClusterChange);
  const onClustersLoadedRef = useRef(onClustersLoaded);
  const onNamespacesLoadedRef = useRef(onNamespacesLoaded);
  useEffect(() => {
    onClusterChangeRef.current = onClusterChange;
    onClustersLoadedRef.current = onClustersLoaded;
    onNamespacesLoadedRef.current = onNamespacesLoaded;
  });

  const loadClusters = useCallback(async () => {
    setLoadingClusters(true);
    try {
      const result = await getK8sClusterList({ page: 1, pageSize: 100 });
      const items = result.items ?? [];
      setClusters(items);
      onClustersLoadedRef.current?.(items);
    } catch {
      // best-effort cluster selector load
    } finally {
      setLoadingClusters(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadClusters();
    });
  }, [loadClusters]);

  useEffect(() => {
    if (autoSelectFirstCluster && !effectiveClusterId && clusters.length > 0) {
      const first = clusters[0];
      setStoreClusterId(first.id);
      onClusterChangeRef.current?.(first.id, first);
    }
  }, [autoSelectFirstCluster, clusters, effectiveClusterId, setStoreClusterId]);

  useEffect(() => {
    let active = true;
    if (!showNamespace || !effectiveClusterId) {
      queueMicrotask(() => {
        if (!active) return;
        setNamespaces([]);
        onNamespacesLoadedRef.current?.([]);
      });
      return () => {
        active = false;
      };
    }
    queueMicrotask(() => {
      if (!active) return;
      setLoadingNamespaces(true);
      void getK8sNamespaces(effectiveClusterId, true)
        .then((res) => {
          if (!active) return;
          const items = res.items ?? [];
          setNamespaces(items);
          onNamespacesLoadedRef.current?.(items);
        })
        .catch(() => {
          if (!active) return;
          setNamespaces([]);
          onNamespacesLoadedRef.current?.([]);
        })
        .finally(() => {
          if (active) setLoadingNamespaces(false);
        });
    });
    return () => {
      active = false;
    };
  }, [effectiveClusterId, showNamespace]);

  const handleClusterSelect = (value: number | undefined) => {
    const nextId = typeof value === 'number' && value > 0 ? value : undefined;
    setStoreClusterId(nextId);
    const matched = clusters.find((item) => item.id === nextId);
    onClusterChange?.(nextId, matched);
    if (showNamespace) {
      onNamespaceChange?.('');
    }
  };

  const handleNamespaceSelect = (value: string | undefined) => {
    const nextNs = (value ?? '').trim();
    setStoreNamespace(nextNs || undefined);
    onNamespaceChange?.(nextNs);
  };

  const activeCluster = clusters.find((item) => item.id === effectiveClusterId);

  return (
    <section className="ops-context-bar" aria-label={t('business.k8s.contextBar.ariaLabel')}>
      <div className="ops-context-bar__selectors">
        <div className="ops-context-bar__field">
          <span className="ops-context-bar__label">{t('business.k8s.contextBar.cluster')}</span>
          <Select
            allowClear={allowClearCluster}
            showSearch
            aria-label={t('business.k8s.contextBar.cluster')}
            loading={loadingClusters}
            placeholder={t('business.k8s.workload.field.cluster')}
            value={effectiveClusterId}
            onChange={handleClusterSelect}
            className="ops-select-md"
          >
            {clusters.map((cluster) => (
              <Select.Option key={cluster.id} value={cluster.id}>
                {cluster.name}
              </Select.Option>
            ))}
          </Select>
          {activeCluster?.environment ? (
            <Tag size="small" color="arcoblue">
              {activeCluster.environment}
            </Tag>
          ) : null}
          {activeCluster?.status ? (
            <StatusBadge
              status={activeCluster.status}
              label={t(`business.k8s.cluster.status.${activeCluster.status}`, {
                defaultValue: activeCluster.status,
              })}
            />
          ) : null}
          {activeCluster?.businessScopeName ? (
            <Tag size="small">
              {`${t('business.k8s.contextBar.scope')}: ${activeCluster.businessScopeName}`}
            </Tag>
          ) : null}
          {showNamespace && effectiveClusterId && !loadingNamespaces ? (
            <Tag size="small">
              {t('business.k8s.contextBar.namespaceScope', { count: namespaces.length })}
            </Tag>
          ) : null}
        </div>

        {showNamespace ? (
          <div className="ops-context-bar__field">
            <span className="ops-context-bar__label">{t('business.k8s.contextBar.namespace')}</span>
            <Select
              allowClear={allowClearNamespace}
              showSearch
              allowCreate
              aria-label={t('business.k8s.contextBar.namespace')}
              disabled={!effectiveClusterId}
              loading={loadingNamespaces}
              placeholder={t('business.k8s.contextBar.allNamespaces')}
              value={effectiveNamespace || undefined}
              onChange={handleNamespaceSelect}
              className="ops-select-md"
            >
              {namespaces.map((ns) => (
                <Select.Option key={ns.name} value={ns.name}>
                  {ns.name}
                </Select.Option>
              ))}
            </Select>
          </div>
        ) : null}
      </div>

      {extra || (inRouter && activeCluster) ? (
        <div className="ops-context-bar__extra">
          <Space size={8} wrap>
            {inRouter && activeCluster ? (
              <ClusterContextQuickActions clusterId={activeCluster.id} namespace={effectiveNamespace} />
            ) : null}
            {extra}
          </Space>
        </div>
      ) : null}
    </section>
  );
}
