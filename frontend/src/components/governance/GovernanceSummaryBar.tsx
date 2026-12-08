import React from 'react';

export interface GovernanceSummaryMetric {
  key: string;
  label: React.ReactNode;
  value: React.ReactNode;
  description?: React.ReactNode;
  className?: string;
  role?: React.AriaRole;
  tabIndex?: number;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>;
}

export interface GovernanceSummaryBarProps {
  icon?: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  metrics: GovernanceSummaryMetric[];
  action?: React.ReactNode;
  className?: string;
}

const GovernanceSummaryBar: React.FC<GovernanceSummaryBarProps> = ({
  icon,
  title,
  description,
  metrics,
  action,
  className,
}) => {
  // Compact single-line workspace header: left renders semantic <h1> page title
  // (breadcrumbs already own domain trail, so eyebrow chrome is omitted); right
  // renders inline tabular-nums summary metrics + optional secondary drawer trigger.
  const mainTitle = title || description;

  return (
    <section
      className={[
        'governance-summary-bar',
        metrics.length === 0 && !action ? 'governance-summary-bar--title-only' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="governance-summary-bar__copy">
        {mainTitle ? (
          <div className="governance-summary-bar__title-row">
            {icon ? <span className="governance-summary-bar__icon">{icon}</span> : null}
            <h1 className="governance-summary-bar__title">{mainTitle}</h1>
          </div>
        ) : null}
      </div>
      {metrics.length > 0 ? (
        <div className="governance-summary-bar__metrics">
          {metrics.map((item) => (
            <div
              key={item.key}
              className={['governance-summary-bar__metric', item.className]
                .filter(Boolean)
                .join(' ')}
              role={item.role}
              tabIndex={item.tabIndex}
              title={typeof item.description === 'string' ? item.description : undefined}
              onClick={item.onClick}
              onKeyDown={item.onKeyDown}
            >
              <span className="governance-summary-bar__metric-label">{item.label}</span>
              <strong className="governance-summary-bar__metric-value">{item.value}</strong>
            </div>
          ))}
        </div>
      ) : (
        <div className="governance-summary-bar__spacer" />
      )}
      {action ? <div className="governance-summary-bar__action">{action}</div> : null}
    </section>
  );
};

export default GovernanceSummaryBar;
