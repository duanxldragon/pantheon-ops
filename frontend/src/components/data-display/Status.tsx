import React, { type ReactNode } from 'react';
import './Status.css';

export type StatusTone =
  'success' | 'warning' | 'error' | 'info' | 'neutral' | 'pending' | 'running';
export type StatusVariant = 'badge' | 'tag' | 'dot' | 'inline';
export type StatusSize = 'small' | 'default';

export interface StatusProps {
  status: StatusTone;
  /** Text label is required so status is never conveyed by color alone. */
  label: ReactNode;
  variant?: StatusVariant;
  size?: StatusSize;
  showDot?: boolean;
  className?: string;
}

/**
 * Unified status primitive (P3-05): Success/Warning/Error/Info/Neutral/
 * Pending/Running across Badge/Tag/Dot/Inline variants. It always renders the
 * label next to the colored dot/badge so color is never the only signal.
 */
const Status: React.FC<StatusProps> = ({
  status,
  label,
  variant = 'badge',
  size = 'default',
  showDot,
  className,
}) => {
  const dotVisible = showDot ?? variant !== 'inline';
  return (
    <span
      className={[
        'app-status',
        `app-status--${status}`,
        `app-status--${variant}`,
        `app-status--${size}`,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      data-status={status}
    >
      {dotVisible ? <span className="app-status__dot" aria-hidden="true" /> : null}
      <span className="app-status__label">{label}</span>
    </span>
  );
};

export default Status;
