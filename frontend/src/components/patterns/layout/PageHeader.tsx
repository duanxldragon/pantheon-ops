import React, { createElement, type ReactNode } from 'react';
import './layout.css';

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  /** Primary/secondary actions aligned to the header end. */
  actions?: ReactNode;
  /** Important resource status shown beside the title (P2-04). */
  status?: ReactNode;
  /** Optional back navigation element shown above the title. */
  back?: ReactNode;
  /** Additional meta content rendered under the title/description. */
  meta?: ReactNode;
  headingLevel?: 'h1' | 'h2';
  className?: string;
}

/**
 * Unified page identity header (P2-03/P2-04). Always shows the resource state
 * next to the title instead of burying it inside page cards.
 */
const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  description,
  eyebrow,
  actions,
  status,
  back,
  meta,
  headingLevel = 'h1',
  className,
}) => (
  <header className={['page-header', 'ds-page-header', className].filter(Boolean).join(' ')}>
    <div className="page-header__meta ds-page-header__meta">
      {back ? <div className="ds-page-header__back">{back}</div> : null}
      {eyebrow ? <span className="ds-page-header__eyebrow ds-text-caption">{eyebrow}</span> : null}
      <div className="ds-page-header__title-row">
        {createElement(headingLevel, { className: 'ds-page-header__title' }, title)}
        {status ? <div className="ds-page-header__status">{status}</div> : null}
      </div>
      {description ? <div className="ds-page-header__description">{description}</div> : null}
      {meta ? <div className="ds-page-header__meta-extra">{meta}</div> : null}
    </div>
    {actions ? <div className="page-header__extra ds-page-header__actions">{actions}</div> : null}
  </header>
);

export default PageHeader;
