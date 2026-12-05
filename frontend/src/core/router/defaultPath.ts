export const DEFAULT_HOME_PATH = '/dashboard';

let configuredHomePath = DEFAULT_HOME_PATH;

function normalizeHomePath(path?: string | null): string {
  const trimmed = path?.trim();
  if (!trimmed?.startsWith('/')) {
    return DEFAULT_HOME_PATH;
  }
  return trimmed;
}

export function getShellHomePath(): string {
  return configuredHomePath;
}

export function setShellHomePath(path?: string | null): string {
  configuredHomePath = normalizeHomePath(path);
  return configuredHomePath;
}

/**
 * Resolve the landing path after login / for the authenticated index route.
 * Shared by the app-level DefaultHomeRedirect and the login page so the
 * two never drift.
 */
export function resolveDefaultAuthedPath(
  hasDashboardPermission: boolean,
  fallbackMenuPath: string | null,
  homePath: string = getShellHomePath(),
) {
  const resolvedHome = normalizeHomePath(homePath);
  if (hasDashboardPermission) {
    return resolvedHome;
  }
  if (fallbackMenuPath) {
    return fallbackMenuPath;
  }
  return resolvedHome;
}
