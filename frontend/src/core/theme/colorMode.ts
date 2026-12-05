import { useCallback, useEffect, useState } from 'react';

export type PantheonColorMode = 'light' | 'dark' | 'system';
export type ResolvedPantheonColorMode = 'light' | 'dark';

const PANTHEON_COLOR_MODE_STORAGE_KEY = 'pantheon_color_mode';
const PANTHEON_COLOR_MODE_EVENT = 'pantheon-color-mode-change';
const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)';

const colorModes = new Set<PantheonColorMode>(['light', 'dark', 'system']);

let systemMediaListenerAttached = false;

export function normalizeColorMode(value?: string | null): PantheonColorMode {
  return value && colorModes.has(value as PantheonColorMode)
    ? (value as PantheonColorMode)
    : 'light';
}

function readStoredColorMode(): PantheonColorMode | null {
  if (globalThis.document === undefined) {
    return null;
  }
  const storedValue = globalThis.localStorage.getItem(PANTHEON_COLOR_MODE_STORAGE_KEY);
  return storedValue && colorModes.has(storedValue as PantheonColorMode)
    ? (storedValue as PantheonColorMode)
    : null;
}

export function readSystemColorMode(): ResolvedPantheonColorMode {
  if (globalThis.matchMedia === undefined) {
    return 'light';
  }
  return globalThis.matchMedia(DARK_MEDIA_QUERY).matches ? 'dark' : 'light';
}

export function resolveEffectiveColorMode(mode: PantheonColorMode): ResolvedPantheonColorMode {
  return mode === 'system' ? readSystemColorMode() : mode;
}

/** Stored preference wins; otherwise fall back to the OS-level preference. */
export function getStoredColorMode(): PantheonColorMode {
  return readStoredColorMode() ?? readSystemColorMode();
}

function applyResolvedAttributes(effective: ResolvedPantheonColorMode) {
  if (globalThis.document === undefined) {
    return;
  }
  document.documentElement.dataset.colorMode = effective;
  if (document.body) {
    document.body.setAttribute('arco-theme', effective);
  }
}

function ensureSystemColorModeListener() {
  if (systemMediaListenerAttached || globalThis.matchMedia === undefined) {
    return;
  }
  const mediaQuery = globalThis.matchMedia(DARK_MEDIA_QUERY);
  if (typeof mediaQuery.addEventListener !== 'function') {
    return;
  }
  mediaQuery.addEventListener('change', () => {
    const stored = readStoredColorMode();
    if (stored === null || stored === 'system') {
      const effective = readSystemColorMode();
      applyResolvedAttributes(effective);
      globalThis.dispatchEvent(
        new CustomEvent<PantheonColorMode>(PANTHEON_COLOR_MODE_EVENT, {
          detail: stored ?? effective,
        }),
      );
    }
  });
  systemMediaListenerAttached = true;
}

/**
 * Applies the color mode to the root attributes. Two attributes are set so that
 * both the Pantheon token layer (`data-color-mode`) and Arco's built-in dark
 * theme (`body[arco-theme]`) flip together — otherwise Arco components would
 * stay light while custom surfaces go dark.
 */
export function applyColorMode(mode: PantheonColorMode, persist = true) {
  if (globalThis.document === undefined) {
    return;
  }

  const normalized = normalizeColorMode(mode);
  const effective = resolveEffectiveColorMode(normalized);
  applyResolvedAttributes(effective);
  if (persist) {
    globalThis.localStorage.setItem(PANTHEON_COLOR_MODE_STORAGE_KEY, normalized);
  }
  globalThis.dispatchEvent(
    new CustomEvent<PantheonColorMode>(PANTHEON_COLOR_MODE_EVENT, { detail: normalized }),
  );
}

export function initializePantheonColorMode() {
  ensureSystemColorModeListener();
  const mode = getStoredColorMode();
  // Do not persist here: an unstored system preference should stay reactive.
  applyColorMode(mode, readStoredColorMode() !== null);
  return mode;
}

export function usePantheonColorMode() {
  const [mode, setMode] = useState<PantheonColorMode>(() => getStoredColorMode());
  const [systemMode, setSystemMode] = useState<ResolvedPantheonColorMode>(() =>
    readSystemColorMode(),
  );

  useEffect(() => {
    ensureSystemColorModeListener();
    const handleColorModeChange = (event: Event) => {
      const nextMode = (event as CustomEvent<PantheonColorMode>).detail;
      setMode(normalizeColorMode(nextMode));
      setSystemMode(readSystemColorMode());
    };
    globalThis.addEventListener(PANTHEON_COLOR_MODE_EVENT, handleColorModeChange);

    let mediaQuery: MediaQueryList | undefined;
    const handleMediaChange = () => {
      setSystemMode(readSystemColorMode());
      const stored = readStoredColorMode();
      if (stored === null || stored === 'system') {
        applyResolvedAttributes(readSystemColorMode());
      }
    };
    if (globalThis.matchMedia !== undefined) {
      mediaQuery = globalThis.matchMedia(DARK_MEDIA_QUERY);
      mediaQuery.addEventListener?.('change', handleMediaChange);
    }

    return () => {
      globalThis.removeEventListener(PANTHEON_COLOR_MODE_EVENT, handleColorModeChange);
      mediaQuery?.removeEventListener?.('change', handleMediaChange);
    };
  }, []);

  const resolvedColorMode: ResolvedPantheonColorMode = mode === 'system' ? systemMode : mode;

  const setColorMode = useCallback((nextMode: PantheonColorMode) => {
    const normalized = normalizeColorMode(nextMode);
    setMode(normalized);
    applyColorMode(normalized);
  }, []);

  const toggleColorMode = useCallback(() => {
    setMode((current) => {
      const effective = resolveEffectiveColorMode(current);
      const next: PantheonColorMode = effective === 'dark' ? 'light' : 'dark';
      applyColorMode(next);
      return next;
    });
  }, []);

  return { colorMode: mode, resolvedColorMode, setColorMode, toggleColorMode };
}
