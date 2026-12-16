import type { StatusTone } from '../../../components';

export function deployTaskStatusTone(status?: string): StatusTone {
  switch ((status || '').trim().toLowerCase()) {
    case 'success':
    case 'succeeded':
    case 'completed':
      return 'success';
    case 'running':
    case 'executing':
      return 'running';
    case 'pending':
    case 'queued':
    case 'draft':
      return 'pending';
    case 'failed':
    case 'error':
    case 'canceled':
    case 'cancelled':
      return 'error';
    case 'paused':
    case 'warning':
    case 'partial':
      return 'warning';
    default:
      return 'neutral';
  }
}
