import { createContext, type ReactNode } from 'react';
import type { GraphStageLabels, GraphStageNode } from './types';

export interface GraphNodeRenderContextValue {
  readonly labels: GraphStageLabels;
  readonly readOnly: boolean;
  readonly renderNode?: (node: GraphStageNode) => ReactNode;
}

export const GraphNodeRenderContext = createContext<GraphNodeRenderContextValue | null>(null);
