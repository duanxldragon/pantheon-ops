import React, { useCallback, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import PageEmpty from '../../feedback/PageEmpty';
import PageError from '../../feedback/PageError';
import PageLoading from '../../feedback/PageLoading';
import './layout.css';

export type MasterDetailKey = string | number;

export interface MasterDetailRenderArgs {
  selectedKey: MasterDetailKey | null;
  select: (key: MasterDetailKey) => void;
}

export interface MasterDetailLayoutProps {
  /** Master navigation/tree. Use a render prop to wire selection into items. */
  master: ReactNode | ((args: MasterDetailRenderArgs) => ReactNode);
  detail: ReactNode;
  masterTitle?: ReactNode;
  detailTitle?: ReactNode;
  /** Controlled selection. Omit to use defaultSelectedKey/select(). */
  selectedKey?: MasterDetailKey | null;
  defaultSelectedKey?: MasterDetailKey | null;
  onSelectionChange?: (key: MasterDetailKey | null) => void;
  onBack?: () => void;
  /** Empty-selection placeholder on the detail side. */
  emptyDetail?: ReactNode;
  loadingDetail?: boolean;
  errorDetail?: ReactNode;
  onRetryDetail?: () => void;
  /** Independent master-side states (P2-05). */
  loadingMaster?: boolean;
  errorMaster?: ReactNode;
  onRetryMaster?: () => void;
  emptyMaster?: ReactNode;
  masterHasItems?: boolean;
  masterWidth?: number | string;
  backLabel?: ReactNode;
  className?: string;
  /** Accessible label for the master region. */
  masterAriaLabel?: string;
  /** Accessible label for the detail region. */
  detailAriaLabel?: string;
}

interface MasterBodyOptions {
  renderedMaster: ReactNode;
  loadingMaster: boolean;
  errorMaster?: ReactNode;
  onRetryMaster?: () => void;
  masterHasItems: boolean;
  emptyMaster?: ReactNode;
}

interface DetailBodyOptions {
  hasSelection: boolean;
  emptyDetail?: ReactNode;
  emptyFallback: ReactNode;
  loadingDetail: boolean;
  errorDetail?: ReactNode;
  onRetryDetail?: () => void;
  detail: ReactNode;
}

function resolveMasterWidthStyle(masterWidth?: number | string): React.CSSProperties | undefined {
  if (masterWidth === undefined) return undefined;
  const width = typeof masterWidth === 'number' ? `${masterWidth}px` : masterWidth;
  return { '--ds-master-detail-master-width': width } as React.CSSProperties;
}

function buildMasterDetailClassName(hasSelection: boolean, className?: string): string {
  const classes = ['ds-master-detail'];
  if (hasSelection) classes.push('ds-master-detail--has-selection');
  if (className) classes.push(className);
  return classes.join(' ');
}

function resolveMasterBody({
  renderedMaster,
  loadingMaster,
  errorMaster,
  onRetryMaster,
  masterHasItems,
  emptyMaster,
}: MasterBodyOptions): ReactNode {
  if (loadingMaster) return <PageLoading />;
  if (errorMaster) {
    const description = typeof errorMaster === 'boolean' ? undefined : errorMaster;
    return <PageError description={description} onRetry={onRetryMaster} />;
  }
  if (!masterHasItems && emptyMaster) return emptyMaster;
  return renderedMaster;
}

function resolveDetailBody({
  hasSelection,
  emptyDetail,
  emptyFallback,
  loadingDetail,
  errorDetail,
  onRetryDetail,
  detail,
}: DetailBodyOptions): ReactNode {
  if (!hasSelection) return emptyDetail ?? emptyFallback;
  if (loadingDetail) return <PageLoading />;
  if (errorDetail) {
    const description = typeof errorDetail === 'boolean' ? undefined : errorDetail;
    return <PageError description={description} onRetry={onRetryDetail} />;
  }
  return detail;
}

/**
 * MasterDetailLayout (P2-05): reusable left navigation/tree + right detail.
 * Keeps the current selection, exposes empty/loading/error states, and swaps
 * panes on narrow viewports (<=768px) with a back action returning to master.
 */
const MasterDetailLayout: React.FC<MasterDetailLayoutProps> = ({
  master,
  detail,
  masterTitle,
  detailTitle,
  selectedKey,
  defaultSelectedKey = null,
  onSelectionChange,
  onBack,
  emptyDetail,
  loadingDetail = false,
  errorDetail,
  onRetryDetail,
  loadingMaster = false,
  errorMaster,
  onRetryMaster,
  emptyMaster,
  masterHasItems = true,
  masterWidth,
  backLabel,
  className,
  masterAriaLabel,
  detailAriaLabel,
}) => {
  const { t } = useTranslation();
  const controlled = selectedKey !== undefined;
  const [internalKey, setInternalKey] = useState<MasterDetailKey | null>(defaultSelectedKey);
  const activeKey = controlled ? (selectedKey ?? null) : internalKey;
  const hasSelection = activeKey !== null;

  const select = useCallback(
    (key: MasterDetailKey) => {
      if (!controlled) setInternalKey(key);
      onSelectionChange?.(key);
    },
    [controlled, onSelectionChange],
  );

  const handleBack = useCallback(() => {
    onBack?.();
    if (!controlled) setInternalKey(null);
    onSelectionChange?.(null);
  }, [controlled, onBack, onSelectionChange]);

  const renderedMaster =
    typeof master === 'function' ? master({ selectedKey: activeKey, select }) : master;
  const masterBody = resolveMasterBody({
    renderedMaster,
    loadingMaster,
    errorMaster,
    onRetryMaster,
    masterHasItems,
    emptyMaster,
  });
  const detailStyle = resolveMasterWidthStyle(masterWidth);
  const detailBody = resolveDetailBody({
    hasSelection,
    emptyDetail,
    emptyFallback: <PageEmpty description={t('common.noData')} />,
    loadingDetail,
    errorDetail,
    onRetryDetail,
    detail,
  });

  return (
    <div className={buildMasterDetailClassName(hasSelection, className)} style={detailStyle}>
      <section className="ds-master-detail__master" aria-label={masterAriaLabel}>
        {masterTitle ? (
          <div className="ds-master-detail__master-head">
            <h2 className="ds-master-detail__master-title">{masterTitle}</h2>
          </div>
        ) : null}
        <div className="ds-master-detail__master-body">{masterBody}</div>
      </section>
      <section className="ds-master-detail__detail" aria-label={detailAriaLabel}>
        <div className="ds-master-detail__detail-head">
          <button type="button" className="ds-master-detail__back" onClick={handleBack}>
            {backLabel ?? t('common.back')}
          </button>
          {detailTitle ? <h2 className="ds-master-detail__detail-title">{detailTitle}</h2> : null}
        </div>
        <div className="ds-master-detail__detail-body">{detailBody}</div>
      </section>
    </div>
  );
};

export default MasterDetailLayout;
