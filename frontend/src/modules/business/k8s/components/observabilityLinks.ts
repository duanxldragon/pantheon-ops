export interface K8sObservabilityLinkInput {
  readonly namespace?: string;
  readonly workload?: string;
  readonly pod?: string;
  readonly nowMs?: number;
}

export interface K8sObservabilityLinks {
  readonly metricsUrl: string;
  readonly logsUrl: string;
  readonly tracesUrl: string;
}

function escapeLogQL(value: string): string {
  return value.split('\\').join('\\\\').split('"').join('\\"');
}

function escapeLogQLRegex(value: string): string {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/g, (ch) => `\\${ch}`);
}

/**
 * Builds context-preserving deep links from K8s cluster/namespace/workload/pod
 * surfaces into the observability pages. Observability pages parse these
 * query parameters into concrete PromQL/LogQL/Tempo queries, so the target
 * page still enforces its own permissions and datasource scope.
 */
export function buildK8sObservabilityLinks(input: K8sObservabilityLinkInput): K8sObservabilityLinks {
  const now = input.nowMs ?? Date.now();
  const start = new Date(now - 15 * 60_000).toISOString();
  const end = new Date(now).toISOString();
  const namespace = (input.namespace ?? '').trim().slice(0, 128);
  const workload = (input.workload ?? '').trim().slice(0, 128);
  const pod = (input.pod ?? '').trim().slice(0, 128);

  const metricsParams = new URLSearchParams({ tab: 'queries', start, end });
  if (namespace) metricsParams.set('namespace', namespace);
  if (workload) metricsParams.set('workload', workload);

  const logsParams = new URLSearchParams({ start, end });
  const selectors: string[] = [];
  if (namespace) selectors.push(`namespace="${escapeLogQL(namespace)}"`);
  if (pod) {
    selectors.push(`pod="${escapeLogQL(pod)}"`);
  } else if (workload) {
    selectors.push(`pod=~"${escapeLogQLRegex(workload)}.*"`);
  }
  if (selectors.length > 0) {
    logsParams.set('query', `{${selectors.join(', ')}}`);
  } else if (workload) {
    logsParams.set('keyword', workload);
  }

  const tracesParams = new URLSearchParams({ start, end });
  if (workload) tracesParams.set('service', workload);

  return {
    metricsUrl: `/business/observability/monitoring?${metricsParams.toString()}`,
    logsUrl: `/business/observability/logs?${logsParams.toString()}`,
    tracesUrl: `/business/observability/traces?${tracesParams.toString()}`,
  };
}
