// Unified task-status vocabulary for Deploy, FileDist and K8s Release.
//
// Every backend domain names the same lifecycle differently (`success` vs
// `succeeded` vs `completed`, `canceled` vs `cancelled`). The UI keeps its own
// labels but derives tone, grouping and counters from this single mapping so
// "partial", "retryable" and "remote unknown" mean the same thing everywhere.

export type TaskStatusDomain = 'deploy' | 'filedist' | 'release';

export type TaskStatusKind =
  | 'pending'
  | 'running'
  | 'succeeded'
  | 'partial'
  | 'failed'
  | 'canceled'
  | 'unknown';

const STATUS_KIND: Record<TaskStatusDomain, Record<string, TaskStatusKind>> = {
  deploy: {
    draft: 'pending',
    pending: 'pending',
    paused: 'pending',
    running: 'running',
    pause_requested: 'running',
    cancel_requested: 'running',
    success: 'succeeded',
    partial: 'partial',
    failed: 'failed',
    skipped: 'canceled',
    canceled: 'canceled',
    cancelled: 'canceled',
    unknown: 'unknown',
  },
  filedist: {
    pending: 'pending',
    running: 'running',
    transferring: 'running',
    retrying: 'running',
    completed: 'succeeded',
    partial: 'partial',
    failed: 'failed',
    canceled: 'canceled',
    cancelled: 'canceled',
    unknown: 'unknown',
  },
  release: {
    pending: 'pending',
    applying: 'running',
    succeeded: 'succeeded',
    partial: 'partial',
    failed: 'failed',
    canceled: 'canceled',
    // A rollout that timed out is not a confirmed failure: the remote state is
    // unknown and needs a manual check before retrying or rolling back.
    timed_out: 'unknown',
    unknown: 'unknown',
  },
};

const KIND_TONE: Record<TaskStatusKind, string> = {
  pending: 'gray',
  running: 'arcoblue',
  succeeded: 'green',
  partial: 'orange',
  failed: 'red',
  canceled: 'gray',
  unknown: 'gold',
};

export function resolveTaskStatusKind(domain: TaskStatusDomain, status: string | undefined): TaskStatusKind {
  if (!status) return 'unknown';
  return STATUS_KIND[domain][status] ?? 'unknown';
}

export function taskStatusTone(kind: TaskStatusKind): string {
  return KIND_TONE[kind];
}

// taskStatusLabelKey resolves the shared wording for statuses that must read
// identically across domains.
export function taskStatusLabelKey(kind: TaskStatusKind | 'retryable'): string {
  return `business.shared.taskStatus.${kind}`;
}

export interface TaskStatusSummary {
  total: number;
  pending: number;
  running: number;
  succeeded: number;
  partial: number;
  failed: number;
  canceled: number;
  unknown: number;
  // retryable counts targets whose retry entry is meaningful (failed/partial).
  retryable: number;
}

export function summarizeTaskStatuses(domain: TaskStatusDomain, statuses: (string | undefined)[]): TaskStatusSummary {
  const summary: TaskStatusSummary = {
    total: statuses.length,
    pending: 0,
    running: 0,
    succeeded: 0,
    partial: 0,
    failed: 0,
    canceled: 0,
    unknown: 0,
    retryable: 0,
  };
  for (const status of statuses) {
    const kind = resolveTaskStatusKind(domain, status);
    summary[kind] += 1;
    if (kind === 'failed' || kind === 'partial') summary.retryable += 1;
  }
  return summary;
}

// hasRemoteUnknown tells the page to require a manual confirmation instead of
// showing success or offering a blind retry.
export function hasRemoteUnknown(domain: TaskStatusDomain, statuses: (string | undefined)[]): boolean {
  return statuses.some((status) => resolveTaskStatusKind(domain, status) === 'unknown');
}

// canRetryFromStatus keeps retries away from unknown remote states.
export function canRetryFromStatus(domain: TaskStatusDomain, status: string | undefined): boolean {
  const kind = resolveTaskStatusKind(domain, status);
  return kind === 'failed' || kind === 'partial';
}
