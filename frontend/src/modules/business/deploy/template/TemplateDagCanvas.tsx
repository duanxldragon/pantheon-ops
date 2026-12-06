import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Space, Tag, Typography } from '@arco-design/web-react';
import { IconClose } from '@arco-design/web-react/icon';
import type { TemplateDagCheck, TemplateDagIssue } from './dag';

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
}

const RUNTIME_STATUS_COLOR: Record<string, string> = {
  success: 'green',
  running: 'arcoblue',
  failed: 'red',
  pending: 'gray',
  skipped: 'orange',
  canceled: 'gray',
};

export default function TemplateDagCanvas({
  dagCheck,
  activeStepIndex = null,
  readOnly = false,
  stepRuntimeByCode,
  formatIssue,
  onFocusStep,
  onSelectStepCode,
  onRemoveDependency,
}: TemplateDagCanvasProps) {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const nodeRefs = useRef<Map<number, HTMLDivElement | null>>(new Map());
  const [curves, setCurves] = useState<EdgeCurve[]>([]);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });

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
        <Space size={6} wrap>
          {dagCheck.issues.length > 0 ? (
            <Tag color="red">
              {t('business.deploy.template.dag.issueCount', { count: dagCheck.issues.length })}
            </Tag>
          ) : dagCheck.nodes.length > 0 ? (
            <Tag color="green">{t('business.deploy.template.dag.valid')}</Tag>
          ) : null}
          {dagCheck.isolatedNodeIndexes.length > 0 ? (
            <Tag color="orange">
              {`${t('business.deploy.template.dag.noDependencies')}: ${dagCheck.isolatedNodeIndexes.length}`}
            </Tag>
          ) : null}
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
          {curves.length > 0 && canvasSize.width > 0 ? (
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
                  className={`deploy-dag__edge${curve.isCycle ? ' is-cycle' : curve.isActive ? ' is-active' : ''}`}
                  markerEnd={
                    curve.isCycle
                      ? 'url(#deploy-dag-arrow-cycle)'
                      : curve.isActive
                        ? 'url(#deploy-dag-arrow-active)'
                        : 'url(#deploy-dag-arrow)'
                  }
                />
              ))}
            </svg>
          ) : null}

          <div className="deploy-dag__layers">
            {dagCheck.layers.map((layer, depth) =>
              layer.length === 0 ? null : (
                <div key={`dag-layer-${depth}`} className="deploy-dag__layer">
                  <Typography.Text type="secondary" className="ops-text-caption">
                    {t('business.deploy.template.dag.layer', { depth: depth + 1 })}
                  </Typography.Text>
                  {layer.map((node) => {
                    const isError = node.issues.length > 0;
                    const isActive = activeStepIndex === node.index;
                    const runtime = node.code ? stepRuntimeByCode?.[node.code] : undefined;
                    const runtimeClass = runtime?.status ? `is-status-${runtime.status}` : '';
                    const isInteractive = Boolean((!readOnly && onFocusStep) || (onSelectStepCode && node.code));
                    const nodeClasses = [
                      'deploy-dag__node',
                      isError ? 'is-error' : '',
                      isActive ? 'is-active' : '',
                      runtimeClass,
                    ]
                      .filter(Boolean)
                      .join(' ');
                    const activateNode = () => {
                      if (!readOnly && onFocusStep) onFocusStep(node.index);
                      if (onSelectStepCode && node.code) onSelectStepCode(node.code);
                    };
                    return (
                      <div
                        key={`dag-node-${node.index}`}
                        ref={(el) => {
                          nodeRefs.current.set(node.index, el);
                        }}
                        data-dag-node-index={node.index}
                        className={nodeClasses}
                        role={isInteractive ? 'button' : undefined}
                        tabIndex={isInteractive ? 0 : undefined}
                        onClick={activateNode}
                        onKeyDown={(e) => {
                          if (isInteractive && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault();
                            activateNode();
                          }
                        }}
                      >
                        <div className="deploy-dag__node-head">
                          <Typography.Text className="deploy-dag__node-title">
                            {node.index + 1}. {node.label}
                          </Typography.Text>
                          {runtime ? (
                            <Tag size="small" color={RUNTIME_STATUS_COLOR[runtime.status] || 'gray'}>
                              {t(`business.deploy.task.status.${runtime.status}`, { defaultValue: runtime.status })}
                              {runtime.durationSec !== undefined ? ` · ${runtime.durationSec}s` : ''}
                            </Tag>
                          ) : null}
                          {!readOnly && onFocusStep ? (
                            <Button
                              size="mini"
                              type="text"
                              aria-label={t('business.deploy.template.dag.locateNode', {
                                index: node.index + 1,
                              })}
                              onClick={(e) => {
                                e.stopPropagation();
                                onFocusStep(node.index);
                              }}
                            >
                              {t('business.deploy.template.dag.locate')}
                            </Button>
                          ) : null}
                        </div>
                        <Typography.Text type="secondary" className="deploy-dag__node-code">
                          {node.code || '-'}
                        </Typography.Text>
                        <Space wrap size={4} className="deploy-dag__node-meta">
                          {node.stepType ? <Tag size="small" color="arcoblue">{node.stepType}</Tag> : null}
                          {node.action ? <Tag size="small">{node.action}</Tag> : null}
                          {node.failurePolicy && node.failurePolicy !== 'fail_fast' ? (
                            <Tag size="small" color="orange">{node.failurePolicy}</Tag>
                          ) : null}
                        </Space>
                        <Space wrap size={4} className="deploy-dag__node-deps">
                          {node.dependencies.length > 0 ? (
                            node.dependencies.map((dependency) => (
                              <span key={`dag-dep-${node.index}-${dependency}`} className="deploy-dag__dep-chip">
                                {dependency}
                                {!readOnly && onRemoveDependency ? (
                                  <Button
                                    size="mini"
                                    type="text"
                                    aria-label={t('business.deploy.template.dag.removeDependency', {
                                      dependency,
                                    })}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onRemoveDependency(node.index, dependency);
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
                      </div>
                    );
                  })}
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
