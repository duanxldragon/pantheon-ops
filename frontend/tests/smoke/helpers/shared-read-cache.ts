import type { Page } from '@playwright/test';

export type CachedReadResponse = {
  status: number;
  contentType: string;
  body: string;
  headers?: Record<string, string>;
};

type SharedReadCacheOptions = {
  routePattern?: string;
  shouldHandleRequest?: (request: { method: string; url: URL }) => boolean;
};

export function buildSharedReadCacheKey(url: string) {
  const parsed = new URL(url);
  const nextParams = new URLSearchParams();
  Array.from(parsed.searchParams.entries())
    .sort(([leftKey, leftValue], [rightKey, rightValue]) => {
      if (leftKey === rightKey) {
        return leftValue.localeCompare(rightValue);
      }
      return leftKey.localeCompare(rightKey);
    })
    .forEach(([key, value]) => nextParams.append(key, value));
  const search = nextParams.toString();
  return search ? `${parsed.pathname}?${search}` : parsed.pathname;
}

export function shouldCacheSharedReadResponse(method: string, status: number) {
  return method === 'GET' && status >= 200 && status < 300;
}

export async function installSharedPageReadCache(
  page: Page,
  cache: Map<string, CachedReadResponse> = new Map<string, CachedReadResponse>(),
  options: SharedReadCacheOptions = {},
) {
  const routePattern = options.routePattern ?? '**/api/v1/**';
  const shouldHandleRequest = options.shouldHandleRequest
    ?? ((request: { method: string; url: URL }) => request.method === 'GET');
  // Concurrent reads for the same key (for example two components mounting at
  // once, or a navigation racing a refetch) must share one provider fetch.
  // Fetching twice lets one response be disposed underneath the other reader.
  const inflight = new Map<string, Promise<CachedReadResponse>>();

  await page.route(routePattern, async (route) => {
    const request = route.request();
    const requestUrl = new URL(request.url());
    if (!shouldHandleRequest({ method: request.method(), url: requestUrl })) {
      await route.fallback();
      return;
    }

    const cacheKey = buildSharedReadCacheKey(requestUrl.toString());
    const cached = cache.get(cacheKey);
    if (cached) {
      await route.fulfill(cached);
      return;
    }

    let pending = inflight.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        const response = await route.fetch();
        const body = await response.text();
        const csrfToken = response.headers()['x-csrf-token'];
        return {
          status: response.status(),
          contentType: response.headers()['content-type'] || 'application/json',
          body,
          headers: csrfToken ? { 'x-csrf-token': csrfToken } : undefined,
        };
      })();
      inflight.set(cacheKey, pending);
      pending.finally(() => inflight.delete(cacheKey)).catch(() => {});
    }

    let cachedResponse: CachedReadResponse;
    try {
      cachedResponse = await pending;
    } catch {
      await route.abort().catch(() => {});
      return;
    }

    if (shouldCacheSharedReadResponse(request.method(), cachedResponse.status)) {
      cache.set(cacheKey, cachedResponse);
    }

    await route.fulfill(cachedResponse);
  });

  return cache;
}
