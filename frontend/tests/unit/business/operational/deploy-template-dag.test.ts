import { describe, expect, it } from 'vitest';
import { analyzeTemplateDag } from '../../../../src/modules/business/deploy/template/dag';

const step = (stepCode: string, dependencies: string[] = []) => ({ stepCode, stepName: stepCode, dependencies });

describe('template DAG editor validation', () => {
  it('keeps a branched graph acyclic, layered and in dependency order', () => {
    const result = analyzeTemplateDag([
      step('prepare'),
      step('install', ['prepare', 'download']),
      step('download', ['prepare']),
    ]);
    expect(result.issues).toEqual([]);
    expect(result.layers.map((layer) => layer.map((node) => node.code))).toEqual([
      ['prepare'],
      ['download'],
      ['install'],
    ]);
    expect(result.order).toEqual(['prepare', 'download', 'install']);
  });

  it('keeps a legacy linear order when no dependency is declared', () => {
    const result = analyzeTemplateDag([step('first'), step('second'), step('third')]);
    expect(result.issues).toEqual([]);
    expect(result.order).toEqual(['first', 'second', 'third']);
    expect(result.layers[0].map((node) => node.code)).toEqual(['first', 'second', 'third']);
  });

  it('locates a cycle across all involved nodes', () => {
    const result = analyzeTemplateDag([step('a', ['b']), step('b', ['a'])]);
    expect(result.issues.map((issue) => issue.kind)).toEqual(['cycle', 'cycle']);
    expect(result.issues.map((issue) => issue.index).sort()).toEqual([0, 1]);
    expect(result.firstErrorIndex).toBe(0);
  });

  it('reports self, unknown, duplicate and empty step codes', () => {
    const result = analyzeTemplateDag([
      step('prepare', ['prepare', 'missing']),
      step('prepare'),
      step('', []),
    ]);
    expect(new Set(result.issues.map((issue) => issue.kind))).toEqual(new Set(['self', 'unknown', 'duplicate', 'empty']));
    expect(result.firstErrorIndex).toBe(0);
  });
});
