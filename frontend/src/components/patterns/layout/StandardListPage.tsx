import React, { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import PageContainer, { type PageContainerWidth } from './PageContainer';
import PageHeader from './PageHeader';
import PageEmpty from '../../feedback/PageEmpty';
import PageError from '../../feedback/PageError';
import PageForbidden from '../../feedback/PageForbidden';
import PageLoading from '../../feedback/PageLoading';
import './layout.css';

export interface StandardListPageProps {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  /** Important page/resource status rendered in the header. */
  status?: ReactNode;
  /** Primary actions (e.g. create) rendered after secondary actions. */
  primaryActions?: ReactNode;
  secondaryActions?: ReactNode;
  headerExtra?: ReactNode;
  /** Search / filter toolbar placed between header and action bar. */
  searchToolbar?: ReactNode;
  /** Expanded advanced filters. */
  filters?: ReactNode;
  /** List-level actions (export/refresh etc.). */
  actions?: ReactNode;
  /** Batch actions aligned in the unified action bar. */
  batchActions?: ReactNode;
  loading?: boolean;
  error?: boolean | ReactNode;
  onRetry?: () => void;
  empty?: boolean;
  emptyDescription?: ReactNode;
  forbidden?: boolean;
  width?: PageContainerWidth;
  className?: string;
  toolbarLabel?: string;
  children?: ReactNode;
}

/**
 * StandardListPage (P2-03): Page Header -> Search/Filter Toolbar -> Action Bar
 * -> Data Table, with unified loading/empty/error states. Pages keep their own
 * business columns and KPIs; this component only standardizes chrome.
 */
const StandardListPage: React.FC<StandardListPageProps> = ({
  title,
  description,
  eyebrow,
  status,
  primaryActions,
  secondaryActions,
  headerExtra,
  searchToolbar,
  filters,
  actions,
  batchActions,
  loading = false,
  error = false,
  onRetry,
  empty = false,
  emptyDescription,
  forbidden = false,
  width = 'wide',
  className,
  toolbarLabel,
  children,
}) => {
  const { t } = useTranslation();
  const resolvedToolbarLabel = toolbarLabel ?? t('common.search');
  const hasActionBar = Boolean(actions || batchActions);
  const headerActions =
    primaryActions || secondaryActions ? (
      <>
        {secondaryActions ? (
          <div className="ds-list-page__secondary-actions">{secondaryActions}</div>
        ) : null}
        {primaryActions ? (
          <div className="ds-list-page__primary-actions">{primaryActions}</div>
        ) : null}
      </>
    ) : null;

  let body: ReactNode = children;
  if (forbidden) {
    body = <PageForbidden />;
  } else if (loading) {
    body = <PageLoading />;
  } else if (error) {
    body = (
      <PageError description={typeof error === 'boolean' ? undefined : error} onRetry={onRetry} />
    );
  } else if (empty) {
    body = <PageEmpty description={emptyDescription} />;
  }

  return (
    <PageContainer width={width} className={['ds-list-page', className].filter(Boolean).join(' ')}>
      <PageHeader
        title={title}
        description={description}
        eyebrow={eyebrow}
        status={status}
        actions={headerActions}
        meta={headerExtra}
      />
      {searchToolbar ? (
        <div className="ds-list-page__toolbar" role="search" aria-label={resolvedToolbarLabel}>
          {searchToolbar}
        </div>
      ) : null}
      {filters ? <div className="ds-list-page__filters">{filters}</div> : null}
      {hasActionBar ? (
        <div className="ds-list-page__action-bar">
          <div className="ds-list-page__batch-actions">{batchActions}</div>
          <div className="ds-list-page__actions">{actions}</div>
        </div>
      ) : null}
      <div className="ds-list-page__content">{body}</div>
    </PageContainer>
  );
};

export default StandardListPage;
