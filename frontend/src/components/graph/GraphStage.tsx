import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useViewport,
  type Connection,
  type Edge,
  type NodeMouseHandler,
  type EdgeMouseHandler,
} from '@xyflow/react';
import '@xyflow/react/base.css';
import GraphNodeCard, { type PantheonGraphNode } from './GraphNode';
import { GraphNodeRenderContext } from './GraphNodeContext';
import { layoutGraph } from './layout';
import type { GraphStageEdge, GraphStageLabels, GraphStageNode, GraphStageProps } from './types';
import './graph-stage.css';

const NODE_TYPES = { pantheon: GraphNodeCard };
const FIT_VIEW_OPTIONS = { padding: '5%', minZoom: 0.6 } as const;

function buildLayoutSignature(nodes: GraphStageNode[]): string {
  return JSON.stringify(
    nodes
      .map((node) => [node.id, node.position?.x ?? 0, node.position?.y ?? 0] as const)
      .sort((left, right) => left[0].localeCompare(right[0])),
  );
}

interface StageToolbarProps {
  readonly labels: GraphStageLabels;
}

function StageToolbar({ labels }: Readonly<StageToolbarProps>) {
  const { fitView, zoomIn, zoomOut } = useReactFlow<PantheonGraphNode, Edge>();
  const { zoom } = useViewport();
  return (
    <div className="pantheon-graph-stage__zoom" role="group" aria-label={labels.ariaLabel}>
      <button
        type="button"
        className="pantheon-graph-stage__tool"
        aria-label={labels.zoomOut}
        onClick={() => void zoomOut({ duration: 120 })}
      >
        −
      </button>
      <span className="pantheon-graph-stage__zoom-value" aria-live="polite">
        {labels.zoomLevel(Math.round(zoom * 100))}
      </span>
      <button
        type="button"
        className="pantheon-graph-stage__tool"
        aria-label={labels.zoomIn}
        onClick={() => void zoomIn({ duration: 120 })}
      >
        +
      </button>
      <button
        type="button"
        className="pantheon-graph-stage__tool pantheon-graph-stage__tool--text"
        aria-label={labels.fitView}
        onClick={() => void fitView({ ...FIT_VIEW_OPTIONS, duration: 160 })}
      >
        {labels.fitView}
      </button>
    </div>
  );
}

function toFlowNodes(
  nodes: GraphStageNode[],
  selectedNodeId: string | null | undefined,
  readOnly: boolean,
): PantheonGraphNode[] {
  return nodes.map((node) => ({
    id: node.id,
    type: 'pantheon',
    position: node.position ?? { x: 0, y: 0 },
    data: node.data,
    draggable: readOnly ? false : node.draggable !== false,
    selectable: node.selectable !== false,
    selected: node.id === selectedNodeId,
  }));
}

function toFlowEdges(edges: GraphStageEdge[], selectedEdgeId: string | null | undefined): Edge[] {
  return edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    label: edge.label,
    animated: edge.animated,
    selected: edge.id === selectedEdgeId,
    className: `pantheon-graph-edge is-${edge.status ?? 'default'}`,
    markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
  }));
}

function GraphStageCanvas({
  nodes,
  edges,
  labels,
  layout = 'layered',
  layoutOptions,
  readOnly = false,
  fitView = true,
  showMiniMap = false,
  selectedNodeId = null,
  selectedEdgeId = null,
  className,
  toolbar,
  legend,
  inspector,
  empty,
  error,
  renderNode,
  onNodeSelect,
  onEdgeSelect,
  onConnect,
  onEdgeDelete,
  onNodesChange,
  onViewportChange,
}: Readonly<GraphStageProps>) {
  const laidOut = useMemo(() => {
    if (layout !== 'layered') {
      return { nodes, width: 0, height: 0 };
    }
    return layoutGraph(nodes, edges, layoutOptions);
  }, [edges, layout, layoutOptions, nodes]);

  const layoutSignature = useMemo(() => buildLayoutSignature(laidOut.nodes), [laidOut.nodes]);

  const [flowNodes, setFlowNodes, handleNodesChange] = useNodesState<PantheonGraphNode>(
    toFlowNodes(laidOut.nodes, selectedNodeId, readOnly),
  );
  const [flowEdges, setFlowEdges, handleEdgesChange] = useEdgesState<Edge>(
    toFlowEdges(edges, selectedEdgeId),
  );

  useEffect(() => {
    setFlowNodes(toFlowNodes(laidOut.nodes, selectedNodeId, readOnly));
  }, [laidOut.nodes, readOnly, selectedNodeId, setFlowNodes]);

  useEffect(() => {
    setFlowEdges(toFlowEdges(edges, selectedEdgeId));
  }, [edges, selectedEdgeId, setFlowEdges]);

  const reactFlow = useReactFlow<PantheonGraphNode, Edge>();
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const skipFitSignatureRef = useRef<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const update = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setReady(true);
      }
    };
    queueMicrotask(update);
    if (typeof ResizeObserver === 'undefined') {
      queueMicrotask(() => setReady(true));
      return;
    }
    const observer = new ResizeObserver(update);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!ready) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') {
      return;
    }
    let resizeFrame: number | undefined;
    const observer = new ResizeObserver(() => {
      if (resizeFrame !== undefined) {
        globalThis.cancelAnimationFrame?.(resizeFrame);
      }
      resizeFrame = globalThis.requestAnimationFrame?.(() => {
        void reactFlow.fitView({ ...FIT_VIEW_OPTIONS, duration: 0 });
      });
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      if (resizeFrame !== undefined) {
        globalThis.cancelAnimationFrame?.(resizeFrame);
      }
    };
  }, [reactFlow, ready]);

  useEffect(() => {
    if (!fitView || !ready || laidOut.nodes.length === 0) {
      return;
    }
    if (skipFitSignatureRef.current === layoutSignature) {
      skipFitSignatureRef.current = null;
      return;
    }
    const handle = globalThis.requestAnimationFrame?.(() => {
      void reactFlow.fitView({ ...FIT_VIEW_OPTIONS, duration: 160 });
    });
    return () => {
      if (handle !== undefined) {
        globalThis.cancelAnimationFrame?.(handle);
      }
    };
  }, [fitView, laidOut.nodes.length, layoutSignature, reactFlow, ready]);

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (readOnly || !connection.source || !connection.target) {
        return;
      }
      onConnect?.(connection.source, connection.target);
    },
    [onConnect, readOnly],
  );

  const handleNodeClick = useCallback<NodeMouseHandler<PantheonGraphNode>>(
    (_event, node) => {
      onNodeSelect?.(node.id);
    },
    [onNodeSelect],
  );

  const handleEdgeClick = useCallback<EdgeMouseHandler<Edge>>(
    (_event, edge) => {
      onEdgeSelect?.(edge.id);
    },
    [onEdgeSelect],
  );

  const handlePaneClick = useCallback(() => {
    onNodeSelect?.(null);
    onEdgeSelect?.(null);
  }, [onEdgeSelect, onNodeSelect]);

  const handleNodeDragStop = useCallback(
    (_event: MouseEvent | TouchEvent, node: PantheonGraphNode) => {
      if (readOnly) {
        return;
      }
      const nextNodes = laidOut.nodes.map((item) =>
        item.id === node.id ? { ...item, position: node.position } : item,
      );
      skipFitSignatureRef.current = buildLayoutSignature(nextNodes);
      onNodesChange?.(nextNodes);
    },
    [laidOut.nodes, onNodesChange, readOnly],
  );

  const handleEdgesDelete = useCallback(
    (deleted: Edge[]) => {
      if (readOnly) {
        return;
      }
      for (const edge of deleted) {
        onEdgeDelete?.(edge.id);
      }
    },
    [onEdgeDelete, readOnly],
  );

  const contextValue = useMemo(
    () => ({ labels, readOnly, renderNode }),
    [labels, readOnly, renderNode],
  );

  const stageClassName = [
    'pantheon-graph-stage',
    inspector ? 'has-inspector' : '',
    readOnly ? 'is-readonly' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={stageClassName}>
      <div
        ref={canvasRef}
        className="pantheon-graph-stage__canvas"
        role="application"
        aria-label={labels.ariaLabel}
      >
        {error !== undefined ? (
          <div className="pantheon-graph-stage__error" role="alert">
            {error}
          </div>
        ) : null}
        {laidOut.nodes.length === 0 ? (
          <div className="pantheon-graph-stage__empty">{empty ?? labels.empty}</div>
        ) : !ready ? (
          <div className="pantheon-graph-stage__pending" aria-hidden="true" />
        ) : (
          <GraphNodeRenderContext.Provider value={contextValue}>
            <ReactFlow<PantheonGraphNode, Edge>
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={NODE_TYPES}
              onNodesChange={handleNodesChange}
              onEdgesChange={handleEdgesChange}
              onNodeClick={handleNodeClick}
              onEdgeClick={handleEdgeClick}
              onPaneClick={handlePaneClick}
              onNodeDragStop={handleNodeDragStop}
              onEdgesDelete={handleEdgesDelete}
              onConnect={handleConnect}
              onMoveEnd={(_event, viewport) => onViewportChange?.(viewport)}
              nodesDraggable={!readOnly}
              nodesConnectable={!readOnly}
              edgesReconnectable={false}
              deleteKeyCode={null}
              fitView={fitView}
              fitViewOptions={FIT_VIEW_OPTIONS}
              minZoom={0.35}
              maxZoom={1.75}
              proOptions={{ hideAttribution: false }}
            >
              <Background
                variant={BackgroundVariant.Dots}
                gap={16}
                size={1}
                color="var(--graph-grid)"
              />
              <Panel position="top-left" className="pantheon-graph-stage__tools">
                {toolbar}
              </Panel>
              <Panel position="top-right">
                <StageToolbar labels={labels} />
              </Panel>
              {(legend ?? labels.legend) ? (
                <Panel position="bottom-left" className="pantheon-graph-stage__legend">
                  {legend ?? labels.legend}
                </Panel>
              ) : null}
              {showMiniMap ? (
                <MiniMap
                  pannable
                  zoomable
                  position="bottom-right"
                  className="pantheon-graph-stage__minimap"
                  style={{ width: 140, height: 90 }}
                />
              ) : null}
            </ReactFlow>
          </GraphNodeRenderContext.Provider>
        )}
      </div>
      {inspector ? <aside className="pantheon-graph-stage__inspector">{inspector}</aside> : null}
    </div>
  );
}

/**
 * Pantheon GraphStage: a domain-neutral graph canvas built on React Flow.
 *
 * Base owns viewport, node/edge primitives, selection, layout adapter, toolbar,
 * legend, inspector slot and accessibility. Business modules own node data,
 * edge semantics and inspection forms.
 */
export default function GraphStage(props: Readonly<GraphStageProps>) {
  return (
    <ReactFlowProvider>
      <GraphStageCanvas {...props} />
    </ReactFlowProvider>
  );
}
