import type { ModalProps } from '@arco-design/web-react';
import type React from 'react';

export type AppModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'detail';

export interface AppModalCloseConfirmProps {
  /** Ask before closing (unsaved changes guard, P3-06). */
  closeConfirm?: boolean;
  closeConfirmTitle?: React.ReactNode;
  closeConfirmContent?: React.ReactNode;
  closeConfirmOkText?: React.ReactNode;
  closeConfirmCancelText?: React.ReactNode;
}

export interface AppModalProps extends ModalProps, AppModalCloseConfirmProps {
  children?: React.ReactNode;
  size?: AppModalSize;
}

export const appModalSizeWidthMap: Record<AppModalSize, number> = {
  sm: 560,
  md: 640,
  lg: 760,
  xl: 920,
  detail: 880,
};

export function mergeDialogClassName(base: string, className?: string | string[]) {
  if (Array.isArray(className)) {
    return [base, ...className];
  }
  return className ? `${base} ${className}` : base;
}

export function resolveNumericDialogWidth(value: number | string | undefined): number | null {
  if (typeof value === 'number') return value;
  if (/^\d+(\.\d+)?$/.test(String(value))) return Number(value);
  return null;
}
