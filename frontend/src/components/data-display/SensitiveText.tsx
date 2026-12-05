import React, { useState } from 'react';
import { IconEye, IconEyeInvisible } from '@arco-design/web-react/icon';
import { useTranslation } from 'react-i18next';
import { maskSensitiveValue, type SensitiveTextType } from './sensitiveTextHelpers';
import './SensitiveText.css';

export interface SensitiveTextProps {
  value?: string | null;
  type?: SensitiveTextType;
  fallback?: React.ReactNode;
  allowReveal?: boolean;
  defaultRevealed?: boolean;
  className?: string;
}

const SensitiveText: React.FC<SensitiveTextProps> = ({
  value,
  type,
  fallback = '-',
  allowReveal = true,
  defaultRevealed = false,
  className,
}) => {
  const { t } = useTranslation();
  const [revealed, setRevealed] = useState(defaultRevealed);

  const normalized = value?.trim() ?? '';
  if (!normalized) {
    return <>{fallback}</>;
  }

  const isVisible = allowReveal && revealed;
  const displayValue = isVisible ? normalized : maskSensitiveValue(normalized, type);
  const toggleLabel = isVisible ? t('common.sensitive.hide') : t('common.sensitive.show');

  return (
    <span className={['sensitive-text', className].filter(Boolean).join(' ')}>
      <span className="sensitive-text__value" title={isVisible ? normalized : undefined}>
        {displayValue}
      </span>
      {allowReveal ? (
        <button
          type="button"
          className="sensitive-text__toggle"
          aria-label={toggleLabel}
          aria-pressed={isVisible}
          title={toggleLabel}
          onClick={(event) => {
            event.stopPropagation();
            setRevealed((current) => !current);
          }}
        >
          {isVisible ? <IconEyeInvisible /> : <IconEye />}
        </button>
      ) : null}
    </span>
  );
};

export default SensitiveText;
