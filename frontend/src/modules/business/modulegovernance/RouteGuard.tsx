import { useEffect, useState, type ReactElement } from 'react';
import { PageError, PageForbidden, RouteContentFallback } from '../../../components';
import { useAuthStore } from '../../../store/useAuthStore';
import { useMenuStore } from '../../../store/useMenuStore';
import { moduleHasVisibleMenu, resolveGovernanceModuleId } from './routeGuardState';

export function BusinessModuleRouteGuard({
  moduleId,
  children,
}: Readonly<{
  moduleId?: string;
  children?: ReactElement;
}>): ReactElement | null {
  const token = useAuthStore((state) => state.token);
  const menuTree = useMenuStore((state) => state.menuTree);
  const menuLoading = useMenuStore((state) => state.loading);
  const menuLoadError = useMenuStore((state) => state.loadError);
  const fetchMenuTree = useMenuStore((state) => state.fetchMenuTree);
  const activeModuleId = moduleId ?? resolveGovernanceModuleId(globalThis.location.pathname);
  const loadedKey = activeModuleId && token ? `${token}:${activeModuleId}` : null;
  const [resolvedKey, setResolvedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!loadedKey || menuTree.length > 0 || menuLoadError || menuLoading) {
      return undefined;
    }
    if (resolvedKey === loadedKey) {
      return undefined;
    }
    let active = true;
    // A successful empty menu tree still means "loaded": limited roles with no
    // visible menu must reach PageForbidden instead of the loading fallback.
    void fetchMenuTree().then(() => {
      if (active) {
        setResolvedKey(loadedKey);
      }
    });
    return () => {
      active = false;
    };
  }, [fetchMenuTree, loadedKey, menuLoadError, menuLoading, menuTree.length, resolvedKey]);

  if (!activeModuleId || !token) {
    return children ?? null;
  }

  if (menuTree.length === 0) {
    if (menuLoadError) {
      return <PageError onRetry={() => void fetchMenuTree({ force: true })} />;
    }
    if (resolvedKey !== loadedKey) {
      return <RouteContentFallback />;
    }
  }

  if (!moduleHasVisibleMenu(menuTree, activeModuleId)) {
    return <PageForbidden />;
  }

  return children ?? null;
}
