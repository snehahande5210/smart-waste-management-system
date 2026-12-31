import { API_BASE_URL, API_PREFIX } from './api.ts';
import type {
  ApiEnvelope,
  BinAlertRecord,
  BinAlertStatus,
  BinsSummary,
  BinStream,
  CreateBinPayload,
  SmartBinDetail,
  SmartBinRecord,
  SmartBinStatus,
  UpdateBinPayload,
} from '../types/waste.ts';

const BINS_BASE = `${API_BASE_URL}${API_PREFIX}/bins`;

export class BinsApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'BinsApiError';
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    token?: string | null;
    signal?: AbortSignal;
  },
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options?.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${BINS_BASE}${path}`, {
      method: options?.method ?? 'GET',
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options?.signal,
    });
  } catch (err) {
    throw new BinsApiError(
      0,
      'NETWORK_ERROR',
      err instanceof Error ? err.message : 'Unable to reach backend server',
    );
  }

  let payload: ApiEnvelope<T> | null = null;
  try {
    payload = (await response.json()) as ApiEnvelope<T>;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload || !payload.success) {
    const code = payload && !payload.success ? payload.error.code : 'REQUEST_FAILED';
    const message =
      payload && !payload.success
        ? payload.error.message
        : `Request failed with HTTP ${response.status}`;
    throw new BinsApiError(response.status, code, message);
  }

  return payload.data;
}

export function fetchSmartBins(
  params?: {
    search?: string;
    status?: 'All' | SmartBinStatus;
    zone?: string;
    stream?: 'All' | BinStream;
  },
  signal?: AbortSignal,
): Promise<{ bins: SmartBinRecord[]; summary: BinsSummary }> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.status && params.status !== 'All') qs.set('status', params.status);
  if (params?.zone && params.zone !== 'All') qs.set('zone', params.zone);
  if (params?.stream && params.stream !== 'All') qs.set('stream', params.stream);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestJson(suffix, { signal });
}

export function fetchBinDetail(
  binId: number,
  signal?: AbortSignal,
): Promise<{ bin: SmartBinDetail }> {
  return requestJson(`/${binId}`, { signal });
}

export function fetchBinAlerts(
  params?: { status?: 'all' | BinAlertStatus; binId?: number },
  signal?: AbortSignal,
): Promise<{ alerts: BinAlertRecord[] }> {
  const qs = new URLSearchParams();
  if (params?.status && params.status !== 'all') qs.set('status', params.status);
  if (params?.binId) qs.set('binId', String(params.binId));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestJson(`/alerts${suffix}`, { signal });
}

export function createSmartBin(
  token: string,
  payload: CreateBinPayload,
): Promise<{ bin: SmartBinRecord; sensorKey: string }> {
  return requestJson('', { method: 'POST', token, body: payload });
}

export function updateSmartBin(
  token: string,
  binId: number,
  patch: UpdateBinPayload,
): Promise<{ bin: SmartBinRecord }> {
  return requestJson(`/${binId}`, { method: 'PATCH', token, body: patch });
}

export function rotateBinSensorKey(
  token: string,
  binId: number,
): Promise<{ binCode: string; sensorKey: string }> {
  return requestJson(`/${binId}/rotate-key`, { method: 'POST', token });
}

export function deleteSmartBin(
  token: string,
  binId: number,
): Promise<{ deleted: true; binId: number }> {
  return requestJson(`/${binId}`, { method: 'DELETE', token });
}

export function recordBinTelemetry(
  token: string,
  binId: number,
  payload: {
    fillPercent: number;
    batteryPercent: number;
    temperatureC?: number | null;
    online?: boolean;
  },
): Promise<{ bin: SmartBinDetail }> {
  return requestJson(`/${binId}/telemetry`, { method: 'POST', token, body: payload });
}

export function markBinEmptied(
  token: string,
  binId: number,
): Promise<{ bin: SmartBinDetail }> {
  return requestJson(`/${binId}/empty`, { method: 'POST', token });
}

export function acknowledgeBinAlert(
  token: string,
  alertId: number,
): Promise<{ alert: BinAlertRecord }> {
  return requestJson(`/alerts/${alertId}/acknowledge`, { method: 'PATCH', token });
}

export function resolveBinAlert(
  token: string,
  alertId: number,
): Promise<{ alert: BinAlertRecord }> {
  return requestJson(`/alerts/${alertId}/resolve`, { method: 'PATCH', token });
}

export function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Never';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}
