import { describe, expect, it, vi } from 'vitest';
import type { TFunction } from 'i18next';
import { analyzeTemplateDag } from '../../../../src/modules/business/deploy/template/dag';
import {
  buildDeployGraphEdges,
  buildDeployGraphNodes,
  formatDeployDagIssue,
  parseDeployGraphEdgeIndexes,
  parseDeployGraphNodeIndex,
} from '../../../../src/modules/business/deploy/template/DeployGraphAdapter';

const createT = () => vi.fn((key: string) => key) as unknown as TFunction & ReturnType<typeof vi.fn>;

describe('deploy GraphStage adapter', () => {
  it('maps a valid DAG to GraphStage nodes and active edges', () => {
    const t = createT();
    const dag = analyzeTemplateDag([
      { stepCode: 'prepare', stepName: 'Prepare', stepType: 'package', action: 'install' },
      { stepCode: 'deploy', stepName: 'Deploy', stepType: 'script', action: 'start', dependencies: ['prepare'] },
    ]);

    const nodes = buildDeployGraphNodes(
      [
        { stepCode: 'prepare', stepName: 'Prepare', stepType: 'package', action: 'install' },
        { stepCode: 'deploy', stepName: 'Deploy', stepType: 'script', action: 'start', dependencies: ['prepare'] },
      ],
      dag,
      t,
    );
    const edges = buildDeployGraphEdges(dag);

    expect(nodes.map((node) => node.id)).toEqual(['step-0', 'step-1']);
    expect(parseDeployGraphNodeIndex(nodes[0].id)).toBe(0);
    expect(parseDeployGraphNodeIndex(nodes[1].id)).toBe(1);
    expect(nodes[0].data.title).toBe('1. Prepare');
    expect(nodes[0].data.status).toBe('neutral');
    expect(nodes[1].data.error).toBeUndefined();
    expect(edges).toEqual([
      { id: 'edge-0-1', source: 'step-0', target: 'step-1', status: 'active' },
    ]);
    expect(parseDeployGraphEdgeIndexes(edges[0].id)).toEqual({ fromIndex: 0, toIndex: 1 });
  });

  it('marks cyclic nodes and edges as danger and maps every issue kind to a message', () => {
    const t = createT();
    const steps = [
      { stepCode: 'a', stepName: 'A', dependencies: ['b'] },
      { stepCode: 'b', stepName: 'B', dependencies: ['a'] },
    ];
    const dag = analyzeTemplateDag(steps);
    const nodes = buildDeployGraphNodes(steps, dag, t);
    const edges = buildDeployGraphEdges(dag);

    expect(nodes.every((node) => node.data.status === 'danger')).toBe(true);
    expect(nodes.every((node) => node.data.error === 'business.deploy.template.dag.error.cycle')).toBe(true);
    expect(edges.every((edge) => edge.status === 'cycle')).toBe(true);

    formatDeployDagIssue(t, { kind: 'empty', index: 0 });
    formatDeployDagIssue(t, { kind: 'duplicate', index: 1, code: 'a' });
    formatDeployDagIssue(t, { kind: 'self', index: 0, code: 'a' });
    formatDeployDagIssue(t, { kind: 'unknown', index: 0, code: 'a', dependency: 'missing' });
    formatDeployDagIssue(t, { kind: 'cycle', index: 0, code: 'a' });

    expect(t).toHaveBeenCalledWith('business.deploy.template.dag.error.empty', { index: 1 });
    expect(t).toHaveBeenCalledWith('business.deploy.template.dag.error.duplicate', { step: 'a' });
    expect(t).toHaveBeenCalledWith('business.deploy.template.dag.error.self', { step: 'a' });
    expect(t).toHaveBeenCalledWith('business.deploy.template.dag.error.unknown', {
      step: 'a',
      dependency: 'missing',
    });
    expect(t).toHaveBeenCalledWith('business.deploy.template.dag.error.cycle', { step: 'a' });
  });

  it('keeps unique node identities for duplicate, empty and whitespace-padded step codes', () => {
    const t = createT();
    const steps = [
      { stepCode: 'dup', stepName: 'One' },
      { stepCode: 'dup', stepName: 'Two' },
      { stepCode: '', stepName: 'Empty' },
      { stepCode: ' spaced ', stepName: 'Spaced' },
    ];
    const dag = analyzeTemplateDag(steps);
    const nodes = buildDeployGraphNodes(steps, dag, t);

    expect(nodes.map((node) => node.id)).toEqual(['step-0', 'step-1', 'step-2', 'step-3']);
    expect(new Set(nodes.map((node) => node.id)).size).toBe(steps.length);
    expect(nodes[1].data.error).toBe('business.deploy.template.dag.error.duplicate');
    expect(nodes[2].data.error).toBe('business.deploy.template.dag.error.empty');
    expect(nodes[1].data.status).toBe('danger');
    expect(nodes[2].data.status).toBe('danger');
    expect(nodes[0].data.status).toBe('neutral');
    expect(nodes[3].data.status).toBe('neutral');
    expect(parseDeployGraphNodeIndex(nodes[3].id)).toBe(3);
    expect(parseDeployGraphNodeIndex('unknown')).toBeNull();
    expect(parseDeployGraphEdgeIndexes('edge-bad')).toBeNull();
  });
});
