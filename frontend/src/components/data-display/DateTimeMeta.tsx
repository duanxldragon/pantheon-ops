import React from 'react';
import { Space, Typography } from '@arco-design/web-react';
import {
  formatDateTime,
  formatRelativeTime,
  isValidDateValue,
  type DateValue,
} from '../../core/format/dateTime';

interface DateTimeMetaProps {
  value?: Exclude<DateValue, undefined>;
  fallback?: React.ReactNode;
  showRelative?: boolean;
  showTimeZone?: boolean;
  withSeconds?: boolean;
  direction?: 'vertical' | 'horizontal';
  className?: string;
}

const DateTimeMeta: React.FC<DateTimeMetaProps> = ({
  value,
  fallback = '-',
  showRelative = true,
  showTimeZone = false,
  withSeconds = false,
  direction = 'vertical',
  className,
}) => {
  if (!isValidDateValue(value)) {
    const text =
      value === null || value === undefined || value === '' ? fallback : formatDateTime(value);
    return <>{text}</>;
  }

  const formatted = formatDateTime(value, { withSeconds, showTimeZone });
  const classes = className ? `ds-tabular-nums ${className}` : 'ds-tabular-nums';

  if (!showRelative) {
    return <Typography.Text className={classes}>{formatted}</Typography.Text>;
  }

  return (
    <Space direction={direction} size={direction === 'vertical' ? 2 : 6} className={classes}>
      <Typography.Text>{formatted}</Typography.Text>
      <Typography.Text type="secondary">{formatRelativeTime(value)}</Typography.Text>
    </Space>
  );
};

export default DateTimeMeta;
