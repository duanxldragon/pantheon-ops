import React from 'react';
import { useTranslation } from 'react-i18next';
import './ops-shared.css';

export interface BusinessForbiddenNoticeProps {
  readonly description?: React.ReactNode;
}

/**
 * Semantic 403 forbidden state for business workspaces and drawers.
 * Preserves domain-specific permission copy without misusing `<PageEmpty>` ("No Data"),
 * and stays Router-independent for standalone workspace rendering and unit tests.
 */
export default function BusinessForbiddenNotice({
  description,
}: BusinessForbiddenNoticeProps) {
  const { t } = useTranslation();

  return (
    <div className="ops-forbidden-notice" role="status" aria-live="polite">
      <span className="ops-forbidden-notice__badge" aria-hidden="true">
        403
      </span>
      <p className="ops-forbidden-notice__text">{description ?? t('common.forbidden')}</p>
    </div>
  );
}
