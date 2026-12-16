import React, { useCallback, useEffect, useState } from 'react';
import { Drawer, Modal, type DrawerProps } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import { resolveNumericDialogWidth, type AppModalCloseConfirmProps } from './AppModal.shared';

type AppDrawerSize = 'sm' | 'md' | 'lg' | 'xl' | 'detail';

interface AppDrawerProps extends DrawerProps, AppModalCloseConfirmProps {
  size?: AppDrawerSize;
}

const sizeWidthMap: Record<AppDrawerSize, number> = {
  sm: 560,
  md: 720,
  lg: 860,
  xl: 1000,
  detail: 960,
};

const AppDrawer: React.FC<AppDrawerProps> = ({
  className,
  size = 'xl',
  width,
  zIndex = 2500,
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
  const resolvedWidth = width ?? sizeWidthMap[size];
  const numericWidth = resolveNumericDialogWidth(resolvedWidth);
  // P2-08: drawers become full-width on narrow screens instead of overflowing.
  const responsiveWidth = numericWidth !== null ? `min(100vw, ${numericWidth}px)` : resolvedWidth;
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleCancel = useCallback<NonNullable<DrawerProps['onCancel']>>(
    (event) => {
      if (!onCancel) return;
      if (!closeConfirm) {
        onCancel(event);
        return;
      }
      setConfirmOpen(true);
    },
    [closeConfirm, onCancel],
  );

  useEffect(() => {
    if (!visible || escToExit === false) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.stopPropagation();
      if (confirmOpen) {
        setConfirmOpen(false);
        return;
      }
      handleCancel(new Event('click'));
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [confirmOpen, escToExit, handleCancel, visible]);

  return (
    <>
      <Drawer
        visible={visible}
        escToExit={false}
        className={className ? `app-drawer ${className}` : 'app-drawer'}
        width={responsiveWidth}
        zIndex={zIndex}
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
          className="app-dialog"
          style={{ width: 'min(calc(100vw - 32px), 480px)' }}
          maskClosable={false}
          unmountOnExit
          onCancel={() => setConfirmOpen(false)}
          onOk={() => {
            setConfirmOpen(false);
            onCancel?.(new MouseEvent('click'));
          }}
        >
          {closeConfirmContent}
        </Modal>
      ) : null}
    </>
  );
};

export default AppDrawer;
