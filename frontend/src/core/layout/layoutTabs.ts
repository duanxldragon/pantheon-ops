import { getShellHomePath } from '../router/defaultPath';
import { OPENED_TABS_STORAGE_KEY } from '../shellState';

export interface OpenedPageTab {
  path: string;
  titleKey?: string;
  fallbackTitle: string;
  closable: boolean;
  pinned?: boolean;
}

export type TabActionKey =
  | 'refresh'
  | 'close'
  | 'closeOthers'
  | 'closeRight'
  | 'closeAll'
  | 'togglePin';

export function buildOpenedPageTab(
  path: string,
  fallbackTitle: string,
  options: Partial<OpenedPageTab> = {},
  homePath: string = getShellHomePath(),
): OpenedPageTab {
  return {
    path,
    titleKey: options.titleKey,
    fallbackTitle,
    closable: options.closable ?? path !== homePath,
    pinned: options.pinned ?? path === homePath,
  };
}

export function normalizeOpenedPageTab(
  item: OpenedPageTab,
  homePath: string = getShellHomePath(),
): OpenedPageTab {
  return {
    ...item,
    closable: item.path !== homePath && item.closable !== false,
    pinned: item.path === homePath || Boolean(item.pinned),
  };
}

export function normalizeOpenedTabs(
  tabs: OpenedPageTab[],
  homePath: string = getShellHomePath(),
): OpenedPageTab[] {
  return tabs.map((item) => normalizeOpenedPageTab(item, homePath));
}

export function orderOpenedTabs(
  tabs: OpenedPageTab[],
  homePath: string = getShellHomePath(),
): OpenedPageTab[] {
  const homeTabs = tabs.filter((item) => item.path === homePath);
  const pinnedTabs = tabs.filter((item) => item.path !== homePath && item.pinned);
  const regularTabs = tabs.filter((item) => item.path !== homePath && !item.pinned);
  return [...homeTabs, ...pinnedTabs, ...regularTabs];
}

export function limitOpenedTabs(
  tabs: OpenedPageTab[],
  homePath: string = getShellHomePath(),
): OpenedPageTab[] {
  const orderedTabs = orderOpenedTabs(tabs, homePath);
  const protectedTabs = orderedTabs.filter((item) => item.pinned);
  const regularTabs = orderedTabs.filter((item) => !item.pinned);
  const regularCapacity = 8 - protectedTabs.length;
  if (regularCapacity <= 0) {
    return protectedTabs;
  }
  return [...protectedTabs, ...regularTabs.slice(-regularCapacity)];
}

export function readOpenedTabs(homePath: string = getShellHomePath()): OpenedPageTab[] {
  try {
    const rawValue = globalThis.localStorage.getItem(OPENED_TABS_STORAGE_KEY);
    if (!rawValue) {
      return [];
    }
    const parsed = JSON.parse(rawValue) as OpenedPageTab[];
    if (!Array.isArray(parsed)) {
      return [];
    }
    return orderOpenedTabs(
      normalizeOpenedTabs(
        parsed.filter((item) => typeof item.path === 'string' && item.path.startsWith('/')),
        homePath,
      ),
      homePath,
    );
  } catch {
    return [];
  }
}

export function selectAccessibleTabs(
  tabs: OpenedPageTab[],
  isPathAccessible: (path: string) => boolean,
): OpenedPageTab[] {
  return tabs.filter((tab) => isPathAccessible(tab.path));
}

export function mergeOpenedTabsIntoState(
  currentTabs: OpenedPageTab[],
  nextTab: OpenedPageTab,
  homeTitle: string,
  homePath: string = getShellHomePath(),
  homeTitleKey = 'dashboard.title',
): OpenedPageTab[] {
  const existingIndex = currentTabs.findIndex((item) => item.path === nextTab.path);
  const mergedTabs =
    existingIndex >= 0
      ? currentTabs.map((item, index) =>
          index === existingIndex
            ? { ...item, ...nextTab, pinned: item.pinned || nextTab.pinned }
            : item,
        )
      : [...currentTabs, nextTab];
  const homeTab = buildOpenedPageTab(
    homePath,
    homeTitle,
    {
      titleKey: homeTitleKey,
      closable: false,
      pinned: true,
    },
    homePath,
  );
  const normalizedTabs = mergedTabs.some((item) => item.path === homePath)
    ? mergedTabs
    : [homeTab, ...mergedTabs];
  const limitedTabs = limitOpenedTabs(normalizeOpenedTabs(normalizedTabs, homePath), homePath);
  globalThis.localStorage.setItem(OPENED_TABS_STORAGE_KEY, JSON.stringify(limitedTabs));
  return limitedTabs;
}
