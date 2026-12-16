import React, { type ReactNode } from 'react';
import { Empty } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import './feedback.css';

export type PageEmptyReason = 'initial' | 'filtered' | 'permission';

export interface PageEmptyProps {
  description?: React.ReactNode;
  /** Distinguishes initial / filtered-empty / permission-invisible states (P3-07). */
  reason?: PageEmptyReason;
  /** Optional recovery action (clear filters, request access, create...). */
  action?: ReactNode;
}

const PageEmpty: React.FC<PageEmptyProps> = ({ description, reason, action }) => {
  const { t } = useTranslation();
  let defaultDescription = t('common.noDataDesc');
  if (reason === 'permission') {
    defaultDescription = t('common.forbidden');
  } else if (reason === 'initial') {
    defaultDescription = t('common.noData');
  }

  return (
    <div className="page-empty" data-empty-reason={reason ?? 'default'}>
      <Empty className="page-empty__inner" description={description || defaultDescription} />
      {action ? <div className="page-empty__action">{action}</div> : null}
    </div>
  );
};

export default PageEmpty;
