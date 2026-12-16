import React, { useId, type ButtonHTMLAttributes, type ReactNode } from 'react';
import './app-button.css';

export type AppButtonVariant = 'primary' | 'secondary' | 'outline' | 'text' | 'danger';
export type AppButtonSize = 'sm' | 'md' | 'lg';

export interface AppButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  children?: ReactNode;
  variant?: AppButtonVariant;
  size?: AppButtonSize;
  icon?: ReactNode;
  trailingIcon?: ReactNode;
  loading?: boolean;
  /** Icon-only buttons must supply aria-label. */
  iconOnly?: boolean;
  /** Explains why the action is disabled or dependent (P3-02). */
  disabledReason?: ReactNode;
  fullWidth?: boolean;
}

function buildAppButtonClassName(
  variant: AppButtonVariant,
  size: AppButtonSize,
  loading: boolean,
  iconOnly: boolean,
  fullWidth: boolean,
  className?: string,
): string {
  const classes = ['app-button', `app-button--${variant}`, `app-button--${size}`];
  if (loading) classes.push('app-button--loading');
  if (iconOnly) classes.push('app-button--icon-only');
  if (fullWidth) classes.push('app-button--full-width');
  if (className) classes.push(className);
  return classes.join(' ');
}

function buildAriaDescribedBy(
  ariaDescribedBy: string | undefined,
  hasReason: boolean,
  reasonId: string,
): string | undefined {
  if (!ariaDescribedBy) return hasReason ? reasonId : undefined;
  return hasReason ? `${ariaDescribedBy} ${reasonId}` : ariaDescribedBy;
}

function resolveAppButtonTitle(
  hasReason: boolean,
  disabledReason: ReactNode,
  fallbackTitle: string | undefined,
): string | undefined {
  if (hasReason && typeof disabledReason === 'string') return disabledReason;
  return fallbackTitle;
}

function renderAppButtonContent(
  loading: boolean,
  icon: ReactNode,
  iconOnly: boolean,
  children: ReactNode,
  trailingIcon: ReactNode,
) {
  return (
    <>
      {loading ? <span className="app-button__spinner" aria-hidden="true" /> : null}
      {!loading && icon ? (
        <span className="app-button__icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {!iconOnly && children ? <span className="app-button__label">{children}</span> : null}
      {iconOnly && !icon ? <span className="app-button__label">{children}</span> : null}
      {trailingIcon ? (
        <span className="app-button__icon" aria-hidden="true">
          {trailingIcon}
        </span>
      ) : null}
    </>
  );
}

/**
 * Unified interactive button (P3-03): variants Primary/Secondary/Outline/Text/
 * Danger, sizes sm/md/lg, tokenized height/radius/gap/focus ring, loading and
 * disabled-with-reason accessibility.
 */
const AppButton: React.FC<AppButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  icon,
  trailingIcon,
  loading = false,
  iconOnly = false,
  disabledReason,
  disabled = false,
  fullWidth = false,
  type = 'button',
  className,
  'aria-describedby': ariaDescribedBy,
  'aria-label': ariaLabel,
  ...rest
}) => {
  const reasonId = useId();
  if (import.meta.env.DEV && iconOnly && !ariaLabel) {
    console.warn('[AppButton] iconOnly buttons must provide aria-label.');
  }
  const isDisabled = disabled || loading;
  const hasReason = Boolean(disabledReason) && isDisabled;
  const describedBy = buildAriaDescribedBy(ariaDescribedBy, hasReason, reasonId);
  const classes = buildAppButtonClassName(variant, size, loading, iconOnly, fullWidth, className);

  const button = (
    <button
      type={type}
      className={classes}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      aria-label={ariaLabel}
      aria-describedby={describedBy}
      title={resolveAppButtonTitle(hasReason, disabledReason, rest.title)}
      {...rest}
    >
      {renderAppButtonContent(loading, icon, iconOnly, children, trailingIcon)}
    </button>
  );

  if (!hasReason) return button;

  return (
    <>
      {button}
      <span id={reasonId} className="app-button__reason sr-only">
        {disabledReason}
      </span>
    </>
  );
};

export default AppButton;
