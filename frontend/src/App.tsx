import { Suspense, lazy, type ReactElement, useEffect, useRef, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ConfigProvider, Spin } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import { resolveArcoLocale } from './core/arco/arcoLocale';
import { hasAuthSession, useAuthStore } from './store/useAuthStore';
import { registeredModules } from './core/router/modules';
import { getRegisteredComponent } from './core/router/componentRegistry';
import RoutePermissionGuard from './core/router/RoutePermissionGuard';
import PlanFeatureGuard from './core/entitlements/PlanFeatureGuard';
import { ensureAuthUserInfo } from './core/auth/bootstrap';
import { scheduleHighFrequencyRouteWarmup } from './core/router/prefetch';
import {
  PageError,
  PageNotFound,
  RouteContentFallback,
  RouteErrorBoundary,
} from './components';
import {
  handleVerifySuccess,
  handleVerifyCancel,
} from './components/feedback/secondaryVerifyController';
import { findFirstNavigableMenuPath } from './modules/system/iam/menu/api';
import { useMenuStore } from './store/useMenuStore';
import { checkPermission } from './core/permission/checkPermission';
import { getShellHomePath, resolveDefaultAuthedPath } from './core/router/defaultPath';
import {
  collectShellWorkspaces,
  hasMenuPath,
  resolveAccessibleWorkspaces,
  resolveWorkspaceLandingPath,
} from './core/workspace/registry';

const BaseLayout = lazy(() => import('./core/layout/AppLayout'));
const LoginPage = lazy(() =>
  import('./modules/auth/login/components/Login').then((module) => ({
    default: module.LoginPageComponent,
  })),
);
const SecondaryVerifyModal = lazy(() =>
  import('./components/feedback/SecondaryVerifyModal').then((module) => ({
    default: module.SecondaryVerifyModal,
  })),
);

const AuthGuard = ({ children }: { children: ReactElement }) => {
  const token = useAuthStore((state) => state.token);
  if (!token && !hasAuthSession()) {
    return <Navigate to="/login" replace />;
  }
  return children;
};

const DefaultHomeRedirect = () => {
  const token = useAuthStore((state) => state.token);
  const userInfo = useAuthStore((state) => state.userInfo);
  const { menuTree, loading, loadError, fetchMenuTree } = useMenuStore();

  useEffect(() => {
    if (!token || menuTree.length > 0 || loading || loadError) {
      return;
    }
    void fetchMenuTree();
  }, [fetchMenuTree, loadError, loading, menuTree.length, token]);

  if (!userInfo) {
    return <RouteContentFallback />;
  }

  // Menu fetch failed and there is nothing cached: surface a retryable error
  // instead of silently redirecting to a possibly-forbidden default path.
  if (loadError && menuTree.length === 0) {
    return <PageError onRetry={() => void fetchMenuTree({ force: true })} />;
  }

  const fallbackMenuPath = findFirstNavigableMenuPath(menuTree);
  const hasDashboardPermission = Boolean(checkPermission(userInfo, 'platform:dashboard:view'));
  const accessibleWorkspaces = resolveAccessibleWorkspaces(collectShellWorkspaces(registeredModules), {
    isAdmin: Boolean(userInfo.roles?.includes('admin')),
    hasPerm: (permission) => Boolean(checkPermission(userInfo, permission)),
    hasMenuEntry: (path) => hasMenuPath(menuTree, path),
    isPathAccessible: () => true,
  });
  const targetPath =
    resolveWorkspaceLandingPath({
      accessibleWorkspaces,
      hasDashboardPermission,
      fallbackMenuPath,
    }) ?? resolveDefaultAuthedPath(hasDashboardPermission, fallbackMenuPath);

  if (
    loading &&
    menuTree.length === 0 &&
    targetPath === getShellHomePath() &&
    !userInfo.perms?.includes('platform:dashboard:view') &&
    !userInfo.roles?.includes('admin')
  ) {
    return <RouteContentFallback />;
  }

  return <Navigate to={targetPath} replace />;
};

function App() {
  const [verifyVisible, setVerifyVisible] = useState(false);
  const warmupTokenRef = useRef<string | null>(null);
  const token = useAuthStore((state) => state.token);
  const { menuTree, fetchMenuTree } = useMenuStore();
  const { i18n } = useTranslation();
  const arcoLocale = resolveArcoLocale(i18n.language);

  useEffect(() => {
    const showHandler = () => setVerifyVisible(true);
    globalThis.addEventListener('pantheon:show-verify-modal', showHandler);
    return () => globalThis.removeEventListener('pantheon:show-verify-modal', showHandler);
  }, []);

  useEffect(() => {
    if (!token) {
      warmupTokenRef.current = null;
      return;
    }
    if (warmupTokenRef.current === token) {
      return;
    }
    warmupTokenRef.current = token;

    let active = true;
    void Promise.all([
      ensureAuthUserInfo().catch(() => null),
      menuTree.length > 0 ? Promise.resolve(menuTree) : fetchMenuTree(),
    ]).then(([userInfo, resolvedMenuTree]) => {
      if (!active) {
        return;
      }
      scheduleHighFrequencyRouteWarmup(
        {
          userInfo,
          menuTree: resolvedMenuTree,
        },
        {
          excludePaths: [globalThis.location.pathname],
        },
      );
    });
    return () => {
      active = false;
    };
  }, [fetchMenuTree, menuTree, menuTree.length, token]);

  const handleSuccess = (token: string) => {
    setVerifyVisible(false);
    handleVerifySuccess(token);
  };

  const handleCancel = () => {
    setVerifyVisible(false);
    handleVerifyCancel();
  };

  const allRoutes = registeredModules.flatMap((m) => m.routes);

  return (
    <ConfigProvider locale={arcoLocale}>
      <Suspense fallback={<Spin loading />}>
        <RouteErrorBoundary>
          <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <AuthGuard>
                <BaseLayout />
              </AuthGuard>
            }
          >
            <Route index element={<DefaultHomeRedirect />} />
            {allRoutes.map((route) => {
              const Component = route.component || getRegisteredComponent(route.componentKey);
              if (!Component) return null;
              return (
                <Route
                  key={route.path}
                  path={route.path}
                  element={
                    <Suspense fallback={<RouteContentFallback />}>
                      <RoutePermissionGuard permission={route.pagePermission}>
                        <PlanFeatureGuard feature={route.feature}>
                          <Component />
                        </PlanFeatureGuard>
                      </RoutePermissionGuard>
                    </Suspense>
                  }
                />
              );
            })}
          </Route>
          <Route path="*" element={<PageNotFound />} />
        </Routes>
        {verifyVisible ? (
          <SecondaryVerifyModal
            visible={verifyVisible}
            onSuccess={handleSuccess}
            onCancel={handleCancel}
          />
        ) : null}
        </RouteErrorBoundary>
      </Suspense>
    </ConfigProvider>
  );
}

export default App;
