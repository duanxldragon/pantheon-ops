import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Space, Typography } from '@arco-design/web-react';
import { IconClose } from '@arco-design/web-react/icon';
import { Status, type StatusTone } from '../../../../components';
import type { TemplateDagCheck, TemplateDagIssue, TemplateDagNode } from './dag';

interface EdgeCurve {
  key: string;
  path: string;
  isCycle: boolean;
  isActive: boolean;
}

export interface DagStepRuntimeInfo {
  readonly status: string;
  readonly durationSec?: number;
  readonly attemptNo?: number;
}

export interface TemplateDagCanvasProps {
  readonly dagCheck: TemplateDagCheck;
  readonly activeStepIndex?: number | null;
  readonly readOnly?: boolean;
  readonly stepRuntimeByCode?: Readonly<Record<string, DagStepRuntimeInfo>>;
  readonly formatIssue?: (issue: TemplateDagIssue) => string;
  readonly onFocusStep?: (index: number) => void;
  readonly onSelectStepCode?: (stepCode: string) => void;
  readonly onRemoveDependency?: (stepIndex: number, dependency: string) => void;
  readonly actions?: ReactNode;
}

function runtimeStatusTone(status: string): StatusTone {
  if (status === 'success') return 'success';
  if (status === 'running') return 'running';
  if (status === 'failed') return 'error';
  if (status === 'skipped') return 'warning';
  return 'neutral';
}

function resolveDagEdgeClassName(curve: EdgeCurve): string {
  if (curve.isCycle) return 'deploy-dag__edge is-cycle';
  if (curve.isActive) return 'deploy-dag__edge is-active';
  return 'deploy-dag__edge';
}

function resolveDagEdgeMarker(curve: EdgeCurve): string {
  if (curve.isCycle) return 'url(#deploy-dag-arrow-cycle)';
  if (curve.isActive) return 'url(#deploy-dag-arrow-active)';
  return 'url(#deploy-dag-arrow)';
}

function buildDagLayerKey(layer: TemplateDagNode[]): string {
  return layer.map((node) => `${node.index}:${node.code || ''}`).join('|');
}

function buildDagNodeClassName(
  isError: boolean,
  isActive: boolean,
  runtimeStatus?: string,
): string {
  return [
    'deploy-dag__node',
    isError ? 'is-error' : '',
    isActive ? 'is-active' : '',
    runtimeStatus ? `is-status-${runtimeStatus}` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function DagValidationTags({
  issueCount,
  nodeCount,
  isolatedCount,
}: Readonly<{
  issueCount: number;
  nodeCount: number;
  isolatedCount: number;
}>) {
  const { t } = useTranslation();
  return (
    <Space size={6} wrap>
      {issueCount > 0 ? (
        <Status
          status="error"
          label={t('business.deploy.template.dag.issueCount', { count: issueCount })}
          size="small"
        />
      ) : null}
      {issueCount === 0 && nodeCount > 0 ? (
        <Status status="success" label={t('business.deploy.template.dag.valid')} size="small" />
      ) : null}
      {isolatedCount > 0 ? (
        <Status
          status="warning"
          label={`${t('business.deploy.template.dag.noDependencies')}: ${isolatedCount}`}
          size="small"
        />
      ) : null}
    </Space>
  );
}

function DagEdgeSvg({
  curves,
  canvasSize,
}: Readonly<{
  curves: EdgeCurve[];
  canvasSize: { width: number; height: number };
}>) {
  if (curves.length === 0 || canvasSize.width <= 0) {
    return null;
  }
  return (
    <svg
      className="deploy-dag__svg"
      width={canvasSize.width}
      height={canvasSize.height}
      aria-hidden="true"
    >
      <defs>
        <marker
          id="deploy-dag-arrow"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" className="deploy-dag__arrow-default" />
        </marker>
        <marker
          id="deploy-dag-arrow-active"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" className="deploy-dag__arrow-active" />
        </marker>
        <marker
          id="deploy-dag-arrow-cycle"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" className="deploy-dag__arrow-cycle" />
        </marker>
      </defs>
      {curves.map((curve) => (
        <path
          key={curve.key}
          d={curve.path}
          className={resolveDagEdgeClassName(curve)}
          markerEnd={resolveDagEdgeMarker(curve)}
        />
      ))}
    </svg>
  );
}

function DagNodeHeader({
  nodeIndex,
  label,
  runtime,
  canLocate,
  useStretchedTrigger,
  onActivate,
  onFocusStep,
}: Readonly<{
  nodeIndex: number;
  label: string;
  runtime?: DagStepRuntimeInfo;
  canLocate: boolean;
  useStretchedTrigger: boolean;
  onActivate: () => void;
  onFocusStep?: (index: number) => void;
}>) {
  const { t } = useTranslation();
  const titleText = `${nodeIndex + 1}. ${label}`;
  const statusLabel = runtime
    ? t(`business.deploy.task.status.${runtime.status}`, { defaultValue: runtime.status })
    : '';
  const durationSuffix = runtime?.durationSec === undefined ? '' : ` · ${runtime.durationSec}s`;
  const runtimeLabel = `${statusLabel}${durationSuffix}`;
  return (
    <div className="deploy-dag__node-head">
      {useStretchedTrigger ? (
        <button type="button" className="deploy-dag__node-trigger" onClick={onActivate}>
          {titleText}
        </button>
      ) : (
        <Typography.Text className="deploy-dag__node-title">{titleText}</Typography.Text>
      )}
      {runtime ? (
        <Status
          status={runtimeStatusTone(runtime.status)}
          label={runtimeLabel}
          size="small"
        />
      ) : null}
      {canLocate && onFocusStep ? (
        <Button
          size="mini"
          type="text"
          className="deploy-dag__node-action"
          aria-label={t('business.deploy.template.dag.locateNode', { index: nodeIndex + 1 })}
          onClick={(e) => {
            e.stopPropagation();
            onFocusStep(nodeIndex);
          }}
        >
          {t('business.deploy.template.dag.locate')}
        </Button>
      ) : null}
    </div>
  );
}

function DagNodeBody({
  node,
  runtime,
  canLocate,
  canRemoveDep,
  useStretchedTrigger,
  formatIssue,
  onActivate,
  onFocusStep,
  onRemoveDependency,
}: Readonly<{
  node: TemplateDagNode;
  runtime?: DagStepRuntimeInfo;
  canLocate: boolean;
  canRemoveDep: boolean;
  useStretchedTrigger: boolean;
  formatIssue?: (issue: TemplateDagIssue) => string;
  onActivate: () => void;
  onFocusStep?: (index: number) => void;
  onRemoveDependency?: (stepIndex: number, dependency: string) => void;
}>) {
  const { t } = useTranslation();
  const showNonDefaultPolicy = Boolean(node.failurePolicy && node.failurePolicy !== 'fail_fast');

  return (
    <>
      <DagNodeHeader
        nodeIndex={node.index}
        label={node.label}
        runtime={runtime}
        canLocate={canLocate}
        useStretchedTrigger={useStretchedTrigger}
        onActivate={onActivate}
        onFocusStep={onFocusStep}
      />
      <Typography.Text type="secondary" className="deploy-dag__node-code">
        {node.code || '-'}
      </Typography.Text>
      <Space wrap size={4} className="deploy-dag__node-meta">
        {node.stepType ? (
          <Status
            status="info"
            label={t(`business.deploy.template.stepType.${node.stepType}`, {
              defaultValue: node.stepType,
            })}
            variant="tag"
            size="small"
            showDot={false}
          />
        ) : null}
        {node.action ? (
          <Status
            status="neutral"
            label={t(`business.deploy.task.action.${node.action}`, { defaultValue: node.action })}
            variant="tag"
            size="small"
            showDot={false}
          />
        ) : null}
        {showNonDefaultPolicy ? (
          <Status
            status={node.failurePolicy === 'continue' ? 'warning' : 'error'}
            label={t(`business.deploy.template.failurePolicy.${node.failurePolicy}`, {
              defaultValue: node.failurePolicy,
            })}
            variant="tag"
            size="small"
            showDot={false}
          />
        ) : null}
      </Space>
      <DagNodeDependencies
        nodeIndex={node.index}
        dependencies={node.dependencies}
        canRemoveDep={canRemoveDep}
        onRemoveDependency={onRemoveDependency}
      />
      {formatIssue
        ? node.issues.map((issue, issueIndex) => (
            <Typography.Text
              key={`dag-node-issue-${node.index}-${issue.kind}-${issueIndex}`}
              type="error"
              className="deploy-dag__node-error"
            >
              {formatIssue(issue)}
            </Typography.Text>
          ))
        : null}
    </>
  );
}

function DagNodeDependencies({
  nodeIndex,
  dependencies,
  canRemoveDep,
  onRemoveDependency,
}: Readonly<{
  nodeIndex: number;
  dependencies: string[];
  canRemoveDep: boolean;
  onRemoveDependency?: (stepIndex: number, dependency: string) => void;
}>) {
  const { t } = useTranslation();
  return (
    <Space wrap size={4} className="deploy-dag__node-deps">
      {dependencies.length > 0 ? (
        dependencies.map((dependency) => (
          <span key={`dag-dep-${nodeIndex}-${dependency}`} className="deploy-dag__dep-chip">
            {dependency}
            {canRemoveDep && onRemoveDependency ? (
              <Button
                size="mini"
                type="text"
                className="deploy-dag__node-action"
                aria-label={t('business.deploy.template.dag.removeDependency', { dependency })}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveDependency(nodeIndex, dependency);
                }}
              >
                <IconClose />
              </Button>
            ) : null}
          </span>
        ))
      ) : (
        <Typography.Text type="secondary" className="ops-text-caption">
          {t('business.deploy.template.dag.noDependencies')}
        </Typography.Text>
      )}
    </Space>
  );
}

function DagNodeCard({
  node,
  activeStepIndex,
  readOnly,
  runtime,
  formatIssue,
  onFocusStep,
  onSelectStepCode,
  onRemoveDependency,
  registerNodeRef,
}: Readonly<{
  node: TemplateDagNode;
  activeStepIndex: number | null;
  readOnly: boolean;
  runtime?: DagStepRuntimeInfo;
  formatIssue?: (issue: TemplateDagIssue) => string;
  onFocusStep?: (index: number) => void;
  onSelectStepCode?: (stepCode: string) => void;
  onRemoveDependency?: (stepIndex: number, dependency: string) => void;
  registerNodeRef: (index: number, element: HTMLElement | null) => void;
}>) {
  const canLocate = Boolean(!readOnly && onFocusStep);
  const canRemoveDep = Boolean(!readOnly && onRemoveDependency && node.dependencies.length > 0);
  const hasInnerButtons = canLocate || canRemoveDep;
  const isInteractive = Boolean(canLocate || (onSelectStepCode && node.code));
  const nodeClasses = buildDagNodeClassName(
    node.issues.length > 0,
    activeStepIndex === node.index,
    runtime?.status,
  );

  const activateNode = () => {
    if (!readOnly && onFocusStep) onFocusStep(node.index);
    if (onSelectStepCode && node.code) onSelectStepCode(node.code);
  };

  if (isInteractive && !hasInnerButtons) {
    return (
      <button
        type="button"
        ref={(el) => registerNodeRef(node.index, el)}
        data-dag-node-index={node.index}
        className={nodeClasses}
        onClick={activateNode}
      >
        <DagNodeBody
          node={node}
          runtime={runtime}
          canLocate={false}
          canRemoveDep={false}
          useStretchedTrigger={false}
          formatIssue={formatIssue}
          onActivate={activateNode}
        />
      </button>
    );
  }

  return (
    <div
      ref={(el) => registerNodeRef(node.index, el)}
      data-dag-node-index={node.index}
      className={nodeClasses}
    >
      <DagNodeBody
        node={node}
        runtime={runtime}
        canLocate={canLocate}
        canRemoveDep={canRemoveDep}
        useStretchedTrigger={isInteractive}
        formatIssue={formatIssue}
        onActivate={activateNode}
        onFocusStep={onFocusStep}
        onRemoveDependency={onRemoveDependency}
      />
    </div>
  );
}

export default function TemplateDagCanvas({
  dagCheck,
  activeStepIndex = null,
  readOnly = false,
  stepRuntimeByCode,
  formatIssue,
  onFocusStep,
  onSelectStepCode,
  onRemoveDependency,
  actions,
}: TemplateDagCanvasProps) {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const nodeRefs = useRef<Map<number, HTMLElement | null>>(new Map());
  const [curves, setCurves] = useState<EdgeCurve[]>([]);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const registerNodeRef = useCallback((index: number, element: HTMLElement | null) => {
    nodeRefs.current.set(index, element);
  }, []);

  const recomputeEdges = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const width = Math.max(container.scrollWidth, Math.round(containerRect.width));
    const height = Math.max(container.scrollHeight, Math.round(containerRect.height));
    setCanvasSize({ width, height });

    const nextCurves: EdgeCurve[] = [];
    for (const edge of dagCheck.edges) {
      const fromEl = nodeRefs.current.get(edge.fromIndex);
      const toEl = nodeRefs.current.get(edge.toIndex);
      if (!fromEl || !toEl) continue;
      const fromRect = fromEl.getBoundingClientRect();
      const toRect = toEl.getBoundingClientRect();
      const x1 = fromRect.right - containerRect.left + container.scrollLeft;
      const y1 = fromRect.top + fromRect.height / 2 - containerRect.top + container.scrollTop;
      const x2 = toRect.left - containerRect.left + container.scrollLeft;
      const y2 = toRect.top + toRect.height / 2 - containerRect.top + container.scrollTop;
      const dx = Math.max(28, Math.abs(x2 - x1) * 0.45);
      const path = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
      const isActive =
        activeStepIndex !== null &&
        (edge.fromIndex === activeStepIndex || edge.toIndex === activeStepIndex);
      nextCurves.push({
        key: `${edge.fromIndex}->${edge.toIndex}`,
        path,
        isCycle: edge.isCycle,
        isActive,
      });
    }
    setCurves(nextCurves);
  }, [activeStepIndex, dagCheck.edges]);

  useLayoutEffect(() => {
    recomputeEdges();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => recomputeEdges());
    ro.observe(container);
    return () => ro.disconnect();
  }, [dagCheck.layers, recomputeEdges]);

  return (
    <div className="deploy-dag__panel">
      <div className="deploy-dag__header">
        <Typography.Text className="ops-text-strong">
          {t('business.deploy.template.dag.title')}
        </Typography.Text>
        <Space size={8} wrap>
          <DagValidationTags
            issueCount={dagCheck.issues.length}
            nodeCount={dagCheck.nodes.length}
            isolatedCount={dagCheck.isolatedNodeIndexes.length}
          />
          {actions}
        </Space>
      </div>

      {!readOnly ? (
        <Typography.Text type="secondary" className="deploy-dag__hint">
          {t('business.deploy.template.dag.hint')}
        </Typography.Text>
      ) : null}

      {dagCheck.issues.length > 0 && formatIssue ? (
        <div className="deploy-dag__issues">
          {dagCheck.issues.map((issue, issueIndex) => (
            <Space key={`${issue.kind}-${issue.index}-${issueIndex}`} size={4}>
              <Typography.Text type="error" className="ops-text-caption">
                {formatIssue(issue)}
              </Typography.Text>
              {!readOnly && onFocusStep ? (
                <Button size="mini" type="text" onClick={() => onFocusStep(issue.index)}>
                  {t('business.deploy.template.dag.locate')}
                </Button>
              ) : null}
            </Space>
          ))}
        </div>
      ) : null}

      {dagCheck.nodes.length > 0 ? (
        <div ref={containerRef} className="deploy-dag__canvas">
          <DagEdgeSvg curves={curves} canvasSize={canvasSize} />

          <div className="deploy-dag__layers">
            {dagCheck.layers.map((layer, depth) =>
              layer.length === 0 ? null : (
                <div key={`dag-layer-${buildDagLayerKey(layer)}`} className="deploy-dag__layer">
                  <Typography.Text type="secondary" className="ops-text-caption">
                    {t('business.deploy.template.dag.layer', { depth: depth + 1 })}
                  </Typography.Text>
                  {layer.map((node) => (
                    <DagNodeCard
                      key={`dag-node-${node.index}`}
                      node={node}
                      activeStepIndex={activeStepIndex}
                      readOnly={readOnly}
                      runtime={node.code ? stepRuntimeByCode?.[node.code] : undefined}
                      formatIssue={formatIssue}
                      onFocusStep={onFocusStep}
                      onSelectStepCode={onSelectStepCode}
                      onRemoveDependency={onRemoveDependency}
                      registerNodeRef={registerNodeRef}
                    />
                  ))}
                </div>
              ),
            )}
          </div>
        </div>
      ) : null}

      {dagCheck.order.length > 1 ? (
        <Typography.Text type="secondary" className="deploy-dag__order">
          {t('business.deploy.template.dag.order', { order: dagCheck.order.join(' → ') })}
        </Typography.Text>
      ) : null}
    </div>
  );
}
