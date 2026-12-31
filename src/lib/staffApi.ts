import { moduleBaseUrl, requestApiJson } from './request.ts';
import type {
  MunicipalAdminRecord,
  MunicipalDepartmentRecord,
  MunicipalOverviewResponse,
  MunicipalStaffRecord,
  MunicipalSupervisorRecord,
  WorkStatus,
} from '../types/waste.ts';

const STAFF_BASE = moduleBaseUrl('/staff-management');

export function fetchMunicipalOverview(
  token: string,
  signal?: AbortSignal,
): Promise<MunicipalOverviewResponse> {
  return requestApiJson(STAFF_BASE, '/overview', { token, signal });
}

export function updateMunicipalDepartment(
  token: string,
  payload: {
    departmentName: string;
    councilName: string;
    contactPhone: string;
    contactEmail: string;
    officeAddress: string;
  },
): Promise<{ department: MunicipalDepartmentRecord }> {
  return requestApiJson(STAFF_BASE, '/department', {
    method: 'PATCH',
    token,
    body: payload,
  });
}

// ---- Admins ----

export function fetchMunicipalAdmins(
  token: string,
  search?: string,
  signal?: AbortSignal,
): Promise<{ admins: MunicipalAdminRecord[] }> {
  const qs = search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
  return requestApiJson(STAFF_BASE, `/admins${qs}`, { token, signal });
}

export function createMunicipalAdmin(
  token: string,
  payload: {
    adminCode: string;
    adminName: string;
    email: string;
    contactNumber?: string;
    roleTitle: string;
    responsibilities: string;
    status: WorkStatus;
  },
): Promise<{ admin: MunicipalAdminRecord }> {
  return requestApiJson(STAFF_BASE, '/admins', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function updateMunicipalAdmin(
  token: string,
  id: number,
  patch: {
    adminName?: string;
    email?: string;
    contactNumber?: string | null;
    roleTitle?: string;
    responsibilities?: string;
    status?: WorkStatus;
  },
): Promise<{ admin: MunicipalAdminRecord }> {
  return requestApiJson(STAFF_BASE, `/admins/${id}`, {
    method: 'PATCH',
    token,
    body: patch,
  });
}

export function deleteMunicipalAdmin(
  token: string,
  id: number,
): Promise<{ deleted: true; adminId: number }> {
  return requestApiJson(STAFF_BASE, `/admins/${id}`, { method: 'DELETE', token });
}

// ---- Supervisors ----

export function fetchMunicipalSupervisors(
  token: string,
  params?: { search?: string; wardId?: string; status?: 'all' | WorkStatus },
  signal?: AbortSignal,
): Promise<{ supervisors: MunicipalSupervisorRecord[] }> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.wardId && params.wardId !== 'all') qs.set('wardId', params.wardId);
  if (params?.status && params.status !== 'all') qs.set('status', params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestApiJson(STAFF_BASE, `/supervisors${suffix}`, { token, signal });
}

export function createMunicipalSupervisor(
  token: string,
  payload: {
    supervisorCode: string;
    supervisorName: string;
    contactNumber: string;
    email?: string;
    wardId: number;
    adminId?: number | null;
    status: WorkStatus;
  },
): Promise<{ supervisor: MunicipalSupervisorRecord }> {
  return requestApiJson(STAFF_BASE, '/supervisors', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function updateMunicipalSupervisor(
  token: string,
  id: number,
  patch: {
    supervisorName?: string;
    contactNumber?: string;
    email?: string | null;
    wardId?: number;
    adminId?: number | null;
    status?: WorkStatus;
  },
): Promise<{ supervisor: MunicipalSupervisorRecord }> {
  return requestApiJson(STAFF_BASE, `/supervisors/${id}`, {
    method: 'PATCH',
    token,
    body: patch,
  });
}

export function deleteMunicipalSupervisor(
  token: string,
  id: number,
): Promise<{ deleted: true; supervisorId: number }> {
  return requestApiJson(STAFF_BASE, `/supervisors/${id}`, { method: 'DELETE', token });
}

// ---- Collection Staff ----

export function fetchMunicipalStaff(
  token: string,
  params?: { search?: string; wardId?: string; status?: 'all' | WorkStatus },
  signal?: AbortSignal,
): Promise<{ staff: MunicipalStaffRecord[] }> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.wardId && params.wardId !== 'all') qs.set('wardId', params.wardId);
  if (params?.status && params.status !== 'all') qs.set('status', params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestApiJson(STAFF_BASE, `/staff${suffix}`, { token, signal });
}

export function createMunicipalStaff(
  token: string,
  payload: {
    staffCode: string;
    staffName: string;
    contactNumber: string;
    wardId: number;
    supervisorId?: number | null;
    assignedRole?: string;
    workStatus: WorkStatus;
  },
): Promise<{ staffMember: MunicipalStaffRecord }> {
  return requestApiJson(STAFF_BASE, '/staff', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function updateMunicipalStaff(
  token: string,
  id: number,
  patch: {
    staffName?: string;
    contactNumber?: string;
    wardId?: number;
    supervisorId?: number | null;
    assignedRole?: string;
    workStatus?: WorkStatus;
  },
): Promise<{ staffMember: MunicipalStaffRecord }> {
  return requestApiJson(STAFF_BASE, `/staff/${id}`, {
    method: 'PATCH',
    token,
    body: patch,
  });
}

export function deleteMunicipalStaff(
  token: string,
  id: number,
): Promise<{ deleted: true; staffId: number }> {
  return requestApiJson(STAFF_BASE, `/staff/${id}`, { method: 'DELETE', token });
}
