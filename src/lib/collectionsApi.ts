import { API_BASE_URL, API_PREFIX } from './api.ts';
import type {
  AdminPickupDetail,
  AdminPickupRecord,
  ApiEnvelope,
  CitizenPickupSummary,
  CreateHouseholdPayload,
  HouseholdRecord,
  PickupStatus,
  PickupWasteType,
  QrLookupResponse,
  WorkerRecord,
} from '../types/waste.ts';

const COLLECTIONS_BASE = `${API_BASE_URL}${API_PREFIX}/collections`;
const ADMIN_TOKEN_STORAGE_KEY = 'sw_admin_session_token';
const CITIZEN_SESSION_PREFIX = 'sw_citizen_pickup_';

export class CollectionsApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'CollectionsApiError';
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    adminToken?: string | null;
    trackingToken?: string | null;
    signal?: AbortSignal;
  },
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options?.adminToken) {
    headers.Authorization = `Bearer ${options.adminToken}`;
  }
  if (options?.trackingToken) {
    headers['X-Tracking-Token'] = options.trackingToken;
  }

  let response: Response;
  try {
    response = await fetch(`${COLLECTIONS_BASE}${path}`, {
      method: options?.method ?? 'GET',
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options?.signal,
    });
  } catch (err) {
    throw new CollectionsApiError(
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
    throw new CollectionsApiError(response.status, code, message);
  }

  return payload.data;
}

// ---- Storage helpers ----

export function getStoredAdminToken(): string | null {
  try {
    return window.sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredAdminToken(token: string | null): void {
  try {
    if (token) {
      window.sessionStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage unavailability (e.g., strict private mode)
  }
}

export interface StoredCitizenPickupSession {
  pickupId: number;
  trackingToken: string;
}

export function getStoredCitizenSession(qrToken: string): StoredCitizenPickupSession | null {
  try {
    const raw = window.sessionStorage.getItem(`${CITIZEN_SESSION_PREFIX}${qrToken}`);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<StoredCitizenPickupSession>;
    if (typeof parsed.pickupId === 'number' && typeof parsed.trackingToken === 'string') {
      return { pickupId: parsed.pickupId, trackingToken: parsed.trackingToken };
    }
    return null;
  } catch {
    return null;
  }
}

export function setStoredCitizenSession(
  qrToken: string,
  session: StoredCitizenPickupSession | null,
): void {
  try {
    if (session) {
      window.sessionStorage.setItem(
        `${CITIZEN_SESSION_PREFIX}${qrToken}`,
        JSON.stringify(session),
      );
    } else {
      window.sessionStorage.removeItem(`${CITIZEN_SESSION_PREFIX}${qrToken}`);
    }
  } catch {
    // Ignore storage errors
  }
}

export function buildHouseholdQrUrl(
  baseUrl: string,
  household: Pick<HouseholdRecord, 'householdCode' | 'binCode' | 'qrToken'>,
): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '') || window.location.origin;
  const params = new URLSearchParams({
    view: 'citizen',
    hh: household.householdCode,
    bin: household.binCode,
    qr: household.qrToken,
  });
  return `${cleanBase}/?${params.toString()}`;
}

// ---- Admin Session API ----

export function createAdminSession(accessKey: string): Promise<{ token: string; expiresAt: string }> {
  return requestJson('/admin/session', {
    method: 'POST',
    body: { accessKey },
  });
}

export function verifyAdminSession(adminToken: string): Promise<{ authenticated: true; expiresAt: string }> {
  return requestJson('/admin/session', { adminToken });
}

export function deleteAdminSession(adminToken: string): Promise<{ authenticated: false }> {
  return requestJson('/admin/session', { method: 'DELETE', adminToken });
}

// ---- Public / Citizen QR API ----

export function lookupHouseholdByQr(qrToken: string, signal?: AbortSignal): Promise<QrLookupResponse> {
  return requestJson(`/qr/${encodeURIComponent(qrToken)}`, { signal });
}

export function createPickupRequestFromQr(
  qrToken: string,
  payload: { wasteType: PickupWasteType; notes?: string },
): Promise<{ pickup: CitizenPickupSummary; trackingToken: string }> {
  return requestJson(`/qr/${encodeURIComponent(qrToken)}/pickup`, {
    method: 'POST',
    body: payload,
  });
}

export function fetchCitizenPickupStatus(
  pickupId: number,
  trackingToken: string,
  signal?: AbortSignal,
): Promise<{ pickup: CitizenPickupSummary }> {
  return requestJson(`/pickups/${pickupId}/status`, { trackingToken, signal });
}

export function sendCitizenLocation(
  pickupId: number,
  trackingToken: string,
  payload: {
    consentGranted: true;
    latitude: number;
    longitude: number;
    accuracyMeters?: number | null;
  },
): Promise<{ pickup: CitizenPickupSummary }> {
  return requestJson(`/pickups/${pickupId}/location`, {
    method: 'POST',
    trackingToken,
    body: payload,
  });
}

export function stopCitizenLocation(
  pickupId: number,
  trackingToken: string,
): Promise<{ pickup: CitizenPickupSummary }> {
  return requestJson(`/pickups/${pickupId}/location/stop`, {
    method: 'POST',
    trackingToken,
  });
}

// ---- Protected Admin API ----

export function fetchHouseholds(adminToken: string, signal?: AbortSignal): Promise<{ households: HouseholdRecord[] }> {
  return requestJson('/households', { adminToken, signal });
}

export function registerHousehold(
  adminToken: string,
  payload: CreateHouseholdPayload,
): Promise<{ household: HouseholdRecord }> {
  return requestJson('/households', {
    method: 'POST',
    adminToken,
    body: payload,
  });
}

export function fetchWorkers(adminToken: string, signal?: AbortSignal): Promise<{ workers: WorkerRecord[] }> {
  return requestJson('/workers', { adminToken, signal });
}

export function fetchAdminPickups(
  adminToken: string,
  status?: PickupStatus | 'all',
  signal?: AbortSignal,
): Promise<{ pickups: AdminPickupRecord[] }> {
  const query = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
  return requestJson(`/pickups${query}`, { adminToken, signal });
}

export function fetchAdminPickupDetail(
  adminToken: string,
  pickupId: number,
  signal?: AbortSignal,
): Promise<{ pickup: AdminPickupDetail }> {
  return requestJson(`/pickups/${pickupId}`, { adminToken, signal });
}

export function assignPickupWorker(
  adminToken: string,
  pickupId: number,
  workerId: number,
): Promise<{ pickup: AdminPickupRecord }> {
  return requestJson(`/pickups/${pickupId}/assign`, {
    method: 'PATCH',
    adminToken,
    body: { workerId },
  });
}

export function updatePickupStatus(
  adminToken: string,
  pickupId: number,
  status: PickupStatus,
): Promise<{ pickup: AdminPickupRecord }> {
  return requestJson(`/pickups/${pickupId}/status`, {
    method: 'PATCH',
    adminToken,
    body: { status },
  });
}
