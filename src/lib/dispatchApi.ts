import { moduleBaseUrl, requestApiJson } from './request.ts';
import type {
  CreateRoutePayload,
  DispatchListFilters,
  DispatchRouteDetail,
  DispatchRouteRecord,
  DispatchRouteStatus,
  DispatchSummary,
  UpdateRoutePayload,
} from '../types/waste.ts';

const DISPATCH_BASE = moduleBaseUrl('/dispatch');

export function fetchDispatchOverview(
  filters?: DispatchListFilters,
  signal?: AbortSignal,
): Promise<{ routes: DispatchRouteRecord[]; summary: DispatchSummary }> {
  const qs = new URLSearchParams();
  if (filters?.search?.trim()) qs.set('search', filters.search.trim());
  if (filters?.status && filters.status !== 'All') qs.set('status', filters.status);
  if (filters?.zone && filters.zone.trim() && filters.zone !== 'All') {
    qs.set('zone', filters.zone.trim());
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestApiJson(DISPATCH_BASE, suffix, { signal });
}

export function fetchDispatchSummary(
  signal?: AbortSignal,
): Promise<{ summary: DispatchSummary }> {
  return requestApiJson(DISPATCH_BASE, '/summary', { signal });
}

export function fetchDispatchRouteDetail(
  routeId: number,
  signal?: AbortSignal,
): Promise<{ route: DispatchRouteDetail }> {
  return requestApiJson(DISPATCH_BASE, `/${routeId}`, { signal });
}

export function createDispatchRoute(
  token: string,
  payload: CreateRoutePayload,
): Promise<{ route: DispatchRouteDetail }> {
  return requestApiJson(DISPATCH_BASE, '', { method: 'POST', token, body: payload });
}

export function updateDispatchRoute(
  token: string,
  routeId: number,
  patch: UpdateRoutePayload,
): Promise<{ route: DispatchRouteDetail }> {
  return requestApiJson(DISPATCH_BASE, `/${routeId}`, { method: 'PATCH', token, body: patch });
}

export function addDispatchStop(
  token: string,
  routeId: number,
  target: { binId?: number; householdId?: number },
): Promise<{ route: DispatchRouteDetail }> {
  return requestApiJson(DISPATCH_BASE, `/${routeId}/stops`, {
    method: 'POST',
    token,
    body: target.binId
      ? { binId: target.binId }
      : target.householdId
        ? { householdId: target.householdId }
        : {},
  });
}

export function startDispatchRoute(
  token: string,
  routeId: number,
): Promise<{ route: DispatchRouteDetail }> {
  return requestApiJson(DISPATCH_BASE, `/${routeId}/start`, { method: 'POST', token });
}

export function completeDispatchRoute(
  token: string,
  routeId: number,
): Promise<{ route: DispatchRouteDetail }> {
  return requestApiJson(DISPATCH_BASE, `/${routeId}/complete`, { method: 'POST', token });
}

export function cancelDispatchRoute(
  token: string,
  routeId: number,
): Promise<{ route: DispatchRouteDetail }> {
  return requestApiJson(DISPATCH_BASE, `/${routeId}/cancel`, { method: 'POST', token });
}

export function settleDispatchStop(
  token: string,
  routeId: number,
  stopId: number,
  action: 'complete' | 'skip',
): Promise<{ route: DispatchRouteDetail }> {
  return requestApiJson(DISPATCH_BASE, `/${routeId}/stops/${stopId}/${action}`, {
    method: 'POST',
    token,
  });
}

export function deleteDispatchRoute(
  token: string,
  routeId: number,
): Promise<{ deleted: true; routeId: number }> {
  return requestApiJson(DISPATCH_BASE, `/${routeId}`, { method: 'DELETE', token });
}

export function dispatchStatusTone(
  status: DispatchRouteStatus,
): 'success' | 'info' | 'neutral' | 'warn' {
  switch (status) {
    case 'Completed':
      return 'success';
    case 'En Route':
      return 'info';
    case 'Scheduled':
      return 'warn';
    default:
      return 'neutral';
  }
}
