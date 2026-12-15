import { useContext } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { GraphNodeRenderContext } from './GraphNodeContext';
import type { GraphStageLabels, GraphStageNodeData } from './types';
import './graph-stage.css';

export type PantheonGraphNode = Node<GraphStageNodeData, 'pantheon'>;

function resolveNodeAriaLabel(
  data: GraphStageNodeData,
  labels: GraphStageLabels,
  id: string,
): string {
  const title = typeof data.title === 'string' ? data.title : '';
  return labels.nodeAriaLabel?.({ id, data }) ?? (title || id);
}

export default function GraphNodeCard({
  id,
  data,
  selected,
  isConnectable,
}: Readonly<NodeProps<PantheonGraphNode>>) {
  const context = useContext(GraphNodeRenderContext);
  if (!context) {
    return null;
  }
  if (context.renderNode) {
    return (
      <>
        <Handle
          type="target"
          position={Position.Left}
          isConnectable={isConnectable}
          className="pantheon-graph-node__handle pantheon-graph-node__handle--target"
        />
        <div
          className={[
            'pantheon-graph-node',
            'pantheon-graph-node--custom',
            selected ? 'is-selected' : '',
            context.readOnly ? 'is-readonly' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          role="group"
          aria-label={resolveNodeAriaLabel(data, context.labels, id)}
        >
          {context.renderNode({ id, data })}
        </div>
        <Handle
          type="source"
          position={Position.Right}
          isConnectable={isConnectable}
          className="pantheon-graph-node__handle pantheon-graph-node__handle--source"
        />
      </>
    );
  }

  const status = data.status ?? 'neutral';
  return (
    <>
      <Handle
        type="target"
        position={Position.Left}
        isConnectable={isConnectable}
        className="pantheon-graph-node__handle pantheon-graph-node__handle--target"
      />
      <div
        className={[
          'pantheon-graph-node',
          `is-status-${status}`,
          selected ? 'is-selected' : '',
          context.readOnly ? 'is-readonly' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        role="group"
        aria-label={resolveNodeAriaLabel(data, context.labels, id)}
      >
        <div className="pantheon-graph-node__head">
          <span className="pantheon-graph-node__title">{data.title}</span>
          {data.statusLabel ? (
            <span className="pantheon-graph-node__status">{data.statusLabel}</span>
          ) : null}
        </div>
        {data.subtitle ? (
          <div className="pantheon-graph-node__subtitle">{data.subtitle}</div>
        ) : null}
        {data.code ? <div className="pantheon-graph-node__code">{data.code}</div> : null}
        {data.tags ? <div className="pantheon-graph-node__tags">{data.tags}</div> : null}
        {data.error ? <div className="pantheon-graph-node__error">{data.error}</div> : null}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        isConnectable={isConnectable}
        className="pantheon-graph-node__handle pantheon-graph-node__handle--source"
      />
    </>
  );
}
