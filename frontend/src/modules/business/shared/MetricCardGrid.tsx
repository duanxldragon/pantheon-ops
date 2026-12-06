import React from 'react';
import './ops-shared.css';

export interface MetricCardItem {
  readonly key: string;
  readonly label: React.ReactNode;
  readonly value: React.ReactNode;
  readonly hint?: React.ReactNode;
}

export interface MetricCardGridProps {
  readonly items: readonly MetricCardItem[];
  readonly columns?: 2 | 3 | 4;
  readonly className?: string;
}

const MetricCardGrid: React.FC<MetricCardGridProps> = ({
  items,
  columns = 4,
  className,
}) => {
  const columnClass = columns === 4 ? '' : `ops-kpi-grid--${columns}`;
  const gridClass = ['ops-kpi-grid', columnClass, className].filter(Boolean).join(' ');

  return (
    <div className={gridClass}>
      {items.map((item) => (
        <div key={item.key} className="ops-kpi-card">
          <span className="ops-kpi-card__label">{item.label}</span>
          <span className="ops-kpi-card__value">{item.value}</span>
          {item.hint ? <span className="ops-kpi-card__hint">{item.hint}</span> : null}
        </div>
      ))}
    </div>
  );
};

export default MetricCardGrid;
