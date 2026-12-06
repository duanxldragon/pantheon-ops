export type TemplateDagStep = {
  stepCode?: string;
  stepName?: string;
  stepType?: string;
  action?: string;
  failurePolicy?: string;
  conditionType?: string;
  dependencies?: string[];
};

export type TemplateDagIssue =
  | { kind: 'empty'; index: number }
  | { kind: 'duplicate'; index: number; code: string }
  | { kind: 'self'; index: number; code: string }
  | { kind: 'unknown'; index: number; code: string; dependency: string }
  | { kind: 'cycle'; index: number; code: string };

export type TemplateDagNode = {
  index: number;
  code: string;
  label: string;
  stepType?: string;
  action?: string;
  failurePolicy?: string;
  conditionType?: string;
  dependencies: string[];
  depth: number;
  issues: TemplateDagIssue[];
};

export type TemplateDagEdge = {
  from: string;
  to: string;
  fromIndex: number;
  toIndex: number;
  isCycle: boolean;
};

export type TemplateDagCheck = {
  nodes: TemplateDagNode[];
  layers: TemplateDagNode[][];
  edges: TemplateDagEdge[];
  issues: TemplateDagIssue[];
  isolatedNodeIndexes: number[];
  firstErrorIndex: number;
  order: string[];
};

// Mirrors the backend DAG contract: duplicate/empty keys, self references,
// dangling dependencies and cycles are all save blockers.
export function analyzeTemplateDag(steps: TemplateDagStep[] | undefined): TemplateDagCheck {
  const source = steps || [];
  const codes = source.map((step) => (step?.stepCode || '').trim());
  const codeOwner = new Map<string, number>();
  const duplicateIndexes = new Set<number>();
  codes.forEach((code, index) => {
    if (!code) return;
    if (codeOwner.has(code)) {
      duplicateIndexes.add(index);
      return;
    }
    codeOwner.set(code, index);
  });

  const nodes: TemplateDagNode[] = source.map((step, index) => {
    const code = codes[index];
    const dependencies = (step?.dependencies || []).map((dep) => String(dep).trim()).filter(Boolean);
    const issues: TemplateDagIssue[] = [];
    if (!code) issues.push({ kind: 'empty', index });
    if (duplicateIndexes.has(index)) issues.push({ kind: 'duplicate', index, code });
    if (code && !duplicateIndexes.has(index)) {
      dependencies.forEach((dependency) => {
        if (dependency === code) issues.push({ kind: 'self', index, code });
        else if (!codeOwner.has(dependency)) issues.push({ kind: 'unknown', index, code, dependency });
      });
    }
    return {
      index,
      code,
      label: (step?.stepName || '').trim() || code || `#${index + 1}`,
      stepType: step?.stepType,
      action: step?.action,
      failurePolicy: step?.failurePolicy,
      conditionType: step?.conditionType,
      dependencies,
      depth: 0,
      issues,
    };
  });

  const byCode = new Map<string, TemplateDagNode>();
  nodes.forEach((node) => {
    if (node.code && !duplicateIndexes.has(node.index) && !byCode.has(node.code)) byCode.set(node.code, node);
  });

  // Detect ALL nodes belonging to ANY cycle via DFS active-stack inspection.
  const state = new Map<string, number>();
  const stack: string[] = [];
  const cycleCodes = new Set<string>();
  const dfsCycle = (code: string) => {
    state.set(code, 1);
    stack.push(code);
    const node = byCode.get(code);
    for (const dependency of node?.dependencies || []) {
      if (!byCode.has(dependency) || dependency === code) continue;
      const depState = state.get(dependency) || 0;
      if (depState === 1) {
        const startIdx = stack.indexOf(dependency);
        if (startIdx >= 0) {
          for (let i = startIdx; i < stack.length; i += 1) {
            cycleCodes.add(stack[i]);
          }
        }
      } else if (depState === 0) {
        dfsCycle(dependency);
      }
    }
    stack.pop();
    state.set(code, 2);
  };
  for (const code of byCode.keys()) {
    if ((state.get(code) || 0) === 0) {
      dfsCycle(code);
    }
  }
  for (const code of cycleCodes) {
    const node = byCode.get(code);
    if (node) node.issues.push({ kind: 'cycle', index: node.index, code });
  }

  const depthMemo = new Map<string, number>();
  const depthOf = (code: string, visiting: Set<string>): number => {
    const node = byCode.get(code);
    if (!node) return 0;
    if (depthMemo.has(code)) return depthMemo.get(code) || 0;
    if (visiting.has(code)) return 0;
    visiting.add(code);
    let depth = 0;
    for (const dependency of node.dependencies) {
      if (byCode.has(dependency)) depth = Math.max(depth, 1 + depthOf(dependency, visiting));
    }
    visiting.delete(code);
    depthMemo.set(code, depth);
    node.depth = depth;
    return depth;
  };
  nodes.forEach((node) => {
    if (node.code) depthOf(node.code, new Set<string>());
  });

  const maxDepth = nodes.reduce((max, node) => Math.max(max, node.depth), 0);
  const layers: TemplateDagNode[][] = Array.from({ length: maxDepth + 1 }, () => []);
  nodes.forEach((node) => layers[node.depth].push(node));

  const edges: TemplateDagEdge[] = [];
  const hasIncomingOrOutgoing = new Set<number>();
  nodes.forEach((node) => {
    if (!node.code || duplicateIndexes.has(node.index)) return;
    node.dependencies.forEach((dep) => {
      const upstream = byCode.get(dep);
      if (!upstream || dep === node.code) return;
      hasIncomingOrOutgoing.add(upstream.index);
      hasIncomingOrOutgoing.add(node.index);
      edges.push({
        from: upstream.code,
        to: node.code,
        fromIndex: upstream.index,
        toIndex: node.index,
        isCycle: cycleCodes.has(upstream.code) && cycleCodes.has(node.code),
      });
    });
  });

  const isolatedNodeIndexes =
    nodes.length > 1
      ? nodes.filter((node) => node.code && !hasIncomingOrOutgoing.has(node.index)).map((node) => node.index)
      : [];

  // Same dependency-first visit order as the orchestrator's topoOrder.
  const order: string[] = [];
  const visited = new Map<string, number>();
  const visit = (code: string) => {
    const node = byCode.get(code);
    if (!node || visited.get(code) === 2) return;
    if (visited.get(code) === 1) return;
    visited.set(code, 1);
    node.dependencies.forEach((dependency) => {
      if (byCode.has(dependency)) visit(dependency);
    });
    visited.set(code, 2);
    order.push(code);
  };
  nodes.forEach((node) => {
    if (node.code && codeOwner.get(node.code) === node.index) visit(node.code);
  });

  const issues = nodes.flatMap((node) => node.issues);
  const firstErrorIndex = issues.length ? issues.reduce((min, issue) => Math.min(min, issue.index), issues[0].index) : -1;
  return { nodes, layers, edges, issues, isolatedNodeIndexes, firstErrorIndex, order };
}
