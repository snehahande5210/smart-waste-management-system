import { moduleBaseUrl, requestApiJson } from './request.ts';
import type {
  CreateBatchPayload,
  RecyclingBatchRecord,
  RecyclingBatchStatus,
  RecyclingListFilters,
  RecyclingSummary,
  UpdateBatchPayload,
} from '../types/waste.ts';

const RECYCLING_BASE = moduleBaseUrl('/recycling');

export function fetchRecyclingOverview(
  filters?: RecyclingListFilters,
  signal?: AbortSignal,
): Promise<{ batches: RecyclingBatchRecord[]; summary: RecyclingSummary }> {
  const qs = new URLSearchParams();
  if (filters?.search?.trim()) qs.set('search', filters.search.trim());
  if (filters?.status && filters.status !== 'All') qs.set('status', filters.status);
  if (filters?.material && filters.material !== 'All') qs.set('material', filters.material);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestApiJson(RECYCLING_BASE, suffix, { signal });
}

export function fetchRecyclingSummary(
  signal?: AbortSignal,
): Promise<{ summary: RecyclingSummary }> {
  return requestApiJson(RECYCLING_BASE, '/summary', { signal });
}

export function createRecyclingBatch(
  token: string,
  payload: CreateBatchPayload,
): Promise<{ batch: RecyclingBatchRecord }> {
  return requestApiJson(RECYCLING_BASE, '', { method: 'POST', token, body: payload });
}

export function updateRecyclingBatch(
  token: string,
  batchId: number,
  patch: UpdateBatchPayload,
): Promise<{ batch: RecyclingBatchRecord }> {
  return requestApiJson(RECYCLING_BASE, `/${batchId}`, { method: 'PATCH', token, body: patch });
}

export function verifyRecyclingBatch(
  token: string,
  batchId: number,
  weightKg?: number | null,
): Promise<{ batch: RecyclingBatchRecord }> {
  return requestApiJson(RECYCLING_BASE, `/${batchId}/verify`, {
    method: 'PATCH',
    token,
    body: weightKg != null ? { weightKg } : {},
  });
}

export function processRecyclingBatch(
  token: string,
  batchId: number,
): Promise<{ batch: RecyclingBatchRecord }> {
  return requestApiJson(RECYCLING_BASE, `/${batchId}/process`, { method: 'PATCH', token });
}

export function deleteRecyclingBatch(
  token: string,
  batchId: number,
): Promise<{ deleted: true; batchId: number }> {
  return requestApiJson(RECYCLING_BASE, `/${batchId}`, { method: 'DELETE', token });
}

export function recyclingStatusTone(
  status: RecyclingBatchStatus,
): 'success' | 'info' | 'warn' {
  return status === 'Processed' ? 'success' : status === 'Verified' ? 'info' : 'warn';
}
