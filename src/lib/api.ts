import type {
  ApiEnvelope,
  HealthData,
  ProbeResult,
  ReadinessData,
} from '../types/waste.ts';

const rawBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
const rawApiPrefix = (import.meta.env.VITE_API_PREFIX ?? '/api/v1').trim().replace(/\/+$/, '');

/**
 * Resolved base URL for backend requests.
 * Empty string means relative paths routed through Vite's dev proxy to http://localhost:4000.
 */
export const API_BASE_URL = rawBaseUrl;
export const API_PREFIX = rawApiPrefix.startsWith('/') ? rawApiPrefix : `/${rawApiPrefix}`;
export const DISPLAY_BACKEND_TARGET =
  rawBaseUrl || 'Vite proxy -> http://localhost:4000';

function buildUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

export async function probeEndpoint<T = unknown>(
  path: string,
  options?: { method?: 'GET' | 'POST'; signal?: AbortSignal },
): Promise<ProbeResult<T>> {
  const url = buildUrl(path);
  const start = performance.now();
  const checkedAt = new Date().toISOString();

  try {
    const response = await fetch(url, {
      method: options?.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        'X-Request-Id': `fe-${crypto.randomUUID().slice(0, 8)}`,
      },
      signal: options?.signal,
    });

    const durationMs = Number((performance.now() - start).toFixed(1));
    const requestId = response.headers.get('x-request-id');

    let body: ApiEnvelope<T> | null = null;
    try {
      body = (await response.json()) as ApiEnvelope<T>;
    } catch {
      body = null;
    }

    return {
      url,
      ok: response.ok,
      status: response.status,
      durationMs,
      requestId,
      body,
      checkedAt,
    };
  } catch (error) {
    const durationMs = Number((performance.now() - start).toFixed(1));
    const message =
      error instanceof Error ? error.message : 'Unable to reach backend server';

    return {
      url,
      ok: false,
      status: 0,
      durationMs,
      requestId: null,
      body: null,
      networkError: message,
      checkedAt,
    };
  }
}

export function fetchHealth(signal?: AbortSignal): Promise<ProbeResult<HealthData>> {
  return probeEndpoint<HealthData>('/health', { signal });
}

export function fetchReadiness(
  signal?: AbortSignal,
): Promise<ProbeResult<ReadinessData>> {
  return probeEndpoint<ReadinessData>('/health/ready', { signal });
}
