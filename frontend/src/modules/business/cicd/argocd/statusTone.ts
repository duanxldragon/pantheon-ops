import type { StatusTone } from '../../../../components';

export function argoStatusTone(status?: string): StatusTone {
  const lower = (status ?? '').trim().toLowerCase();
  if (lower === 'synced' || lower === 'healthy' || lower === 'succeeded') return 'success';
  if (lower === 'outofsync' || lower === 'degraded' || lower === 'suspended') return 'warning';
  if (lower === 'error' || lower === 'failed' || lower === 'missing') return 'error';
  if (lower === 'progressing' || lower === 'running' || lower === 'syncing') return 'running';
  return 'neutral';
}
