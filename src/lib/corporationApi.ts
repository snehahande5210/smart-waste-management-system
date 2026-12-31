import { API_BASE_URL, API_PREFIX } from './api.ts';
import type {
  ApiEnvelope,
  CorporationAssignmentsDirectory,
  CorporationDashboard,
  CorporationTask,
  CorporationWardOperations,
  CorporationWorker,
  MunicipalCorporationRecord,
} from '../types/waste.ts';

const BASE = `${API_BASE_URL}${API_PREFIX}/corporation`;

async function request<T>(
  path: string,
  token: string,
  options: { method?: 'GET' | 'POST' | 'PATCH' | 'PUT'; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });
  const payload = await response.json() as ApiEnvelope<T>;
  if (!response.ok || !payload.success) {
    throw new Error(payload && !payload.success ? payload.error.message : `Request failed (${response.status})`);
  }
  return payload.data;
}

export function fetchCorporationDashboard(token: string, signal?: AbortSignal) {
  return request<{ dashboard: CorporationDashboard }>('/dashboard', token, { signal });
}

export function updateCorporationAuthority(
  token: string,
  input: {
    corporationName: string;
    authorityHeadName: string;
    authorityHeadTitle: string;
    contactPhone: string;
    contactEmail: string;
    headquartersAddress: string;
  },
) {
  return request<{ corporation: MunicipalCorporationRecord }>('/authority', token, {
    method: 'PATCH',
    body: input,
  });
}

export function fetchWardOperations(token: string, wardId?: number, signal?: AbortSignal) {
  const query = wardId ? `?wardId=${wardId}` : '';
  return request<CorporationWardOperations>(`/ward-operations${query}`, token, { signal });
}

export function fetchCorporationAssignments(token: string, signal?: AbortSignal) {
  return request<CorporationAssignmentsDirectory>('/assignments', token, { signal });
}

export function assignWardOfficer(token: string, userId: number, wardId: number) {
  return request<CorporationAssignmentsDirectory>(`/ward-assignments/${userId}`, token, {
    method: 'PUT',
    body: { wardId },
  });
}

export function linkWorkerAccount(token: string, userId: number, workerId: number) {
  return request<CorporationAssignmentsDirectory>(`/worker-links/${userId}`, token, {
    method: 'PUT',
    body: { workerId },
  });
}

export function fetchCorporationWorkers(token: string, signal?: AbortSignal) {
  return request<{ workers: CorporationWorker[] }>('/assignable-workers', token, { signal });
}

export function assignCorporationTask(token: string, pickupId: number, workerId: number) {
  return request<{ task: CorporationTask }>('/assign-task', token, {
    method: 'POST',
    body: { pickupId, workerId },
  });
}

export function updateCorporationTaskStatus(token: string, pickupId: number, status: 'accepted' | 'completed' | 'cancelled') {
  return request<{ task: CorporationTask }>(`/my-tasks/${pickupId}/status`, token, {
    method: 'PATCH',
    body: { status },
  });
}
