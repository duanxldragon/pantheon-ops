import React from 'react';
import { Typography } from '@arco-design/web-react';

export interface IdentifierTextProps {
  /** Resource id / UUID / version string to display. */
  value?: string | number | null;
  /** Max width before the text truncates with a tooltip. */
  maxWidth?: number | string;
  /** Show the built-in copy action (default true). */
  copyable?: boolean;
  className?: string;
}

/**
 * Unified mono/truncated/copyable renderer for UUIDs, resource ids, IPs and
 * version strings (P1-06). Long values truncate with a tooltip via Arco
 * Typography ellipsis and keep the copy affordance.
 */
const IdentifierText: React.FC<IdentifierTextProps> = ({
  value,
  maxWidth = 240,
  copyable = true,
  className,
}) => {
  const text = value === null || value === undefined || value === '' ? '-' : String(value);
  const classes = ['ds-id', 'identifier-text', className].filter(Boolean).join(' ');

  return (
    <Typography.Text
      className={classes}
      style={{ maxWidth }}
      ellipsis={{ showTooltip: true }}
      copyable={copyable && text !== '-'}
    >
      {text}
    </Typography.Text>
  );
};

export default IdentifierText;
