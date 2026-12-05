import { useCallback, useMemo, useSyncExternalStore } from 'react';

export interface OpsContextState {
  businessScopeId?: number;
  clusterId?: number;
  namespace: string;
}

export interface OpsContextPatch {
  businessScopeId?: number;
  clusterId?: number;
  namespace?: string;
}

const STORAGE_KEY = 'pantheon.ops.context.v1';

const DEFAULT_STATE: OpsContextState = {
  businessScopeId: undefined,
  clusterId: undefined,
  namespace: '',
};

const listeners = new Set<() => void>();

function parsePositiveInt(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw > 0) {
    return raw;
  }
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw.trim());
    if (Number.isSafeInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return undefined;
}

function sanitizeNamespace(raw: unknown): string {
  if (typeof raw !== 'string') {
    return '';
  }
  return raw.trim().slice(0, 63);
}

function readPersistedState(): OpsContextState {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_STATE };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_STATE };
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_STATE };
    }
    return {
      businessScopeId: parsePositiveInt(parsed.businessScopeId),
      clusterId: parsePositiveInt(parsed.clusterId),
      namespace: sanitizeNamespace(parsed.namespace),
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function writePersistedState(state: OpsContextState): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota or privacy mode errors.
  }
}

let currentState: OpsContextState = readPersistedState();

function emitChange(): void {
  listeners.forEach((listener) => listener());
}

export function getOpsContextSnapshot(): OpsContextState {
  return currentState;
}

export const getOpsContext = getOpsContextSnapshot;
export const clearOpsContext = resetOpsContext;

export function subscribeOpsContext(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setOpsContext(patch: OpsContextPatch): OpsContextState {
  const nextBusinessScopeId =
    'businessScopeId' in patch ? parsePositiveInt(patch.businessScopeId) : currentState.businessScopeId;
  const nextClusterId =
    'clusterId' in patch ? parsePositiveInt(patch.clusterId) : currentState.clusterId;

  let nextNamespace = currentState.namespace;
  if ('namespace' in patch) {
    nextNamespace = sanitizeNamespace(patch.namespace);
  } else if ('clusterId' in patch && nextClusterId !== currentState.clusterId) {
    nextNamespace = '';
  }

  if (
    nextBusinessScopeId === currentState.businessScopeId &&
    nextClusterId === currentState.clusterId &&
    nextNamespace === currentState.namespace
  ) {
    return currentState;
  }

  currentState = {
    businessScopeId: nextBusinessScopeId,
    clusterId: nextClusterId,
    namespace: nextNamespace,
  };
  writePersistedState(currentState);
  emitChange();
  return currentState;
}

export function resetOpsContext(): OpsContextState {
  currentState = { ...DEFAULT_STATE };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage cleanup failures.
    }
  }
  emitChange();
  return currentState;
}

export function parseOpsContextFromQuery(search?: string): Partial<OpsContextState> {
  let rawSearch = '';
  if (search !== undefined) {
    rawSearch = search;
  } else if (typeof window !== 'undefined') {
    rawSearch = window.location.search;
  }
  if (!rawSearch) {
    return {};
  }
  const params = new URLSearchParams(rawSearch);
  const override: Partial<OpsContextState> = {};
  if (params.has('businessScopeId')) {
    const id = parsePositiveInt(params.get('businessScopeId'));
    if (id !== undefined) {
      override.businessScopeId = id;
    }
  }
  if (params.has('clusterId')) {
    const id = parsePositiveInt(params.get('clusterId'));
    if (id !== undefined) {
      override.clusterId = id;
    }
  }
  if (params.has('namespace')) {
    override.namespace = sanitizeNamespace(params.get('namespace'));
  }
  return override;
}

export function resolveOpsContext(
  stored: OpsContextState,
  search?: string,
): OpsContextState {
  const queryOverride = parseOpsContextFromQuery(search);
  return {
    businessScopeId:
      queryOverride.businessScopeId !== undefined
        ? queryOverride.businessScopeId
        : stored.businessScopeId,
    clusterId:
      queryOverride.clusterId !== undefined ? queryOverride.clusterId : stored.clusterId,
    namespace:
      queryOverride.namespace !== undefined ? queryOverride.namespace : stored.namespace,
  };
}

export interface UseOpsContextResult extends OpsContextState {
  context: OpsContextState;
  setBusinessScopeId: (businessScopeId: number | undefined) => void;
  setClusterId: (clusterId: number | undefined) => void;
  setNamespace: (namespace: string | undefined) => void;
  updateContext: (patch: OpsContextPatch) => void;
  resetContext: () => void;
  clear: () => void;
}

export function useOpsContext(options?: { search?: string }): UseOpsContextResult {
  const stored = useSyncExternalStore(
    subscribeOpsContext,
    getOpsContextSnapshot,
    () => DEFAULT_STATE,
  );
  const search = options?.search;
  const resolved = useMemo(() => resolveOpsContext(stored, search), [stored, search]);

  const setBusinessScopeId = useCallback((businessScopeId: number | undefined) => {
    setOpsContext({ businessScopeId });
  }, []);

  const setClusterId = useCallback((clusterId: number | undefined) => {
    setOpsContext({ clusterId });
  }, []);

  const setNamespace = useCallback((namespace: string | undefined) => {
    setOpsContext({ namespace: namespace ?? '' });
  }, []);

  const updateContext = useCallback((patch: OpsContextPatch) => {
    setOpsContext(patch);
  }, []);

  const resetContext = useCallback(() => {
    resetOpsContext();
  }, []);

  return {
    ...resolved,
    context: resolved,
    setBusinessScopeId,
    setClusterId,
    setNamespace,
    updateContext,
    resetContext,
    clear: resetContext,
  };
}
