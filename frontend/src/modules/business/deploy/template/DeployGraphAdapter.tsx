import { Space, Tag } from '@arco-design/web-react';
import type { TFunction } from 'i18next';
import type { GraphStageEdge, GraphStageNode } from '../../../../components';
import type { TemplateDagCheck, TemplateDagIssue } from './dag';

export interface DeployGraphStep {
  stepCode?: string;
  stepName?: string;
  stepType?: string;
  action?: string;
  failurePolicy?: string;
  conditionType?: string;
  dependencies?: string[];
}

export function deployGraphNodeId(index: number): string {
  return `step-${index}`;
}

export function parseDeployGraphNodeIndex(nodeId: string | null | undefined): number | null {
  const match = /^step-(\d+)$/.exec(nodeId ?? '');
  return match ? Number(match[1]) : null;
}

export function deployGraphEdgeId(fromIndex: number, toIndex: number): string {
  return `edge-${fromIndex}-${toIndex}`;
}

export function parseDeployGraphEdgeIndexes(
  edgeId: string | null | undefined,
): { fromIndex: number; toIndex: number } | null {
  const match = /^edge-(\d+)-(\d+)$/.exec(edgeId ?? '');
  if (!match) return null;
  return { fromIndex: Number(match[1]), toIndex: Number(match[2]) };
}

export function formatDeployDagIssue(t: TFunction, issue: TemplateDagIssue): string {
  switch (issue.kind) {
    case 'empty':
      return t('business.deploy.template.dag.error.empty', { index: issue.index + 1 });
    case 'duplicate':
      return t('business.deploy.template.dag.error.duplicate', { step: issue.code });
    case 'self':
      return t('business.deploy.template.dag.error.self', { step: issue.code });
    case 'unknown':
      return t('business.deploy.template.dag.error.unknown', {
        step: issue.code,
        dependency: issue.dependency,
      });
    case 'cycle':
      return t('business.deploy.template.dag.error.cycle', { step: issue.code });
    default:
      return '';
  }
}

export function buildDeployGraphNodes(
  steps: DeployGraphStep[],
  dagCheck: TemplateDagCheck,
  t: TFunction,
): GraphStageNode[] {
  return dagCheck.nodes.map((node) => {
    const step = steps[node.index] ?? {};
    const code = node.code || `step_${node.index + 1}`;
    const stepType = step.stepType || 'package';
    const action = step.action || 'install';
    const failurePolicy = step.failurePolicy || 'fail_fast';
    const conditionType = step.conditionType || 'always';
    const issues = node.issues;
    const tags = (
      <Space size={4} wrap>
        <Tag size="small">{t(`business.deploy.template.stepType.${stepType}`, { defaultValue: stepType })}</Tag>
        <Tag size="small">{t(`business.deploy.task.action.${action}`, { defaultValue: action })}</Tag>
        {failurePolicy !== 'fail_fast' ? (
          <Tag size="small" color="orange">
            {t(`business.deploy.template.failurePolicy.${failurePolicy}`, { defaultValue: failurePolicy })}
          </Tag>
        ) : null}
        {conditionType !== 'always' ? (
          <Tag size="small" color="arcoblue">
            {t(`business.deploy.template.conditionType.${conditionType}`, { defaultValue: conditionType })}
          </Tag>
        ) : null}
      </Space>
    );

    return {
      id: deployGraphNodeId(node.index),
      data: {
        title: `${node.index + 1}. ${step.stepName || node.label || code}`,
        subtitle: t(`business.deploy.template.stepType.${stepType}`, { defaultValue: stepType }),
        code: node.code || undefined,
        tags,
        status: issues.length > 0 ? 'danger' : 'neutral',
        error: issues.length > 0 ? formatDeployDagIssue(t, issues[0]) : undefined,
      },
    };
  });
}

export function buildDeployGraphEdges(dagCheck: TemplateDagCheck): GraphStageEdge[] {
  return dagCheck.edges.map((edge) => ({
    id: deployGraphEdgeId(edge.fromIndex, edge.toIndex),
    source: deployGraphNodeId(edge.fromIndex),
    target: deployGraphNodeId(edge.toIndex),
    status: edge.isCycle ? 'cycle' : 'active',
  }));
}
