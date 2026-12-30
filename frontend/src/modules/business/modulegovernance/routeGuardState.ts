interface MenuTreeNode {
  path?: string;
  children?: MenuTreeNode[];
}

// Maps frontend business module route prefixes to backend module catalog IDs.
const ROUTE_MODULE_PREFIXES: Array<[string, string]> = [
  ['business/cmdb', 'business.cmdb'],
  ['business/business-scope', 'business.bizscope'],
  ['business/service-catalog', 'business.applications'],
  ['business/deploy', 'business.deploy'],
  ['business/filedist', 'business.filedist'],
  ['business/k8s', 'business.k8s'],
  ['business/cicd', 'business.cicd'],
  ['business/observability', 'business.observability'],
];

function stripLeadingSlashes(value: string): string {
  let index = 0;
  while (index < value.length && value[index] === '/') {
    index += 1;
  }
  return value.slice(index);
}

function stripTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') {
    end -= 1;
  }
  return value.slice(0, end);
}

function normalizeRoutePath(rawPath: string): string {
  return stripTrailingSlashes(stripLeadingSlashes(rawPath));
}

/** Resolve the module catalog ID for a frontend route path, when it belongs to one. */
export function resolveGovernanceModuleId(routePath: string): string | undefined {
  const normalized = normalizeRoutePath(routePath);
  for (const [prefix, moduleId] of ROUTE_MODULE_PREFIXES) {
    if (
      normalized === prefix ||
      normalized.startsWith(`${prefix}/`) ||
      normalized.includes(`/${prefix}/`)
    ) {
      return moduleId;
    }
  }
  return undefined;
}

function collectMenuPaths(nodes: MenuTreeNode[], out: string[] = []): string[] {
  for (const node of nodes) {
    if (typeof node.path === 'string' && node.path.trim() !== '') {
      out.push(`/${normalizeRoutePath(node.path)}`);
    }
    if (Array.isArray(node.children)) {
      collectMenuPaths(node.children, out);
    }
  }
  return out;
}

/**
 * A module is disabled in the current process when its startup plan excluded
 * it: backend hides every seeded menu row for that module, so no visible menu
 * path exists under the module's route prefix. Re-enabling after restart
 * re-seeds the menu rows and restores this check without deleting data.
 */
export function moduleHasVisibleMenu(menuTree: MenuTreeNode[], moduleId: string): boolean {
  const mapping = ROUTE_MODULE_PREFIXES.find(([, id]) => id === moduleId);
  if (!mapping) {
    return true;
  }
  const prefix = `/${mapping[0]}`;
  return collectMenuPaths(menuTree).some(
    (menuPath) => menuPath === prefix || menuPath.startsWith(`${prefix}/`),
  );
}
