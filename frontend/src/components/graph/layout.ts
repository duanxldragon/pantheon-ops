import dagre from '@dagrejs/dagre';
import type { GraphStageEdge, GraphStageLayoutOptions, GraphStageNode } from './types';

export interface GraphLayoutResult {
  readonly nodes: GraphStageNode[];
  readonly width: number;
  readonly height: number;
}

const DEFAULT_NODE_WIDTH = 240;
const DEFAULT_NODE_HEIGHT = 96;

/**
 * Deterministic layered layout for small/medium DAGs (1–200 nodes).
 *
 * The graph stage never persists positions: positions are derived from the
 * business graph on every render. Callers that need free placement can pass
 * `layout="none"` and own the positions themselves.
 */
export function layoutGraph(
  nodes: GraphStageNode[],
  edges: GraphStageEdge[],
  options: GraphStageLayoutOptions = {},
): GraphLayoutResult {
  if (nodes.length === 0) {
    return { nodes: [], width: 0, height: 0 };
  }

  const nodeWidth = options.nodeWidth ?? DEFAULT_NODE_WIDTH;
  const nodeHeight = options.nodeHeight ?? DEFAULT_NODE_HEIGHT;
  const graph = new dagre.graphlib.Graph({ multigraph: true, directed: true });
  graph.setGraph({
    rankdir: options.direction ?? 'LR',
    nodesep: options.nodeSep ?? 40,
    ranksep: options.rankSep ?? 72,
    marginx: 16,
    marginy: 16,
  });
  graph.setDefaultEdgeLabel(() => ({}));

  const known = new Set(nodes.map((node) => node.id));
  for (const node of nodes) {
    graph.setNode(node.id, { width: nodeWidth, height: nodeHeight });
  }
  for (const edge of edges) {
    if (!known.has(edge.source) || !known.has(edge.target) || edge.source === edge.target) {
      continue;
    }
    graph.setEdge(edge.source, edge.target, {}, edge.id);
  }

  dagre.layout(graph);

  const positioned = nodes.map((node) => {
    const laidOut = graph.node(node.id) as { x: number; y: number } | undefined;
    if (!laidOut) {
      return node;
    }
    return {
      ...node,
      position: {
        x: Math.round(laidOut.x - nodeWidth / 2),
        y: Math.round(laidOut.y - nodeHeight / 2),
      },
    };
  });

  const graphLabel = graph.graph() as { width?: number; height?: number };
  return {
    nodes: positioned,
    width: Math.max(0, Math.round(graphLabel.width ?? 0)),
    height: Math.max(0, Math.round(graphLabel.height ?? 0)),
  };
}
