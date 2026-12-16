import React, { type ReactNode } from 'react';
import Status, { type StatusVariant } from '../data-display/Status';

export type AsyncTaskState = 'accepted' | 'running' | 'success' | 'failed';

export interface AsyncTaskFeedbackLabels {
  /** Localized wording for "accepted/queued" — never reuse success wording. */
  accepted: ReactNode;
  running: ReactNode;
  success: ReactNode;
  failed: ReactNode;
}

export interface AsyncTaskFeedbackProps {
  state: AsyncTaskState;
  labels: AsyncTaskFeedbackLabels;
  variant?: StatusVariant;
  className?: string;
}

const STATE_TONE = {
  accepted: 'pending',
  running: 'running',
  success: 'success',
  failed: 'error',
} as const;

/**
 * P3-07 async task feedback: enforces distinct feedback for accepted/queued,
 * running, success and failed states instead of rendering acceptance as success.
 */
const AsyncTaskFeedback: React.FC<AsyncTaskFeedbackProps> = ({
  state,
  labels,
  variant = 'badge',
  className,
}) => (
  <span className="app-async-feedback" data-task-state={state}>
    <Status
      status={STATE_TONE[state]}
      label={labels[state]}
      variant={variant}
      className={className}
    />
  </span>
);

export default AsyncTaskFeedback;
