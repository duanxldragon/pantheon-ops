import React from 'react';
import { Tag } from '@arco-design/web-react';
import { formatExecutionDuration } from './codeHelpers';
import type { ExecutionStep, OperationalDataState } from './types';
import './operational.css';

export interface ExecutionStepRailProps {
  title: React.ReactNode;
  steps: ExecutionStep[];
  labels: { attempts: React.ReactNode; duration: React.ReactNode; jumpToStep: string } & Record<
    OperationalDataState,
    React.ReactNode
  >;
  statusLabels?: Partial<Record<ExecutionStep['status'], React.ReactNode>>;
  state?: OperationalDataState;
  maxVisibleSteps?: number;
  activeStepId?: string;
  onStepClick?: (step: ExecutionStep) => void;
}
export default function ExecutionStepRail({
  title,
  steps,
  labels,
  statusLabels,
  state = 'ready',
  maxVisibleSteps = 80,
  activeStepId,
  onStepClick,
}: Readonly<ExecutionStepRailProps>) {
  const titleId = React.useId();
  const visibleSteps = steps.slice(0, Math.max(1, maxVisibleSteps));
  return (
    <section className="operational-primitive execution-step-rail" aria-labelledby={titleId}>
      <div className="operational-primitive__header">
        <div className="operational-primitive__title" id={titleId}>
          {title}
        </div>
      </div>
      {state !== 'ready' ? (
        <div className="operational-primitive__state">{labels[state]}</div>
      ) : (
        <ol className="execution-step-rail__list">
          {visibleSteps.map((step, index) => (
            <li key={step.id}>
              <button
                type="button"
                className={`execution-step-rail__step execution-step-rail__step--${step.status}`}
                aria-current={activeStepId === step.id ? 'step' : undefined}
                aria-label={`${labels.jumpToStep} ${index + 1}`}
                onClick={() => onStepClick?.(step)}
              >
                <span className="execution-step-rail__marker" aria-hidden="true" />
                <span className="execution-step-rail__copy">
                  <span className="execution-step-rail__title">{step.title}</span>
                  {step.subtitle ? (
                    <span className="execution-step-rail__subtitle">{step.subtitle}</span>
                  ) : null}
                  {step.errorSummary ? (
                    <span className="execution-step-rail__error">{step.errorSummary}</span>
                  ) : null}
                </span>
                <span className="execution-step-rail__meta">
                  <Tag>{statusLabels?.[step.status] ?? step.status}</Tag>
                  {step.attempts ? (
                    <>
                      {' '}
                      {labels.attempts}: {step.attempts}
                    </>
                  ) : null}
                  {step.durationMs !== undefined ? (
                    <>
                      {' '}
                      {labels.duration}: {formatExecutionDuration(step.durationMs)}
                    </>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
