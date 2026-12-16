import React, { useCallback, useEffect, useState } from 'react';
import { Modal } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import {
  appModalSizeWidthMap,
  mergeDialogClassName,
  resolveNumericDialogWidth,
  type AppModalProps,
} from './AppModal.shared';

const MOBILE_QUERY = '(max-width: 768px)';

function useMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof globalThis.matchMedia === 'function'
      ? globalThis.matchMedia(MOBILE_QUERY).matches
      : false,
  );

  useEffect(() => {
    if (typeof globalThis.matchMedia !== 'function') return undefined;
    const media = globalThis.matchMedia(MOBILE_QUERY);
    const handleChange = () => setIsMobile(media.matches);
    handleChange();
    media.addEventListener?.('change', handleChange);
    return () => media.removeEventListener?.('change', handleChange);
  }, []);

  return isMobile;
}

const AppModal: React.FC<AppModalProps> = ({
  className,
  size = 'lg',
  style,
  wrapStyle,
  maskClosable = false,
  unmountOnExit = true,
  closeConfirm = false,
  closeConfirmTitle,
  closeConfirmContent,
  closeConfirmOkText,
  closeConfirmCancelText,
  onCancel,
  visible,
  escToExit = true,
  ...rest
}) => {
  const { t } = useTranslation();
  const resolvedWidth = style?.width ?? appModalSizeWidthMap[size];
  const numericWidth = resolveNumericDialogWidth(resolvedWidth);
  const isMobile = useMobileViewport();
  // P2-08: on mobile (<=768px) dialogs convert to a full-width page-style modal;
  // on desktop narrow viewports they stay inside the viewport with 16px gutters.
  let width = resolvedWidth;
  if (isMobile) {
    width = '100vw';
  } else if (numericWidth !== null) {
    width = `min(calc(100vw - 32px), ${numericWidth}px)`;
  }
  const overlayZIndex = wrapStyle?.zIndex ?? style?.zIndex ?? 2500;
  const extraClassName = isMobile
    ? ['app-dialog--mobile-fullscreen', className ?? ''].filter(Boolean).join(' ')
    : className;
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleCancel = useCallback(() => {
    if (!onCancel) return;
    if (!closeConfirm) {
      onCancel();
      return;
    }
    setConfirmOpen(true);
  }, [closeConfirm, onCancel]);

  useEffect(() => {
    if (!visible || escToExit === false) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.stopPropagation();
      if (confirmOpen) {
        setConfirmOpen(false);
        return;
      }
      handleCancel();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [confirmOpen, escToExit, handleCancel, visible]);

  return (
    <>
      <Modal
        visible={visible}
        escToExit={false}
        className={mergeDialogClassName('app-dialog', extraClassName)}
        style={{ ...style, width }}
        wrapStyle={{ ...wrapStyle, zIndex: overlayZIndex }}
        maskClosable={maskClosable}
        unmountOnExit={unmountOnExit}
        onCancel={handleCancel}
        {...rest}
      />
      {visible && confirmOpen ? (
        <Modal
          visible
          escToExit={false}
          title={closeConfirmTitle ?? t('common.confirm')}
          okText={closeConfirmOkText ?? t('common.confirm')}
          cancelText={closeConfirmCancelText ?? t('common.cancel')}
          className={mergeDialogClassName('app-dialog', extraClassName)}
          style={{ width }}
          wrapStyle={{
            zIndex: typeof overlayZIndex === 'number' ? overlayZIndex + 10 : overlayZIndex,
          }}
          maskClosable={false}
          unmountOnExit
          onCancel={() => setConfirmOpen(false)}
          onOk={() => {
            setConfirmOpen(false);
            onCancel?.();
          }}
        >
          {closeConfirmContent}
        </Modal>
      ) : null}
    </>
  );
};

export default AppModal;
