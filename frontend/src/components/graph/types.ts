import type { ReactNode } from 'react';

/**
 * Visual status of a graph node. This is intentionally domain-neutral: business
 * adapters map their own state machine values onto these tones.
 */
export type GraphStageStatus =
  'neutral' | 'pending' | 'running' | 'success' | 'warning' | 'danger' | 'skipped';

export type GraphStageEdgeStatus = 'default' | 'active' | 'error' | 'cycle';

export interface GraphStageNodeData {
  /** Primary label shown in the node header. */
  title: ReactNode;
  /** Optional secondary line (name, code, owner...). */
  subtitle?: ReactNode;
  /** Monospace identifier shown under the title. */
  code?: ReactNode;
  /** Small tags rendered in the node body. */
  tags?: ReactNode;
  /** Status tone; the adapter supplies the localized label. */
  status?: GraphStageStatus;
  statusLabel?: ReactNode;
  /** Inline validation or execution error text. */
  error?: ReactNode;
  /** Free-form data for business renderers; never interpreted by Base. */
  [key: string]: unknown;
}

export interface GraphStageNode {
  id: string;
  /** View-only position. Base never persists it. */
  position?: { x: number; y: number };
  data: GraphStageNodeData;
  type?: string;
  draggable?: boolean;
  selectable?: boolean;
}

export interface GraphStageEdge {
  id: string;
  source: string;
  target: string;
  label?: ReactNode;
  status?: GraphStageEdgeStatus;
  type?: string;
  animated?: boolean;
}

export interface GraphStageLabels {
  /** Accessible name for the canvas region. */
  ariaLabel: string;
  empty: ReactNode;
  error: ReactNode;
  fitView: string;
  zoomIn: string;
  zoomOut: string;
  zoomLevel: (percent: number) => string;
  legend?: ReactNode;
  nodeAriaLabel?: (node: GraphStageNode) => string;
  edgeAriaLabel?: (edge: GraphStageEdge) => string;
}

export interface GraphStageLayoutOptions {
  direction?: 'LR' | 'TB';
  nodeWidth?: number;
  nodeHeight?: number;
  nodeSep?: number;
  rankSep?: number;
}

export interface GraphStageProps {
  nodes: GraphStageNode[];
  edges: GraphStageEdge[];
  labels: GraphStageLabels;
  /** `layered` runs the built-in dagre adapter; `none` keeps supplied positions. */
  layout?: 'none' | 'layered';
  layoutOptions?: GraphStageLayoutOptions;
  readOnly?: boolean;
  fitView?: boolean;
  showMiniMap?: boolean;
  selectedNodeId?: string | null;
  selectedEdgeId?: string | null;
  className?: string;
  toolbar?: ReactNode;
  legend?: ReactNode;
  inspector?: ReactNode;
  empty?: ReactNode;
  error?: ReactNode;
  renderNode?: (node: GraphStageNode) => ReactNode;
  onNodeSelect?: (nodeId: string | null) => void;
  onEdgeSelect?: (edgeId: string | null) => void;
  onConnect?: (source: string, target: string) => void;
  onEdgeDelete?: (edgeId: string) => void;
  onNodesChange?: (nodes: GraphStageNode[]) => void;
  onViewportChange?: (viewport: { x: number; y: number; zoom: number }) => void;
}
