import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Space, Tag, Typography } from '@arco-design/web-react';
import { IconLaunch } from '@arco-design/web-react/icon';
import type { ArgoCDApplicationRow, ArgoCDResourceTreeNode } from './api';

interface FlowNode {
  id: string;
  kind: string;
  name: string;
  namespace?: string;
  health: string;
  syncStatus?: string;
  isRoot?: boolean;
  depth: number;
  parentIds: string[];
  raw?: ArgoCDResourceTreeNode;
}

interface FlowEdge {
  key: string;
  fromId: string;
  toId: string;
  tone: 'healthy' | 'warning' | 'danger' | 'progressing' | 'neutral';
}

interface CurveSpec {
  key: string;
  path: string;
  tone: FlowEdge['tone'];
}

function resourceKey(node: ArgoCDResourceTreeNode): string {
  return node.uid || `${node.kind}/${node.namespace || ''}/${node.name}`;
}

function resolveTone(health?: string, syncStatus?: string): FlowEdge['tone'] {
  const h = (health ?? '').toLowerCase();
  const s = (syncStatus ?? '').toLowerCase();
  if (h === 'degraded' || h === 'missing' || h === 'error' || s === 'failed') return 'danger';
  if (h === 'progressing' || s === 'running') return 'progressing';
  if (s === 'outofsync' || h === 'suspended') return 'warning';
  if (h === 'healthy' || s === 'synced' || s === 'succeeded') return 'healthy';
  return 'neutral';
}

function tagColorForStatus(status?: string): string {
  const lower = (status ?? '').toLowerCase();
  if (lower === 'synced' || lower === 'healthy' || lower === 'succeeded') return 'green';
  if (lower === 'outofsync' || lower === 'degraded' || lower === 'suspended') return 'orange';
  if (lower === 'error' || lower === 'failed' || lower === 'missing') return 'red';
  if (lower === 'progressing' || lower === 'running') return 'arcoblue';
  return 'gray';
}

export interface ArgoCDResourceFlowGraphProps {
  readonly app: ArgoCDApplicationRow;
  readonly nodes: readonly ArgoCDResourceTreeNode[];
  readonly syncStatus?: string;
  readonly healthStatus?: string;
  readonly onSelectResource?: (node: ArgoCDResourceTreeNode) => void;
  readonly onOpenWorkload?: (node: ArgoCDResourceTreeNode) => void;
}

function resolveParentIds(
  node: ArgoCDResourceTreeNode,
  rootId: string,
  byUid: Map<string, ArgoCDResourceTreeNode>,
  byTriple: Map<string, ArgoCDResourceTreeNode>,
): string[] {
  const id = resourceKey(node);
  const parents: string[] = [];
  for (const ref of node.parentRefs || []) {
    const parent =
      (ref.uid ? byUid.get(ref.uid) : undefined) ||
      byTriple.get(`${ref.kind || ''}/${node.namespace || ''}/${ref.name || ''}`);
    if (!parent) continue;
    const pId = resourceKey(parent);
    if (pId !== id && !parents.includes(pId)) {
      parents.push(pId);
    }
  }
  return parents.length > 0 ? parents : [rootId];
}

function buildArgoCDFlowLayout(
  app: ArgoCDApplicationRow,
  nodes: readonly ArgoCDResourceTreeNode[],
  syncStatus?: string,
  healthStatus?: string,
): { layers: FlowNode[][]; edges: FlowEdge[] } {
  const rootId = `app:${app.id}`;
  const byUid = new Map<string, ArgoCDResourceTreeNode>();
  const byTriple = new Map<string, ArgoCDResourceTreeNode>();
  for (const node of nodes) {
    if (node.uid) byUid.set(node.uid, node);
    byTriple.set(`${node.kind}/${node.namespace || ''}/${node.name}`, node);
  }

  const parentMap = new Map<string, string[]>();
  for (const node of nodes) {
    parentMap.set(resourceKey(node), resolveParentIds(node, rootId, byUid, byTriple));
  }

  const depthMemo = new Map<string, number>([[rootId, 0]]);
  const visiting = new Set<string>();
  const getDepth = (id: string): number => {
    if (depthMemo.has(id)) return depthMemo.get(id)!;
    if (visiting.has(id)) return 1;
    visiting.add(id);
    const parents = parentMap.get(id) ?? [rootId];
    let maxParent = 0;
    for (const pid of parents) {
      maxParent = Math.max(maxParent, getDepth(pid));
    }
    visiting.delete(id);
    const d = Math.min(maxParent + 1, 6);
    depthMemo.set(id, d);
    return d;
  };

  const flowNodes: FlowNode[] = [
    {
      id: rootId,
      kind: 'Application',
      name: app.name,
      namespace: app.destinationNamespace || 'default',
      health: healthStatus || app.healthStatus || '-',
      syncStatus: syncStatus || app.syncStatus || app.status || '-',
      isRoot: true,
      depth: 0,
      parentIds: [],
    },
  ];

  for (const node of nodes) {
    const id = resourceKey(node);
    flowNodes.push({
      id,
      kind: node.kind,
      name: node.name,
      namespace: node.namespace,
      health: node.health?.status || node.status || '-',
      syncStatus: node.syncStatus,
      depth: getDepth(id),
      parentIds: parentMap.get(id) ?? [rootId],
      raw: node,
    });
  }

  const maxDepth = flowNodes.reduce((acc, n) => Math.max(acc, n.depth), 0);
  const layers: FlowNode[][] = Array.from({ length: maxDepth + 1 }, () => []);
  const edges: FlowEdge[] = [];
  for (const fn of flowNodes) {
    layers[fn.depth].push(fn);
    for (const pid of fn.parentIds) {
      edges.push({
        key: `${pid}->${fn.id}`,
        fromId: pid,
        toId: fn.id,
        tone: resolveTone(fn.health, fn.syncStatus),
      });
    }
  }
  return { layers, edges };
}

export default function ArgoCDResourceFlowGraph({
  app,
  nodes,
  syncStatus,
  healthStatus,
  onSelectResource,
  onOpenWorkload,
}: ArgoCDResourceFlowGraphProps) {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLElement | null>(null);
  const nodeRefs = useRef<Map<string, HTMLDivElement | null>>(new Map());
  const [curves, setCurves] = useState<CurveSpec[]>([]);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });

  const { layers, edges } = useMemo(
    () => buildArgoCDFlowLayout(app, nodes, syncStatus, healthStatus),
    [app, healthStatus, nodes, syncStatus],
  );

  const recomputeCurves = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const width = Math.max(container.scrollWidth, Math.round(containerRect.width));
    const height = Math.max(container.scrollHeight, Math.round(containerRect.height));
    setCanvasSize({ width, height });

    const nextCurves: CurveSpec[] = [];
    for (const edge of edges) {
      const fromEl = nodeRefs.current.get(edge.fromId);
      const toEl = nodeRefs.current.get(edge.toId);
      if (!fromEl || !toEl) continue;
      const fromRect = fromEl.getBoundingClientRect();
      const toRect = toEl.getBoundingClientRect();
      const x1 = fromRect.right - containerRect.left + container.scrollLeft;
      const y1 = fromRect.top + fromRect.height / 2 - containerRect.top + container.scrollTop;
      const x2 = toRect.left - containerRect.left + container.scrollLeft;
      const y2 = toRect.top + toRect.height / 2 - containerRect.top + container.scrollTop;
      const dx = Math.max(30, Math.abs(x2 - x1) * 0.45);
      nextCurves.push({
        key: edge.key,
        path: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`,
        tone: edge.tone,
      });
    }
    setCurves(nextCurves);
  }, [edges]);

  useLayoutEffect(() => {
    recomputeCurves();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => recomputeCurves());
    ro.observe(container);
    return () => ro.disconnect();
  }, [layers, recomputeCurves]);

  const stageLabel = (depth: number): string => {
    if (depth === 0) return t('business.cicd.argocd.flow.stageApp');
    if (depth === 1) return t('business.cicd.argocd.flow.stageRootResources');
    if (depth === 2) return t('business.cicd.argocd.flow.stageControllers');
    return t('business.cicd.argocd.flow.stagePods');
  };

  return (
    <section ref={containerRef} className="ops-flow-canvas" aria-label={t('business.cicd.argocd.detail.tabResourceTree')}>
      {curves.length > 0 && canvasSize.width > 0 ? (
        <svg className="ops-flow-canvas__svg" width={canvasSize.width} height={canvasSize.height} aria-hidden="true">
          <defs>
            {(['healthy', 'warning', 'danger', 'progressing', 'neutral'] as const).map((tone) => (
              <marker
                key={tone}
                id={`argocd-arrow-${tone}`}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" className={`ops-flow-arrow is-${tone}`} />
              </marker>
            ))}
          </defs>
          {curves.map((curve) => (
            <path
              key={curve.key}
              d={curve.path}
              className={`ops-flow-edge is-${curve.tone}`}
              markerEnd={`url(#argocd-arrow-${curve.tone})`}
            />
          ))}
        </svg>
      ) : null}

      <div className="ops-flow-layers">
        {layers.map((layer, depth) =>
          layer.length === 0 ? null : (
            <div key={layer[0].id} className="ops-flow-layer">
              <Typography.Text type="secondary" className="ops-flow-layer__title">
                {stageLabel(depth)}
              </Typography.Text>
              {layer.map((item) => {
                const tone = resolveTone(item.health, item.syncStatus);
                const workloadKind = item.kind.toLowerCase();
                const isWorkload = !item.isRoot && ['deployment', 'statefulset', 'daemonset'].includes(workloadKind);
                const clickable = Boolean(item.raw && onSelectResource);
                return (
                  <div
                    key={item.id}
                    ref={(el) => {
                      nodeRefs.current.set(item.id, el);
                    }}
                    className={`ops-flow-node is-${tone}${item.isRoot ? ' is-root' : ''}${clickable ? ' is-clickable' : ''}`}
                    role={clickable ? 'button' : undefined}
                    tabIndex={clickable ? 0 : undefined}
                    onClick={() => {
                      if (item.raw && onSelectResource) onSelectResource(item.raw);
                    }}
                    onKeyDown={(e) => {
                      if (clickable && item.raw && onSelectResource && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        onSelectResource(item.raw);
                      }
                    }}
                  >
                    <div className="ops-flow-node__head">
                      <Tag size="small" color={item.isRoot ? 'purple' : 'arcoblue'}>
                        {item.kind}
                      </Tag>
                      {item.namespace ? (
                        <Typography.Text type="secondary" className="ops-text-caption">
                          {item.namespace}
                        </Typography.Text>
                      ) : null}
                    </div>
                    <Typography.Text className="ops-flow-node__name" ellipsis={{ showTooltip: true }}>
                      {item.name}
                    </Typography.Text>
                    <Space size={4} wrap className="ops-flow-node__meta">
                      {item.health && item.health !== '-' ? (
                        <Tag size="small" color={tagColorForStatus(item.health)}>
                          {item.health}
                        </Tag>
                      ) : null}
                      {item.syncStatus && item.syncStatus !== '-' ? (
                        <Tag size="small" color={tagColorForStatus(item.syncStatus)}>
                          {item.syncStatus}
                        </Tag>
                      ) : null}
                      {isWorkload && item.raw && onOpenWorkload ? (
                        <Button
                          type="text"
                          size="mini"
                          icon={<IconLaunch />}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenWorkload(item.raw!);
                          }}
                        >
                          {t('business.cicd.argocd.detail.openK8sWorkload')}
                        </Button>
                      ) : null}
                    </Space>
                  </div>
                );
              })}
            </div>
          ),
        )}
      </div>
    </section>
  );
}
