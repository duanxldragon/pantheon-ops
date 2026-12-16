import React, { type ReactNode } from 'react';
import PageContainer, { type PageContainerWidth } from './PageContainer';
import PageHeader from './PageHeader';
import './layout.css';

export interface DetailSectionProps {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children?: ReactNode;
}

/**
 * Detail page section: heading + divider by default; avoid multi-layer Card
 * nesting unless a section has an independent interaction boundary (P2-04).
 */
export const DetailSection: React.FC<DetailSectionProps> = ({
  title,
  description,
  actions,
  className,
  children,
}) => (
  <section className={['ds-detail-page__section', className].filter(Boolean).join(' ')}>
    <div className="ds-detail-page__section-head">
      <div>
        <h2 className="ds-detail-page__section-title">{title}</h2>
        {description ? <p className="ds-detail-page__section-description">{description}</p> : null}
      </div>
      {actions ? <div className="ds-detail-page__section-actions">{actions}</div> : null}
    </div>
    <div className="ds-detail-page__section-body">{children}</div>
  </section>
);

export interface DetailPageProps {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  status?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
  meta?: ReactNode;
  /** Summary band below the identity header. */
  summary?: ReactNode;
  /** Detail sections (usually DetailSection). */
  children?: ReactNode;
  /** Activity / timeline area at the bottom. */
  activity?: ReactNode;
  width?: PageContainerWidth;
  className?: string;
  summaryAriaLabel?: string;
  activityAriaLabel?: string;
}

/**
 * DetailPage (P2-04): Identity Header -> Summary -> Sections -> Activity.
 * Important resource status lives in the header; actions match resource state.
 */
const DetailPage: React.FC<DetailPageProps> = ({
  title,
  description,
  eyebrow,
  status,
  actions,
  back,
  meta,
  summary,
  children,
  activity,
  width = 'standard',
  className,
  summaryAriaLabel,
  activityAriaLabel,
}) => (
  <PageContainer width={width} className={['ds-detail-page', className].filter(Boolean).join(' ')}>
    <PageHeader
      title={title}
      description={description}
      eyebrow={eyebrow}
      status={status}
      actions={actions}
      back={back}
      meta={meta}
    />
    {summary ? (
      <section className="ds-detail-page__summary" aria-label={summaryAriaLabel}>
        {summary}
      </section>
    ) : null}
    {children ? <div className="ds-detail-page__sections">{children}</div> : null}
    {activity ? (
      <section className="ds-detail-page__activity" aria-label={activityAriaLabel}>
        {activity}
      </section>
    ) : null}
  </PageContainer>
);

export default DetailPage;
