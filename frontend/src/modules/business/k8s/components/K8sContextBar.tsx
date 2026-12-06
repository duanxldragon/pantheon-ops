import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Select, Space, Tag } from '@arco-design/web-react';
import { useOpsContext } from '../../shared/opsContextStore';
import {
  getK8sClusterList,
  getK8sNamespaces,
  type K8sClusterRow,
  type K8sNamespaceRow,
} from '../api';
import '../../shared/ops-shared.css';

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
  const { context, setClusterId: setStoreClusterId, setNamespace: setStoreNamespace } = useOpsContext();
  const [clusters, setClusters] = useState<K8sClusterRow[]>([]);
  const [namespaces, setNamespaces] = useState<K8sNamespaceRow[]>([]);
  const [loadingClusters, setLoadingClusters] = useState(false);
  const [loadingNamespaces, setLoadingNamespaces] = useState(false);

  const effectiveClusterId = controlledClusterId ?? context.clusterId;
  const effectiveNamespace = controlledNamespace ?? context.namespace ?? '';

  const loadClusters = useCallback(async () => {
    setLoadingClusters(true);
    try {
      const result = await getK8sClusterList({ page: 1, pageSize: 100 });
      const items = result.items ?? [];
      setClusters(items);
      onClustersLoaded?.(items);
      if (autoSelectFirstCluster && !effectiveClusterId && items.length > 0) {
        const first = items[0];
        setStoreClusterId(first.id);
        onClusterChange?.(first.id, first);
      }
    } catch {
      // best-effort cluster selector load
    } finally {
      setLoadingClusters(false);
    }
  }, [autoSelectFirstCluster, effectiveClusterId, onClusterChange, onClustersLoaded, setStoreClusterId]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadClusters();
    });
  }, [loadClusters]);

  useEffect(() => {
    let active = true;
    if (!showNamespace || !effectiveClusterId) {
      queueMicrotask(() => {
        if (!active) return;
        setNamespaces([]);
        onNamespacesLoaded?.([]);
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
          onNamespacesLoaded?.(items);
        })
        .catch(() => {
          if (!active) return;
          setNamespaces([]);
          onNamespacesLoaded?.([]);
        })
        .finally(() => {
          if (active) setLoadingNamespaces(false);
        });
    });
    return () => {
      active = false;
    };
  }, [effectiveClusterId, onNamespacesLoaded, showNamespace]);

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
    <div className="ops-context-bar" role="region" aria-label={t('business.k8s.contextBar.ariaLabel')}>
      <div className="ops-context-bar__selectors">
        <div className="ops-context-bar__field">
          <span className="ops-context-bar__label">{t('business.k8s.contextBar.cluster')}</span>
          <Select
            allowClear={allowClearCluster}
            showSearch
            loading={loadingClusters}
            placeholder={t('business.k8s.workload.field.cluster')}
            value={effectiveClusterId}
            onChange={handleClusterSelect}
            style={{ width: 220 }}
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
        </div>

        {showNamespace ? (
          <div className="ops-context-bar__field">
            <span className="ops-context-bar__label">{t('business.k8s.contextBar.namespace')}</span>
            <Select
              allowClear={allowClearNamespace}
              showSearch
              allowCreate
              disabled={!effectiveClusterId}
              loading={loadingNamespaces}
              placeholder={t('business.k8s.contextBar.allNamespaces')}
              value={effectiveNamespace || undefined}
              onChange={handleNamespaceSelect}
              style={{ width: 200 }}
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

      {extra ? (
        <div className="ops-context-bar__extra">
          <Space size={8} wrap>
            {extra}
          </Space>
        </div>
      ) : null}
    </div>
  );
}
