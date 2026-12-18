import { useState } from 'react';
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LayoutSideMenu from '../../../../src/core/layout/LayoutSideMenu';
import { useLayoutMenu } from '../../../../src/core/layout/useLayoutMenu';
import type { MenuNode } from '../../../../src/modules/system/iam/menu/api';

function menuNode(overrides: Partial<MenuNode> & Pick<MenuNode, 'id' | 'path'>): MenuNode {
  return {
    parentId: 0,
    titleKey: `menu.${overrides.id}`,
    component: '',
    pagePerm: '',
    perms: '',
    type: 'C',
    icon: '',
    routeName: '',
    module: 'system.lowcode',
    sort: 0,
    isVisible: 1,
    isCache: 0,
    isExternal: 0,
    activeMenu: '',
    ...overrides,
  };
}

const lowcodeGroup = menuNode({
  id: 100,
  path: '/system/lowcode',
  titleKey: 'system.menu.lowcode',
  type: 'M',
  children: [
    menuNode({ id: 101, path: '/system/modules', titleKey: 'system.menu.modules' }),
    menuNode({ id: 102, path: '/system/generator', titleKey: 'system.menu.generator' }),
  ],
});

// Mirrors pantheon-ops 业务域 (routable C parent + 2 C children)
const bizScopeGroup = menuNode({
  id: 109,
  path: '/business/business-scope',
  titleKey: '业务域',
  component: 'business/bizscope/BizScopeList',
  pagePerm: 'business:bizscope:list',
  type: 'C',
  module: 'business.bizscope',
  children: [
    menuNode({
      id: 116,
      parentId: 109,
      path: '/business/business-scope/host-binding',
      titleKey: '主机归属',
      component: 'business/bizscope/HostBinding',
      pagePerm: 'business:bizscope:view',
      module: 'business.bizscope',
    }),
    menuNode({
      id: 117,
      parentId: 109,
      path: '/business/business-scope/environments',
      titleKey: '环境管理',
      component: 'business/bizscope/EnvironmentList',
      pagePerm: 'business:bizscope:environment',
      module: 'business.bizscope',
    }),
  ],
});

// Mirrors pantheon-ops 服务目录 (routable C parent + 3 C children)
const serviceCatalogGroup = menuNode({
  id: 190,
  path: '/business/service-catalog',
  titleKey: '服务目录',
  component: 'business/service/ServiceCatalog',
  pagePerm: 'business:service:list',
  type: 'C',
  module: 'business.service',
  children: [
    menuNode({
      id: 191,
      parentId: 190,
      path: '/business/service-catalog/applications',
      titleKey: '应用',
      component: 'business/service/ServiceCatalog',
      module: 'business.service',
    }),
    menuNode({
      id: 192,
      parentId: 190,
      path: '/business/service-catalog/services',
      titleKey: '服务',
      component: 'business/service/ServiceCatalog',
      module: 'business.service',
    }),
    menuNode({
      id: 193,
      parentId: 190,
      path: '/business/service-catalog/instances',
      titleKey: '服务实例',
      component: 'business/service/ServiceCatalog',
      module: 'business.service',
    }),
  ],
});

const cmdbDirectoryGroup = menuNode({
  id: 280,
  path: '/business/cmdb',
  titleKey: 'CMDB',
  type: 'M',
  module: 'business.cmdb',
  children: [
    menuNode({
      id: 281,
      parentId: 280,
      path: '/business/cmdb/host',
      titleKey: '主机列表',
      component: 'business/cmdb/host/CmdbHostList',
      module: 'business.cmdb',
    }),
  ],
});

function visibleTree(isPathEntitled: (path: string) => boolean, tree: MenuNode[] = [lowcodeGroup]) {
  const { result } = renderHook(() =>
    useLayoutMenu({
      menuTree: tree,
      orgEnabled: true,
      tenantEnabled: true,
      tenantScoped: true,
      currentPath: '/dashboard',
      activeMenuPath: '/dashboard',
      isPathEntitled,
      t: ((key: string) => key) as never,
      handleMenuNavigation: () => undefined,
    }),
  );
  return result.current.visibleMenuTree;
}

interface SidebarHarnessProps {
  readonly initialPath?: string;
  readonly activeMenuOverride?: string;
  readonly tree?: MenuNode[];
  readonly isPathAccessible?: (path: string) => boolean;
  readonly onNavigate?: (path: string) => void;
}

function SidebarHarness({
  initialPath = '/dashboard',
  activeMenuOverride,
  tree = [cmdbDirectoryGroup, bizScopeGroup, serviceCatalogGroup],
  isPathAccessible = () => true,
  onNavigate,
}: SidebarHarnessProps) {
  const [currentPath, setCurrentPath] = useState(initialPath);
  const handleMenuNavigation = (nextPath: string) => {
    onNavigate?.(nextPath);
    if (nextPath !== currentPath) {
      setCurrentPath(nextPath);
    }
  };
  const { menuOpenKeys, renderedMenuItems, selectedMenuPath } = useLayoutMenu({
    menuTree: tree,
    orgEnabled: true,
    tenantEnabled: true,
    tenantScoped: false,
    currentPath,
    activeMenuPath: activeMenuOverride ?? currentPath,
    isPathEntitled: () => true,
    isPathAccessible,
    t: ((key: string) => key) as never,
    handleMenuNavigation,
  });

  return (
    <LayoutSideMenu
      appName="Pantheon"
      brandInitial="P"
      collapsed={false}
      isHorizontalLayout={false}
      loading={false}
      menuOpenKeys={menuOpenKeys}
      renderedMenuItems={renderedMenuItems}
      selectedMenuPath={selectedMenuPath}
      showExpandedBrand
      onCollapse={() => undefined}
      onMenuItemClick={handleMenuNavigation}
    />
  );
}

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
});

afterEach(() => {
  cleanup();
});

function renderMenuWithWorkspace(
  tree: MenuNode[],
  workspaceMatchPaths: string[],
  currentPath: string,
) {
  const { result } = renderHook(() =>
    useLayoutMenu({
      menuTree: tree,
      workspaceMatchPaths,
      orgEnabled: true,
      tenantEnabled: true,
      tenantScoped: false,
      currentPath,
      activeMenuPath: currentPath,
      isPathEntitled: () => true,
      isPathAccessible: () => true,
      t: ((key: string) => key) as never,
      handleMenuNavigation: () => undefined,
    }),
  );
  return result.current;
}

describe('useLayoutMenu workspace filtering', () => {
  const tree = [lowcodeGroup, cmdbDirectoryGroup, bizScopeGroup, serviceCatalogGroup];

  it('shows only system menus in the system workspace and keeps the full accessible tree for shell access', () => {
    const menu = renderMenuWithWorkspace(tree, ['/dashboard', '/system', '/auth'], '/dashboard');

    expect(menu.visibleMenuTree.map((item) => item.path)).toEqual(['/system/lowcode']);
    expect(menu.accessibleMenuTree.map((item) => item.path)).toEqual([
      '/system/lowcode',
      '/business/cmdb',
      '/business/business-scope',
      '/business/service-catalog',
    ]);
  });

  it('switches the sidebar tree to ops menus when the path enters the ops workspace', () => {
    const menu = renderMenuWithWorkspace(tree, ['/ops', '/business'], '/ops/workbench');

    expect(menu.visibleMenuTree.map((item) => item.path)).toEqual([
      '/business/cmdb',
      '/business/business-scope',
      '/business/service-catalog',
    ]);
    expect(menu.currentMenuTitleKey).toBeUndefined();
  });

  it('keeps ancestor directories whose descendant routes belong to the active workspace', () => {
    const opsOnly = menuNode({
      id: 600,
      path: '/business/ops-root',
      titleKey: 'Ops Root',
      type: 'M',
      children: [
        menuNode({
          id: 601,
          parentId: 600,
          path: '/business/ops-root/workload',
          titleKey: 'Workload',
        }),
      ],
    });
    const menu = renderMenuWithWorkspace(
      [lowcodeGroup, opsOnly],
      ['/ops', '/business'],
      '/ops/workbench',
    );

    expect(menu.visibleMenuTree).toHaveLength(1);
    expect(menu.visibleMenuTree[0].path).toBe('/business/ops-root');
    expect(menu.visibleMenuTree[0].children?.map((item) => item.path)).toEqual([
      '/business/ops-root/workload',
    ]);
  });
});

describe('useLayoutMenu plan filtering', () => {
  it('drops a group when every child is plan-gated and the group has no route', () => {
    expect(visibleTree(() => false)).toEqual([]);
  });

  it('keeps the group but only the entitled children', () => {
    const [group] = visibleTree((path) => path === '/system/modules');

    expect(group.path).toBe('/system/lowcode');
    expect(group.children?.map((child) => child.path)).toEqual(['/system/modules']);
  });
});

describe('shared sidebar submenu expansion, keyboard activation, direct landing, and child visibility', () => {
  it('expands 业务域 and 服务目录 on mouse click without snapping shut when switching from another submenu', () => {
    const navCalls: string[] = [];
    render(<SidebarHarness initialPath="/business/cmdb/host" onNavigate={(p) => navCalls.push(p)} />);

    const bizButton = screen.getByRole('button', { name: '业务域' });
    const bizHeader = bizButton.closest('.arco-menu-inline-header')!;
    expect(bizHeader.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(bizButton);
    expect(navCalls.at(-1)).toBe('/business/business-scope');
    expect(bizHeader.getAttribute('aria-expanded')).toBe('true');
    expect(bizButton.getAttribute('aria-current')).toBe('page');

    const svcButton = screen.getByRole('button', { name: '服务目录' });
    const svcHeader = svcButton.closest('.arco-menu-inline-header')!;
    expect(svcHeader.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(svcButton);
    expect(navCalls.at(-1)).toBe('/business/service-catalog');
    expect(svcHeader.getAttribute('aria-expanded')).toBe('true');
    expect(svcButton.getAttribute('aria-current')).toBe('page');
  });

  it('supports keyboard Enter, Space, and ArrowRight/ArrowLeft expansion without double-toggle snap-shut', () => {
    const navCalls: string[] = [];
    render(<SidebarHarness initialPath="/dashboard" onNavigate={(p) => navCalls.push(p)} />);

    const bizButton = screen.getByRole('button', { name: '业务域' });
    const bizHeader = bizButton.closest('.arco-menu-inline-header') as HTMLElement;
    expect(bizHeader.getAttribute('aria-expanded')).toBe('false');

    // Pressing Enter on the inner button stops keydown propagation to Arco's header
    // and triggers a single activation, leaving the submenu expanded.
    const keyDownPropagated = fireEvent.keyDown(bizButton, { key: 'Enter', code: 'Enter', keyCode: 13 });
    expect(keyDownPropagated).toBe(true);
    fireEvent.click(bizButton);
    expect(bizHeader.getAttribute('aria-expanded')).toBe('true');
    expect(navCalls.at(-1)).toBe('/business/business-scope');

    // ArrowLeft collapses without navigating; ArrowRight expands without navigating.
    const countBeforeArrows = navCalls.length;
    fireEvent.keyDown(bizButton, { key: 'ArrowLeft' });
    expect(bizHeader.getAttribute('aria-expanded')).toBe('false');
    fireEvent.keyDown(bizButton, { key: 'ArrowRight' });
    expect(bizHeader.getAttribute('aria-expanded')).toBe('true');
    expect(navCalls).toHaveLength(countBeforeArrows);

    // Space on outer .arco-menu-inline-header toggles expansion cleanly.
    const svcButton = screen.getByRole('button', { name: '服务目录' });
    const svcHeader = svcButton.closest('.arco-menu-inline-header') as HTMLElement;
    expect(svcHeader.getAttribute('aria-expanded')).toBe('false');
    fireEvent.keyDown(svcHeader, { key: ' ' });
    expect(svcHeader.getAttribute('aria-expanded')).toBe('true');
  });

  it('auto-expands and highlights on direct child-route landing and routable-parent landing', () => {
    const { unmount } = render(<SidebarHarness initialPath="/business/service-catalog/instances" />);
    const svcHeader = screen
      .getByRole('button', { name: '服务目录' })
      .closest('.arco-menu-inline-header')!;
    expect(svcHeader.getAttribute('aria-expanded')).toBe('true');
    const instanceBtn = screen.getByRole('button', { name: '服务实例' });
    expect(instanceBtn.getAttribute('aria-current')).toBe('page');
    expect(instanceBtn.closest('.arco-menu-item')?.classList.contains('arco-menu-selected')).toBe(true);
    expect(
      svcHeader.parentElement?.classList.contains('app-shell__submenu--self-selected'),
    ).toBe(false);
    unmount();

    // Direct landing on detail route with activeMenu pointing to routable parent 业务域
    render(
      <SidebarHarness
        initialPath="/business/business-scope/42"
        activeMenuOverride="/business/business-scope"
      />,
    );
    const bizBtn = screen.getByRole('button', { name: '业务域' });
    const bizHeader = bizBtn.closest('.arco-menu-inline-header')!;
    expect(bizHeader.getAttribute('aria-expanded')).toBe('true');
    expect(bizBtn.getAttribute('aria-current')).toBe('page');
    expect(
      bizHeader.parentElement?.classList.contains('app-shell__submenu--self-selected'),
    ).toBe(true);
  });

  it('falls back to the single authorized visible child when parent pagePermission is absent', async () => {
    const navCalls: string[] = [];
    render(
      <SidebarHarness
        initialPath="/dashboard"
        tree={[bizScopeGroup]}
        isPathAccessible={(path) => path === '/business/business-scope/host-binding'}
        onNavigate={(p) => navCalls.push(p)}
      />,
    );

    // Before expansion, collapsed submenu content has visibility:hidden; clicking
    // 业务域 expands the group and navigates to the single authorized child.
    fireEvent.click(screen.getByRole('button', { name: '业务域' }));
    expect(navCalls).toEqual(['/business/business-scope/host-binding']);
    expect(await screen.findByRole('button', { name: '主机归属' })).toBeTruthy();
    expect(screen.queryByText('环境管理')).toBeNull();
  });

  it('degrades an authorized routable parent with zero visible children to a leaf and drops empty directory/unauthorized groups', () => {
    const emptyDirectory = menuNode({
      id: 500,
      path: '/business/empty-dir',
      titleKey: '空目录',
      type: 'M',
      children: [],
    });

    render(
      <SidebarHarness
        initialPath="/dashboard"
        tree={[emptyDirectory, bizScopeGroup, serviceCatalogGroup]}
        isPathAccessible={(path) => path === '/business/business-scope'}
      />,
    );

    // Empty M directory and unauthorized zero-child 服务目录 are completely hidden.
    expect(screen.queryByText('空目录')).toBeNull();
    expect(screen.queryByText('服务目录')).toBeNull();

    // Authorized 业务域 with 0 visible children renders as a leaf Menu.Item without submenu header.
    const bizLeafBtn = screen.getByRole('button', { name: '业务域' });
    expect(bizLeafBtn.closest('.arco-menu-inline-header')).toBeNull();
    expect(bizLeafBtn.closest('.arco-menu-item')).not.toBeNull();
  });

  it('emits a single navigation callback per leaf click instead of double-pushing history', () => {
    const onNavigate = vi.fn();
    render(<SidebarHarness initialPath="/business/service-catalog/applications" onNavigate={onNavigate} />);

    fireEvent.click(screen.getByRole('button', { name: '服务实例' }));
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledWith('/business/service-catalog/instances');
  });

  it('resolves MenuNode.activeMenu highlight and aria-current="page" on a submenu after the first group', () => {
    const customServiceGroup = menuNode({
      id: 390,
      path: '/business/service-catalog',
      titleKey: '服务目录',
      type: 'C',
      children: [
        menuNode({
          id: 391,
          parentId: 390,
          path: '/business/service-catalog/instances',
          activeMenu: '/business/service-catalog/instances/detail-alias',
          titleKey: '服务实例',
          type: 'C',
        }),
      ],
    });

    render(
      <SidebarHarness
        initialPath="/business/service-catalog/instances/detail-alias"
        tree={[cmdbDirectoryGroup, bizScopeGroup, customServiceGroup]}
      />,
    );

    const svcHeader = screen
      .getByRole('button', { name: '服务目录' })
      .closest('.arco-menu-inline-header')!;
    expect(svcHeader.getAttribute('aria-expanded')).toBe('true');
    const instanceBtn = screen.getByRole('button', { name: '服务实例' });
    expect(instanceBtn.getAttribute('aria-current')).toBe('page');
    expect(instanceBtn.closest('.arco-menu-item')?.classList.contains('arco-menu-selected')).toBe(true);
  });
});
