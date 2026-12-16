import React, { type ReactNode } from 'react';
import './form-grid.css';

export interface FormGridProps {
  /** Column count on desktop (default 2). Collapses to 1 column at <=768px. */
  columns?: 1 | 2 | 3;
  children?: ReactNode;
  className?: string;
}

/**
 * P4-06 responsive form grid. Keeps native composition; FormFields flow into
 * 1/2/3 columns on desktop and collapse to a single column on narrow screens.
 */
const FormGrid: React.FC<FormGridProps> = ({ columns = 2, children, className }) => (
  <div
    className={['ds-form-grid', `ds-form-grid--cols-${columns}`, className]
      .filter(Boolean)
      .join(' ')}
    data-form-columns={columns}
  >
    {children}
  </div>
);

export default FormGrid;
