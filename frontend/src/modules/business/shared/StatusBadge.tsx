import React from 'react';
import { Status, type StatusTone as BaseStatusTone } from '../../../components';
import './ops-shared.css';

export type StatusTone = 'success' | 'running' | 'warning' | 'danger' | 'neutral';

export interface StatusBadgeProps {
  readonly tone?: StatusTone;
  readonly status?: string;
  readonly label: React.ReactNode;
  readonly size?: 'small' | 'medium' | 'default' | 'large';
  readonly showDot?: boolean;
  readonly className?: string;
}

function resolveTone(tone?: StatusTone, status?: string): StatusTone {
  if (tone) return tone;
  const lower = (status || '').trim().toLowerCase();
  if (
    [
      'healthy',
      'ready',
      'completed',
      'active',
      'success',
      'succeeded',
      'synced',
      'online',
      'up',
      'approved',
      'bound',
    ].includes(lower)
  ) {
    return 'success';
  }
  if (
    ['running', 'progressing', 'updating', 'transferring', 'inprogress', 'syncing'].includes(lower)
  ) {
    return 'running';
  }
  if (
    [
      'degraded',
      'warning',
      'partial',
      'retrying',
      'pending',
      'outofsync',
      'drifted',
      'paused',
      'revoking',
    ].includes(lower)
  ) {
    return 'warning';
  }
  if (
    [
      'failed',
      'error',
      'unreachable',
      'revoked',
      'rejected',
      'critical',
      'firing',
      'offline',
    ].includes(lower)
  ) {
    return 'danger';
  }
  return 'neutral';
}

function mapToBaseTone(tone: StatusTone): BaseStatusTone {
  switch (tone) {
    case 'success':
      return 'success';
    case 'running':
      return 'running';
    case 'warning':
      return 'warning';
    case 'danger':
      return 'error';
    default:
      return 'neutral';
  }
}

const StatusBadge: React.FC<StatusBadgeProps> = ({
  tone,
  status,
  label,
  size = 'small',
  showDot = true,
  className,
}) => {
  const resolved = resolveTone(tone, status);
  return (
    <Status
      status={mapToBaseTone(resolved)}
      label={label}
      variant="badge"
      size={size === 'small' ? 'small' : 'default'}
      showDot={showDot}
      className={className ? `ops-status-badge ${className}` : 'ops-status-badge'}
    />
  );
};

export default StatusBadge;
