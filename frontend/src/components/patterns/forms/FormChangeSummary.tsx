import React, { createElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import './form-grid.css';

export interface FormChangeSummaryItem {
  key: string;
  label: ReactNode;
  before?: ReactNode;
  after?: ReactNode;
}

export interface FormChangeSummaryProps {
  title?: ReactNode;
  items: FormChangeSummaryItem[];
  emptyText?: ReactNode;
  /** Localized labels announced before/after values for screen readers. */
  beforeLabel: ReactNode;
  afterLabel: ReactNode;
  headingLevel?: 'h2' | 'h3' | 'h4';
  className?: string;
  /** Accessible label when title is omitted; defaults to translated "detail". */
  ariaLabel?: string;
}

/**
 * P4-06 change summary shown before submit/review. Uses semantic tokens and
 * lists label + before/after pairs with explicit screen-reader labels.
 */
const FormChangeSummary: React.FC<FormChangeSummaryProps> = ({
  title,
  items,
  emptyText,
  beforeLabel,
  afterLabel,
  headingLevel = 'h3',
  className,
  ariaLabel,
}) => {
  const { t } = useTranslation();
  const heading =
    title && createElement(headingLevel, { className: 'ds-change-summary__title' }, title);
  return (
    <section
      className={['ds-change-summary', className].filter(Boolean).join(' ')}
      aria-label={ariaLabel ?? (typeof title === 'string' ? title : t('common.detail'))}
    >
      {heading}
      {items.length === 0 ? (
        <output className="ds-change-summary__empty">{emptyText ?? t('common.noData')}</output>
      ) : (
        <ul className="ds-change-summary__list">
          {items.map((item) => (
            <li key={item.key} className="ds-change-summary__item">
              <span className="ds-change-summary__label">{item.label}</span>
              <span className="ds-change-summary__values">
                {item.before !== undefined ? (
                  <span className="ds-change-summary__before">
                    <span className="sr-only">{beforeLabel}</span>
                    {item.before}
                  </span>
                ) : null}
                {item.after !== undefined ? (
                  <span className="ds-change-summary__after">
                    <span className="sr-only">{afterLabel}</span>
                    {item.after}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default FormChangeSummary;
