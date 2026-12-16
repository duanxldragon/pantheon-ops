import { Modal } from '@arco-design/web-react';
import {
  appModalSizeWidthMap,
  mergeDialogClassName,
  resolveNumericDialogWidth,
  type AppModalSize,
} from './AppModal.shared';

type AppModalStaticConfig = Parameters<typeof Modal.confirm>[0] & {
  size?: AppModalSize;
};

const MOBILE_QUERY = '(max-width: 768px)';

function isMobileViewport(): boolean {
  return typeof globalThis.matchMedia === 'function' && globalThis.matchMedia(MOBILE_QUERY).matches;
}

function resolveDialogWidth(width: number | string | undefined, fallback: number): string | number {
  if (isMobileViewport()) return '100vw';
  const value = width ?? fallback;
  const numeric = resolveNumericDialogWidth(value);
  return numeric !== null ? `min(calc(100vw - 32px), ${numeric}px)` : value;
}

function resolveDialogStyle(config: AppModalStaticConfig) {
  return {
    ...config.style,
    width: resolveDialogWidth(config.style?.width, appModalSizeWidthMap[config.size ?? 'lg']),
  };
}

function resolveExtraDialogClassName(config: AppModalStaticConfig) {
  return isMobileViewport()
    ? ['app-dialog--mobile-fullscreen', config.className ?? ''].filter(Boolean).join(' ')
    : config.className;
}

function resolveDialogWrapStyle(config: AppModalStaticConfig) {
  return {
    ...config.wrapStyle,
    zIndex: config.wrapStyle?.zIndex ?? config.style?.zIndex ?? 2500,
  };
}

export function showAppModalConfirm(config: AppModalStaticConfig) {
  return Modal.confirm({
    ...config,
    className: mergeDialogClassName('app-dialog', resolveExtraDialogClassName(config)),
    style: resolveDialogStyle(config),
    wrapStyle: resolveDialogWrapStyle(config),
  });
}

export function showAppModalSuccess(config: AppModalStaticConfig) {
  return Modal.success({
    ...config,
    className: mergeDialogClassName('app-dialog', resolveExtraDialogClassName(config)),
    style: resolveDialogStyle(config),
    wrapStyle: resolveDialogWrapStyle(config),
  });
}

export function showAppModalError(config: AppModalStaticConfig) {
  return Modal.error({
    ...config,
    className: mergeDialogClassName('app-dialog', resolveExtraDialogClassName(config)),
    style: resolveDialogStyle(config),
    wrapStyle: resolveDialogWrapStyle(config),
  });
}
