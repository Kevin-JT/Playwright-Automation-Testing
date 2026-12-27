import { expect, type Page } from '@playwright/test';
import { apiOrigin } from './env';

export interface ApiRequestRecord {
  method: string;
  pathname: string;
}

export interface ApiRequestMonitor {
  requests: ApiRequestRecord[];
}

export interface ApiRequestGuard {
  blockedRequests: ApiRequestRecord[];
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function monitorApiRequests(page: Page): ApiRequestMonitor {
  const requests: ApiRequestRecord[] = [];

  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.origin === apiOrigin) {
      requests.push({ method: request.method(), pathname: url.pathname });
    }
  });

  return { requests };
}

export async function installAuthApiGuard(page: Page): Promise<ApiRequestGuard> {
  const blockedRequests: ApiRequestRecord[] = [];

  await page.route(`${apiOrigin}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const record = { method: request.method(), pathname: url.pathname };
    const isMutation = !SAFE_METHODS.has(record.method);
    const isPostcodeLookup = url.pathname === '/postcode-lookup';

    if (isMutation || isPostcodeLookup) {
      blockedRequests.push(record);
      await route.abort();
      return;
    }

    await route.continue();
  });

  return { blockedRequests };
}

export function expectNoBlockedApiRequests(guard: ApiRequestGuard): void {
  expect(
    guard.blockedRequests,
    `Blocked API requests: ${JSON.stringify(guard.blockedRequests)}`,
  ).toHaveLength(0);
}

export function expectNoUnsafeApiRequests(monitor: ApiRequestMonitor): void {
  const unsafeRequests = monitor.requests.filter(
    (request) =>
      !SAFE_METHODS.has(request.method) || request.pathname === '/postcode-lookup',
  );

  expect(
    unsafeRequests,
    `Unsafe API requests: ${JSON.stringify(unsafeRequests)}`,
  ).toHaveLength(0);
}
