import { API_BASE_URL, API_PREFIX } from './api.ts';
import type {
  ApiEnvelope,
  AssignableStaffMember,
  ComplaintsListFilters,
  ComplaintsSummary,
  ComplaintSeverity,
  ComplaintTicketStatus,
  PublicComplaintDetail,
  StaffComplaintDetail,
  StaffComplaintRecord,
  ComplaintTicketRecord,
  SubmitComplaintPayload,
  TriageComplaintPayload,
} from '../types/waste.ts';

const COMPLAINTS_BASE = `${API_BASE_URL}${API_PREFIX}/complaints`;

export class ComplaintsApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ComplaintsApiError';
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
    response = await fetch(`${COMPLAINTS_BASE}${path}`, {
      method: options?.method ?? 'GET',
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options?.signal,
    });
  } catch (err) {
    throw new ComplaintsApiError(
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
    throw new ComplaintsApiError(response.status, code, message);
  }

  return payload.data;
}

/** Public Control Center payload: status counts plus recent non-PII tickets. */
export function fetchComplaintsOverview(
  signal?: AbortSignal,
): Promise<{ summary: ComplaintsSummary; recent: ComplaintTicketRecord[] }> {
  return requestJson('/summary', { signal });
}

/** Public ticket tracker used by citizens; returns no contact information. */
export function trackComplaintTicket(
  ticketNo: string,
  signal?: AbortSignal,
): Promise<{ ticket: PublicComplaintDetail }> {
  return requestJson(`/track/${encodeURIComponent(ticketNo.trim().toUpperCase())}`, { signal });
}

/** Anonymous or authenticated citizen complaint submission. */
export function submitComplaint(
  payload: SubmitComplaintPayload,
  token?: string | null,
): Promise<{ complaint: ComplaintTicketRecord }> {
  return requestJson('', { method: 'POST', body: payload, token });
}

/** Authenticated citizen's own submitted complaints. */
export function fetchMyComplaints(
  token: string,
  signal?: AbortSignal,
): Promise<{ complaints: ComplaintTicketRecord[] }> {
  return requestJson('/my', { token, signal });
}

/** Assignable admin/operator/worker list for the triage assign dropdown. */
export function fetchAssignableStaff(
  token: string,
  signal?: AbortSignal,
): Promise<{ staff: AssignableStaffMember[] }> {
  return requestJson('/staff', { token, signal });
}

/** Staff triage queue (admin/operator/worker only). */
export function fetchStaffComplaints(
  token: string,
  filters?: ComplaintsListFilters,
  signal?: AbortSignal,
): Promise<{ complaints: StaffComplaintRecord[]; summary: ComplaintsSummary }> {
  const qs = new URLSearchParams();
  if (filters?.search?.trim()) qs.set('search', filters.search.trim());
  if (filters?.status && filters.status !== 'All') qs.set('status', filters.status);
  if (filters?.severity && filters.severity !== 'All') qs.set('severity', filters.severity);
  if (filters?.category && filters.category !== 'All') qs.set('category', filters.category);
  if (filters?.zone && filters.zone.trim() && filters.zone !== 'All') {
    qs.set('zone', filters.zone.trim());
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestJson(suffix, { token, signal });
}

/** Ticket detail for staff or the owning citizen. */
export function fetchComplaintDetail(
  token: string,
  complaintId: number,
  signal?: AbortSignal,
): Promise<{ complaint: StaffComplaintDetail | PublicComplaintDetail }> {
  return requestJson(`/${complaintId}`, { token, signal });
}

/** Status / severity / resolution-note triage update (staff only). */
export function triageComplaint(
  token: string,
  complaintId: number,
  patch: TriageComplaintPayload,
): Promise<{ complaint: StaffComplaintDetail }> {
  return requestJson(`/${complaintId}/triage`, { method: 'PATCH', token, body: patch });
}

/** Assign a complaint to an assignable staff member (admin/operator only). */
export function assignComplaint(
  token: string,
  complaintId: number,
  userId: number,
): Promise<{ complaint: StaffComplaintDetail }> {
  return requestJson(`/${complaintId}/assign`, {
    method: 'PATCH',
    token,
    body: { userId },
  });
}

/** Append an internal timeline note (staff only). */
export function addComplaintNote(
  token: string,
  complaintId: number,
  message: string,
): Promise<{ complaint: StaffComplaintDetail }> {
  return requestJson(`/${complaintId}/notes`, { method: 'POST', token, body: { message } });
}

/** Delete a complaint with its event history (admin only). */
export function deleteComplaint(
  token: string,
  complaintId: number,
): Promise<{ deleted: true; complaintId: number }> {
  return requestJson(`/${complaintId}`, { method: 'DELETE', token });
}

export function isComplaintTerminal(status: ComplaintTicketStatus): boolean {
  return status === 'Resolved' || status === 'Rejected';
}

export function nextComplaintStatus(
  status: ComplaintTicketStatus,
): ComplaintTicketStatus | null {
  switch (status) {
    case 'Open':
      return 'Triaged';
    case 'Triaged':
      return 'Dispatched';
    case 'Dispatched':
      return 'Resolved';
    default:
      return null;
  }
}

export function complaintSeverityTone(
  severity: ComplaintSeverity,
): 'danger' | 'warn' | 'neutral' {
  return severity === 'High' ? 'danger' : severity === 'Medium' ? 'warn' : 'neutral';
}

export function complaintStatusTone(
  status: ComplaintTicketStatus,
): 'danger' | 'warn' | 'info' | 'success' | 'neutral' {
  switch (status) {
    case 'Open':
      return 'danger';
    case 'Triaged':
      return 'warn';
    case 'Dispatched':
      return 'info';
    case 'Resolved':
      return 'success';
    default:
      return 'neutral';
  }
}

export { formatRelativeTime } from './binsApi.ts';
