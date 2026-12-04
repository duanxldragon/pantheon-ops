import { describe, expect, it } from 'vitest';
import {
  canRetryFromStatus,
  hasRemoteUnknown,
  resolveTaskStatusKind,
  summarizeTaskStatuses,
  taskStatusLabelKey,
  taskStatusTone,
} from '../../../src/modules/business/shared/taskStatus';

describe('shared task status vocabulary', () => {
  it('maps the same lifecycle to one kind across domains', () => {
    expect(resolveTaskStatusKind('deploy', 'success')).toBe('succeeded');
    expect(resolveTaskStatusKind('filedist', 'completed')).toBe('succeeded');
    expect(resolveTaskStatusKind('release', 'succeeded')).toBe('succeeded');

    expect(resolveTaskStatusKind('deploy', 'skipped')).toBe('canceled');
    expect(resolveTaskStatusKind('filedist', 'cancelled')).toBe('canceled');

    expect(resolveTaskStatusKind('filedist', 'partial')).toBe('partial');
    expect(resolveTaskStatusKind('deploy', 'pause_requested')).toBe('running');
    expect(resolveTaskStatusKind('deploy', 'paused')).toBe('pending');
    expect(hasRemoteUnknown('deploy', ['paused'])).toBe(false);
  });

  it('treats a timed-out rollout as remote unknown', () => {
    expect(resolveTaskStatusKind('release', 'timed_out')).toBe('unknown');
    expect(taskStatusTone('unknown')).toBe('gold');
    expect(hasRemoteUnknown('release', ['succeeded', 'timed_out'])).toBe(true);
    expect(hasRemoteUnknown('release', ['succeeded', 'failed'])).toBe(false);
    // Unknown states must not offer a blind retry.
    expect(canRetryFromStatus('release', 'timed_out')).toBe(false);
    expect(canRetryFromStatus('release', 'failed')).toBe(true);
    expect(canRetryFromStatus('filedist', 'partial')).toBe(true);
  });

  it('counts totals, partial success, pending and retryable targets', () => {
    const summary = summarizeTaskStatuses('filedist', [
      'completed',
      'completed',
      'partial',
      'failed',
      'pending',
      'running',
      'unknown',
    ]);
    expect(summary).toEqual({
      total: 7,
      pending: 1,
      running: 1,
      succeeded: 2,
      partial: 1,
      failed: 1,
      canceled: 0,
      unknown: 1,
      retryable: 2,
    });
    expect(taskStatusLabelKey('retryable')).toBe('business.shared.taskStatus.retryable');
  });

  it('falls back to unknown for absent or unrecognized statuses', () => {
    expect(resolveTaskStatusKind('deploy', undefined)).toBe('unknown');
    expect(resolveTaskStatusKind('release', 'made_up')).toBe('unknown');
    expect(resolveTaskStatusKind('release', 'made_up')).toBe(resolveTaskStatusKind('filedist', 'made_up'));
  });
});
