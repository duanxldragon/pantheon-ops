import type { MenuNode } from '../../modules/system/iam/menu/api';
import type { ModuleConfig, ModuleWorkspaceConfig } from '../router/types';

export const DEFAULT_SHELL_WORKSPACE_KEY = 'system';

export interface ShellWorkspaceEntry {
  key: string;
  titleKey: string;
  homePath: string;
  /** Path prefixes owned by this workspace. The longest match wins. */
  matchPaths: string[];
  /** Page permission that grants entry when the home path is not in the menu. */
  permission?: string;
  order: number;
}

export interface ShellWorkspaceAccess {
  isAdmin: boolean;
  hasPerm: (permission: string) => boolean;
  hasMenuEntry: (path: string) => boolean;
  isPathAccessible: (path: string) => boolean;
}

const DEFAULT_WORKSPACE: ShellWorkspaceEntry = {
  key: DEFAULT_SHELL_WORKSPACE_KEY,
  titleKey: 'app.workspace.system',
  homePath: '/dashboard',
  matchPaths: ['/dashboard', '/system', '/auth'],
  permission: 'platform:dashboard:view',
  order: 0,
};

function normalizePath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed) {
    return '';
  }
  let normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (normalized.length === 1) {
    return normalized;
  }
  while (normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  }
  return normalized;
}

function normalizeWorkspace(config: ModuleWorkspaceConfig, order: number): ShellWorkspaceEntry {
  const homePath = normalizePath(config.homePath);
  if (!config.key?.trim() || !config.titleKey?.trim() || !homePath) {
    throw new Error('A shell workspace needs a key, a titleKey and a homePath.');
  }
  const matchPaths = Array.from(
    new Set([homePath, ...config.matchPaths.map(normalizePath)].filter(Boolean)),
  );
  return {
    key: config.key.trim(),
    titleKey: config.titleKey.trim(),
    homePath,
    matchPaths,
    permission: config.permission,
    order,
  };
}

/**
 * Build the workspace list from the default system workspace and the
 * workspaces that registered modules declare. Consumer modules use this
 * instead of registering shell code directly.
 */
export function collectShellWorkspaces(modules: ModuleConfig[] = []): ShellWorkspaceEntry[] {
  const entries: ShellWorkspaceEntry[] = [DEFAULT_WORKSPACE];
  const seen = new Set([DEFAULT_WORKSPACE.key]);
  modules.forEach((module) => {
    if (!module.workspace) {
      return;
    }
    const entry = normalizeWorkspace(module.workspace, entries.length);
    if (seen.has(entry.key)) {
      throw new Error(`Shell workspace "${entry.key}" is declared more than once.`);
    }
    seen.add(entry.key);
    entries.push(entry);
  });
  return entries.sort((left, right) => left.order - right.order || left.key.localeCompare(right.key));
}

function pathOwnershipLength(workspace: ShellWorkspaceEntry, pathname: string): number {
  return workspace.matchPaths.reduce((longest, prefix) => {
    const matches = pathname === prefix || pathname.startsWith(`${prefix}/`);
    return matches ? Math.max(longest, prefix.length) : longest;
  }, 0);
}

/** Resolve the workspace that owns the current path. The longest prefix wins. */
export function resolveWorkspaceForPath(
  workspaces: ShellWorkspaceEntry[],
  pathname: string,
): ShellWorkspaceEntry | undefined {
  const normalized = normalizePath(pathname);
  let resolved: ShellWorkspaceEntry | undefined;
  let resolvedLength = -1;
  workspaces.forEach((workspace) => {
    const length = pathOwnershipLength(workspace, normalized);
    if (length > resolvedLength) {
      resolved = workspace;
      resolvedLength = length;
    }
  });
  return resolvedLength > 0 ? resolved : undefined;
}

/** Only authorized workspaces can be switched to, so a hidden workspace never leaks its home. */
export function resolveAccessibleWorkspaces(
  workspaces: ShellWorkspaceEntry[],
  access: ShellWorkspaceAccess,
): ShellWorkspaceEntry[] {
  return workspaces.filter((workspace) => {
    if (!access.isPathAccessible(workspace.homePath)) {
      return false;
    }
    if (access.hasMenuEntry(workspace.homePath)) {
      return true;
    }
    if (workspace.permission) {
      return access.hasPerm(workspace.permission);
    }
    return access.isAdmin;
  });
}

/**
 * The workspace whose menu subtree contains the given fallback path. Used at
 * login so a user without the platform dashboard lands in the workspace they
 * actually reached through the authorized menu.
 */
export function resolveWorkspaceForMenuPath(
  workspaces: ShellWorkspaceEntry[],
  fallbackMenuPath: string | null,
): ShellWorkspaceEntry | undefined {
  if (!fallbackMenuPath) {
    return undefined;
  }
  return resolveWorkspaceForPath(workspaces, fallbackMenuPath);
}

/** Resolve the landing page after login when more than one workspace exists. */
export function resolveWorkspaceLandingPath(options: {
  accessibleWorkspaces: ShellWorkspaceEntry[];
  hasDashboardPermission: boolean;
  fallbackMenuPath: string | null;
}): string | null {
  const { accessibleWorkspaces, fallbackMenuPath, hasDashboardPermission } = options;
  if (fallbackMenuPath) {
    const owner = resolveWorkspaceForMenuPath(accessibleWorkspaces, fallbackMenuPath);
    if (owner) {
      return fallbackMenuPath;
    }
  }
  const dashboardWorkspace = accessibleWorkspaces.find((workspace) => workspace.key === DEFAULT_SHELL_WORKSPACE_KEY);
  if (dashboardWorkspace && hasDashboardPermission) {
    return dashboardWorkspace.homePath;
  }
  const nonDashboard = accessibleWorkspaces.find(
    (workspace) => workspace.key !== DEFAULT_SHELL_WORKSPACE_KEY,
  );
  if (nonDashboard) {
    return nonDashboard.homePath;
  }
  return dashboardWorkspace && hasDashboardPermission ? dashboardWorkspace.homePath : null;
}

function findMenuNode(nodes: MenuNode[], path: string): MenuNode | undefined {
  for (const node of nodes) {
    if (node.path === path || node.activeMenu === path) {
      return node;
    }
    if (node.children?.length) {
      const found = findMenuNode(node.children, path);
      if (found) {
        return found;
      }
    }
  }
  return undefined;
}

export function hasMenuPath(nodes: MenuNode[], path: string): boolean {
  return Boolean(findMenuNode(nodes, path));
}

function normalizeMatchPaths(matchPaths: string[]): string[] {
  return Array.from(new Set(matchPaths.map(normalizePath).filter(Boolean)));
}

/**
 * Keep only menu branches owned by the active workspace. A directory or
 * routable parent is retained when any descendant path belongs to the
 * workspace, so workspace switching changes the navigation tree together with
 * the landing page.
 */
export function filterMenuTreeByMatchPaths(
  nodes: MenuNode[],
  matchPaths?: string[],
): MenuNode[] {
  if (!matchPaths || matchPaths.length === 0) {
    return nodes;
  }
  const prefixes = normalizeMatchPaths(matchPaths);
  const belongs = (path: string | undefined) => {
    if (!path) return false;
    const normalized = normalizePath(path);
    return prefixes.some((prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`));
  };
  const visit = (items: MenuNode[]): MenuNode[] => {
    const filtered: MenuNode[] = [];
    items.forEach((item) => {
      const children = item.children?.length ? visit(item.children) : [];
      if (belongs(item.path) || children.length > 0) {
        filtered.push({ ...item, children });
      }
    });
    return filtered;
  };
  return visit(nodes);
}

export function filterMenuTreeByWorkspace(
  nodes: MenuNode[],
  workspace?: Pick<ShellWorkspaceEntry, 'matchPaths'>,
): MenuNode[] {
  return filterMenuTreeByMatchPaths(nodes, workspace?.matchPaths);
}
