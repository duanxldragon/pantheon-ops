import React from 'react';
import { Layout, Menu, Spin } from '@arco-design/web-react';

const { Sider } = Layout;

interface LayoutSideMenuProps {
  appName: string;
  brandInitial: string;
  collapsed: boolean;
  isHorizontalLayout: boolean;
  loading: boolean;
  menuOpenKeys: string[];
  renderedMenuItems: React.ReactNode;
  selectedMenuPath: string;
  showExpandedBrand: boolean;
  siteLogo?: string;
  onCollapse: (collapsed: boolean) => void;
  onMenuItemClick: (key: string) => void;
}

function handleMenuContainerKeyDown(event: KeyboardEvent) {
  const target = event.target instanceof HTMLElement ? event.target : null;
  if (!target) {
    return;
  }
  const isHeader = target.classList.contains('arco-menu-inline-header');
  const isItem = target.classList.contains('arco-menu-item');
  if ((isHeader || isItem) && (event.key === ' ' || event.key === 'Spacebar')) {
    event.preventDefault();
    target.click();
    return;
  }
  const header = target.closest('.arco-menu-inline-header');
  if (!(header instanceof HTMLElement)) {
    return;
  }
  const isExpanded = header.getAttribute('aria-expanded') === 'true';
  if ((event.key === 'ArrowRight' && !isExpanded) || (event.key === 'ArrowLeft' && isExpanded)) {
    event.preventDefault();
    header.click();
  }
}

const LayoutSideMenu: React.FC<LayoutSideMenuProps> = ({
  appName,
  brandInitial,
  collapsed,
  isHorizontalLayout,
  loading,
  menuOpenKeys,
  renderedMenuItems,
  selectedMenuPath,
  showExpandedBrand,
  siteLogo,
  onCollapse,
  onMenuItemClick,
}) => {
  const menuScrollRef = React.useRef<HTMLDivElement | null>(null);
  const incomingSignature = menuOpenKeys.join('\0');
  const [syncedSignature, setSyncedSignature] = React.useState(incomingSignature);
  const [openKeys, setOpenKeys] = React.useState<string[]>(menuOpenKeys);

  if (incomingSignature !== syncedSignature) {
    setSyncedSignature(incomingSignature);
    setOpenKeys((previous) => Array.from(new Set([...previous, ...menuOpenKeys])));
  }

  React.useEffect(() => {
    const container = menuScrollRef.current;
    if (!container || isHorizontalLayout) {
      return undefined;
    }
    container.addEventListener('keydown', handleMenuContainerKeyDown);
    return () => {
      container.removeEventListener('keydown', handleMenuContainerKeyDown);
    };
  }, [isHorizontalLayout]);

  if (isHorizontalLayout) {
    return (
      <div className="app-shell__top-nav">
        <Spin loading={loading} className="app-shell__menu-loading">
          <Menu
            mode="horizontal"
            className="app-shell__top-menu"
            selectedKeys={[selectedMenuPath]}
            triggerProps={{ className: 'app-shell__top-menu-popup' }}
            onClickMenuItem={onMenuItemClick}
          >
            {renderedMenuItems}
          </Menu>
        </Spin>
      </div>
    );
  }

  return (
    <Sider
      className="app-shell__sider"
      theme="light"
      trigger={null}
      width={224}
      collapsedWidth={64}
      collapsed={collapsed}
      collapsible
      breakpoint="xl"
      onCollapse={onCollapse}
    >
      <div
        className={collapsed ? 'app-shell__brand app-shell__brand--collapsed' : 'app-shell__brand'}
      >
        <div className="app-shell__brand-mark">
          {siteLogo ? <img src={siteLogo} alt={appName} /> : brandInitial}
        </div>
        {showExpandedBrand ? (
          <div className="app-shell__brand-text">
            <span className="app-shell__brand-title">{appName}</span>
          </div>
        ) : null}
      </div>
      <div ref={menuScrollRef} className="app-shell__menu-scroll">
        <Spin loading={loading} className="app-shell__menu-loading">
          <Menu
            key={collapsed ? 'collapsed' : 'expanded'}
            className="app-shell__menu"
            theme="light"
            selectedKeys={[selectedMenuPath]}
            openKeys={collapsed ? [] : openKeys}
            onClickSubMenu={(_, nextOpenKeys) => setOpenKeys(nextOpenKeys)}
            onClickMenuItem={onMenuItemClick}
          >
            {renderedMenuItems}
          </Menu>
        </Spin>
      </div>
    </Sider>
  );
};

export default LayoutSideMenu;
