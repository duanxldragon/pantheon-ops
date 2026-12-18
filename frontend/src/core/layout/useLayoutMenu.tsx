import { useMemo, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { Menu } from '@arco-design/web-react';
import { type MenuNode, findFirstNavigableMenuPath } from '../../modules/system/iam/menu/api';
import { renderMenuIcon } from '../menu/icon';
import { findRouteByPath } from '../router/modules';
import { preloadRouteComponent } from '../router/prefetch';
import type { TFunction } from 'i18next';
import { filterMenuTreeByMatchPaths } from '../workspace/registry';

export interface LayoutBreadcrumbItem {
  path: string;
  label: string;
}

type TranslateLabel = TFunction;
type NavigateToPath = (path: string) => void;

interface MenuRenderOptions {
  handleMenuNavigation: NavigateToPath;
  canNavigateToPath: (path: string) => boolean;
  selectedMenuPath: string;
  t: TranslateLabel;
}

function findMenuTitleKey(nodes: MenuNode[], path: string): string | undefined {
  for (const item of nodes) {
    if (item.path === path || item.activeMenu === path) {
      return item.titleKey;
    }
    if (item.children?.length) {
      const childTitleKey = findMenuTitleKey(item.children, path);
      if (childTitleKey) {
        return childTitleKey;
      }
    }
  }
  return undefined;
}

function findMatchedMenuPath(nodes: MenuNode[], path: string): string | undefined {
  for (const item of nodes) {
    if (item.path === path || item.activeMenu === path) {
      return item.path;
    }
    if (item.children?.length) {
      const childPath = findMatchedMenuPath(item.children, path);
      if (childPath) {
        return childPath;
      }
    }
  }
  return undefined;
}

function findSelectedMenuPath(nodes: MenuNode[], path: string): string {
  return findMatchedMenuPath(nodes, path) ?? path;
}

function findMenuTrail(nodes: MenuNode[], path: string, ancestors: MenuNode[] = []): MenuNode[] {
  for (const item of nodes) {
    const trail = [...ancestors, item];
    if (item.path === path || item.activeMenu === path) {
      return trail;
    }
    if (item.children?.length) {
      const childTrail = findMenuTrail(item.children, path, trail);
      if (childTrail.length > 0) {
        return childTrail;
      }
    }
  }
  return [];
}

export function findMenuNodeByPath(nodes: MenuNode[], path: string): MenuNode | undefined {
  for (const item of nodes) {
    if (item.path === path) {
      return item;
    }
    if (item.children?.length) {
      const child = findMenuNodeByPath(item.children, path);
      if (child) {
        return child;
      }
    }
  }
  return undefined;
}

function isRoutablePageMenu(
  item: MenuNode,
  canNavigateToPath: (path: string) => boolean,
): boolean {
  if (item.type === 'M' || !item.path) {
    return false;
  }
  if (item.isExternal === 1) {
    return true;
  }
  if (!canNavigateToPath(item.path)) {
    return false;
  }
  return Boolean(findRouteByPath(item.path) ?? item.component);
}

function findFirstAccessibleChildPath(
  nodes: MenuNode[],
  canNavigateToPath: (path: string) => boolean,
): string | undefined {
  for (const item of nodes) {
    if (item.isExternal !== 1 && isRoutablePageMenu(item, canNavigateToPath)) {
      return item.path;
    }
    if (item.children?.length) {
      const childPath = findFirstAccessibleChildPath(item.children, canNavigateToPath);
      if (childPath) {
        return childPath;
      }
    }
  }
  const fallback = findFirstNavigableMenuPath(nodes);
  return fallback && canNavigateToPath(fallback) ? fallback : undefined;
}

function findMenuNavigationPath(
  item: MenuNode,
  canNavigateToPath: (path: string) => boolean,
): string | undefined {
  if (isRoutablePageMenu(item, canNavigateToPath)) {
    return item.path;
  }
  return item.children?.length
    ? findFirstAccessibleChildPath(item.children, canNavigateToPath)
    : undefined;
}

function preloadRouteByPath(path: string) {
  preloadRouteComponent(path).catch(() => undefined);
}

function stopEnterKeyPropagation(event: ReactKeyboardEvent<HTMLButtonElement>) {
  // Arco Menu's outer header/item listens for keydown(Enter) AND click.
  // Stopping Enter keydown propagation lets the native <button> emit a single
  // click event so SubMenu toggles once instead of opening and snapping shut.
  if (event.key === 'Enter') {
    event.stopPropagation();
  }
}

function renderMenuItems(nodes: MenuNode[], options: MenuRenderOptions, level = 0): ReactNode[] {
  return nodes.map((item) => {
    const entryClassName = [
      'app-shell__menu-entry',
      `app-shell__menu-entry--level-${Math.min(level, 2)}`,
      item.children && item.children.length > 0
        ? 'app-shell__menu-entry--group'
        : 'app-shell__menu-entry--leaf',
    ].join(' ');
    const iconClassName = [
      'app-shell__menu-entry-icon',
      `app-shell__menu-entry-icon--level-${Math.min(level, 2)}`,
    ].join(' ');

    if (item.children && item.children.length > 0) {
      const navigationPath = findMenuNavigationPath(item, options.canNavigateToPath);
      const isSelfSelected = Boolean(item.path && options.selectedMenuPath === item.path);
      const handleGroupNavigation = () => {
        if (navigationPath) {
          options.handleMenuNavigation(navigationPath);
        }
      };

      return (
        <Menu.SubMenu
          key={item.id.toString()}
          className={isSelfSelected ? 'app-shell__submenu--self-selected' : undefined}
          title={
            <button
              type="button"
              className={entryClassName}
              aria-current={isSelfSelected ? 'page' : undefined}
              onClick={handleGroupNavigation}
              onKeyDown={stopEnterKeyPropagation}
            >
              <span className={iconClassName}>{renderMenuIcon(item.icon)}</span>
              <span className="app-shell__menu-entry-copy">
                <span className="app-shell__menu-entry-label">{options.t(item.titleKey)}</span>
              </span>
            </button>
          }
        >
          {renderMenuItems(item.children, options, level + 1)}
        </Menu.SubMenu>
      );
    }

    const isLeafSelected = Boolean(item.path && options.selectedMenuPath === item.path);
    const handleLeafPreload = () => {
      preloadRouteByPath(item.path);
    };

    return (
      <Menu.Item key={item.path}>
        <button
          type="button"
          className={entryClassName}
          aria-current={isLeafSelected ? 'page' : undefined}
          onMouseEnter={handleLeafPreload}
          onFocus={handleLeafPreload}
          onKeyDown={stopEnterKeyPropagation}
        >
          <span className={iconClassName}>{renderMenuIcon(item.icon)}</span>
          <span className="app-shell__menu-entry-copy">
            <span className="app-shell__menu-entry-label">{options.t(item.titleKey)}</span>
          </span>
        </button>
      </Menu.Item>
    );
  });
}

interface CapabilityFilter {
  orgEnabled: boolean;
  tenantEnabled: boolean;
  /** True when the session is pinned to a tenant (multi mode, tenant id > 0). */
  tenantScoped: boolean;
}

// Mirrors backend pkg/tenant/platform_scope.go: these surfaces are gated by
// PlatformCapabilityMiddleware, so a tenant session that opens them gets
// 403 tenant.platformOnly. The backend already filters them out of the tree;
// repeating the rule here keeps a stale/gateway-cached tree from rendering a
// dead menu entry.
const PLATFORM_ONLY_MENU_MODULES = new Set(['system.tenant']);
const PLATFORM_ONLY_MENU_PATHS = new Set([
  '/system/tenant',
  '/system/tenant-ops/overview',
  '/system/tenant-ops/member',
  '/system/menu',
  '/system/i18n',
]);

function isPlatformOnlyMenu(item: MenuNode): boolean {
  return PLATFORM_ONLY_MENU_MODULES.has(item.module) || PLATFORM_ONLY_MENU_PATHS.has(item.path);
}

// isHiddenByCapabilities is the single place the capability rules apply:
// module disablement (org / tenant) and the platform-only surface a tenant
// session must never see.
function isHiddenByCapabilities(item: MenuNode, caps: CapabilityFilter): boolean {
  if (!caps.orgEnabled && item.module === 'system.org') {
    return true;
  }
  // 单租户（compat）下没有租户维度可管，租户管理菜单从访问控制移除。
  // 多租户（multi）下保留。与 org.enabled / system.org 同一套能力过滤机制。
  if (!caps.tenantEnabled && item.module === 'system.tenant') {
    return true;
  }
  return caps.tenantScoped && isPlatformOnlyMenu(item);
}

// isNavigableGroup keeps a group that still has a visible child, or that
// navigates somewhere accessible. Pure directory nodes (type === 'M') with zero
// visible children are always dropped so empty expandable/404 rows never render.
function isNavigableGroup(
  item: MenuNode,
  children: MenuNode[],
  canNavigate: boolean,
  canNavigateToPath: (path: string) => boolean,
): boolean {
  if (children.length > 0) {
    return true;
  }
  if (item.type === 'M') {
    return false;
  }
  return canNavigate && Boolean(findMenuNavigationPath({ ...item, children }, canNavigateToPath));
}

function filterMenuTreeByCapabilities(
  nodes: MenuNode[],
  caps: CapabilityFilter,
  canNavigateToPath: (path: string) => boolean,
): MenuNode[] {
  const filtered: MenuNode[] = [];
  for (const item of nodes) {
    if (isHiddenByCapabilities(item, caps)) {
      continue;
    }
    const children = item.children?.length
      ? filterMenuTreeByCapabilities(item.children, caps, canNavigateToPath)
      : [];
    const canNavigate = !item.path || canNavigateToPath(item.path);
    const keep =
      item.type === 'M' || Boolean(item.children?.length)
        ? isNavigableGroup(item, children, canNavigate, canNavigateToPath)
        : canNavigate;
    if (!keep) {
      continue;
    }
    filtered.push({ ...item, children });
  }
  return filtered;
}

export interface UseLayoutMenuOptions {
  menuTree: MenuNode[];
  /** Path prefixes of the active shell workspace. Empty shows the full tree. */
  workspaceMatchPaths?: string[];
  orgEnabled: boolean;
  tenantEnabled: boolean;
  tenantScoped: boolean;
  currentPath: string;
  activeMenuPath: string;
  routeActiveMenu?: string;
  currentRouteTitleKey?: string;
  /** Plan/feature filter resolved from the module route registry. */
  isPathEntitled: (path: string) => boolean;
  /** Combined plan + RBAC pagePermission check when available. */
  isPathAccessible?: (path: string) => boolean;
  t: TranslateLabel;
  handleMenuNavigation: NavigateToPath;
}

export interface UseLayoutMenuResult {
  /** Workspace-filtered tree used by the sidebar and command palette. */
  visibleMenuTree: MenuNode[];
  /** Capability/access-filtered tree from every workspace, for shell access checks. */
  accessibleMenuTree: MenuNode[];
  currentMenuTitleKey?: string;
  menuTrail: MenuNode[];
  selectedMenuPath: string;
  breadcrumbItems: LayoutBreadcrumbItem[];
  menuOpenKeys: string[];
  renderedMenuItems: ReactNode[];
}

export function useLayoutMenu(options: UseLayoutMenuOptions): UseLayoutMenuResult {
  const {
    menuTree,
    workspaceMatchPaths,
    orgEnabled,
    tenantEnabled,
    tenantScoped,
    activeMenuPath,
    currentPath,
    routeActiveMenu,
    currentRouteTitleKey,
    isPathEntitled,
    isPathAccessible,
    t,
    handleMenuNavigation,
  } = options;

  const canNavigateToPath = isPathAccessible ?? isPathEntitled;

  const accessibleMenuTree = useMemo(
    () =>
      filterMenuTreeByCapabilities(
        menuTree,
        { orgEnabled, tenantEnabled, tenantScoped },
        canNavigateToPath,
      ),
    [menuTree, orgEnabled, tenantEnabled, tenantScoped, canNavigateToPath],
  );

  const visibleMenuTree = useMemo(
    () => filterMenuTreeByMatchPaths(accessibleMenuTree, workspaceMatchPaths),
    [accessibleMenuTree, workspaceMatchPaths],
  );

  const currentMenuTitleKey = useMemo(
    () => findMenuTitleKey(visibleMenuTree, activeMenuPath),
    [activeMenuPath, visibleMenuTree],
  );

  const menuTrail = useMemo(
    () => findMenuTrail(visibleMenuTree, activeMenuPath),
    [activeMenuPath, visibleMenuTree],
  );

  const selectedMenuPath = useMemo(
    () => findSelectedMenuPath(visibleMenuTree, activeMenuPath),
    [activeMenuPath, visibleMenuTree],
  );

  const breadcrumbItems = useMemo(() => {
    const root = [{ path: '/', label: t('common.home') }];
    if (menuTrail.length > 0) {
      const trailItems = [
        ...root,
        ...menuTrail.map((item) => ({
          path: item.path,
          label: t(item.titleKey),
        })),
      ];
      if (routeActiveMenu && currentRouteTitleKey && currentRouteTitleKey !== currentMenuTitleKey) {
        return [
          ...trailItems,
          {
            path: currentPath,
            label: t(currentRouteTitleKey),
          },
        ];
      }
      return trailItems;
    }

    let currentLabel = currentPath;
    if (currentMenuTitleKey) {
      currentLabel = t(currentMenuTitleKey);
    } else if (currentRouteTitleKey) {
      currentLabel = t(currentRouteTitleKey);
    }

    return [
      ...root,
      {
        path: activeMenuPath,
        label: currentLabel,
      },
    ];
  }, [
    currentMenuTitleKey,
    currentPath,
    currentRouteTitleKey,
    activeMenuPath,
    menuTrail,
    routeActiveMenu,
    t,
  ]);

  // Expand all ancestor submenus plus the terminal node itself when it is a
  // routable parent submenu (e.g. 业务域 /business/business-scope or 服务目录
  // /business/service-catalog) that still has visible children.
  const menuOpenKeys = useMemo(
    () =>
      menuTrail
        .filter((item, index) => index < menuTrail.length - 1 || Boolean(item.children?.length))
        .map((item) => item.id.toString()),
    [menuTrail],
  );

  const renderedMenuItems = useMemo(
    () =>
      renderMenuItems(visibleMenuTree, {
        handleMenuNavigation,
        canNavigateToPath,
        selectedMenuPath,
        t,
      }),
    [canNavigateToPath, handleMenuNavigation, selectedMenuPath, t, visibleMenuTree],
  );

  return {
    visibleMenuTree,
    accessibleMenuTree,
    currentMenuTitleKey,
    menuTrail,
    selectedMenuPath,
    breadcrumbItems,
    menuOpenKeys,
    renderedMenuItems,
  };
}
