import type { StatusTone } from '../../../../components';
import type { HostReliabilityTone } from './reliability';

export { deployTaskStatusTone } from '../../shared/taskStatusTone';

export function hostStatusTone(status?: string): StatusTone {
  switch ((status || '').trim().toLowerCase()) {
    case 'online':
      return 'success';
    case 'assigned':
      return 'info';
    case 'maintenance':
      return 'warning';
    case 'offline':
      return 'error';
    case 'retired':
      return 'neutral';
    case 'pending':
      return 'pending';
    default:
      return 'neutral';
  }
}

export function reliabilityStatusTone(tone: HostReliabilityTone): StatusTone {
  switch (tone) {
    case 'success':
      return 'success';
    case 'warning':
      return 'warning';
    case 'danger':
      return 'error';
    default:
      return 'neutral';
  }
}

export function hostKeyStatusTone(pinned: boolean): StatusTone {
  return pinned ? 'success' : 'info';
}
