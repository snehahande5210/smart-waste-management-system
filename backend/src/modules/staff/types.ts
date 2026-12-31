export const WORK_STATUSES = ['Active', 'Inactive'] as const;
export type WorkStatus = (typeof WORK_STATUSES)[number];

export interface MunicipalDepartmentRecord {
  id: number;
  departmentName: string;
  councilName: string;
  contactPhone: string;
  contactEmail: string;
  officeAddress: string;
  updatedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MunicipalWardRecord {
  id: number;
  wardCode: string;
  wardName: string;
  zoneLabel: string;
  supervisorCount: number;
  staffCount: number;
}

export interface MunicipalAdminRecord {
  id: number;
  adminCode: string;
  userId: number | null;
  departmentId: number;
  adminName: string;
  email: string;
  contactNumber: string | null;
  roleTitle: string;
  responsibilities: string;
  status: WorkStatus;
  supervisorsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MunicipalSupervisorRecord {
  id: number;
  supervisorCode: string;
  departmentId: number;
  adminId: number | null;
  adminName: string | null;
  adminCode: string | null;
  wardId: number;
  wardCode: string;
  wardName: string;
  zoneLabel: string;
  supervisorName: string;
  contactNumber: string;
  email: string | null;
  status: WorkStatus;
  staffCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MunicipalStaffRecord {
  id: number;
  staffCode: string;
  departmentId: number;
  wardId: number;
  wardCode: string;
  wardName: string;
  zoneLabel: string;
  supervisorId: number | null;
  supervisorCode: string | null;
  supervisorName: string | null;
  staffName: string;
  contactNumber: string;
  assignedRole: string;
  workStatus: WorkStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MunicipalOverviewSummary {
  totalWards: number;
  totalAdmins: number;
  activeAdmins: number;
  totalSupervisors: number;
  activeSupervisors: number;
  totalStaff: number;
  activeStaff: number;
  inactiveStaff: number;
}

export interface UpdateDepartmentInput {
  departmentName: string;
  councilName: string;
  contactPhone: string;
  contactEmail: string;
  officeAddress: string;
}

export interface CreateAdminInput {
  adminCode: string;
  adminName: string;
  email: string;
  contactNumber: string | null;
  roleTitle: string;
  responsibilities: string;
  status: WorkStatus;
}

export interface UpdateAdminInput {
  adminName?: string;
  email?: string;
  contactNumber?: string | null;
  roleTitle?: string;
  responsibilities?: string;
  status?: WorkStatus;
}

export interface CreateSupervisorInput {
  supervisorCode: string;
  supervisorName: string;
  contactNumber: string;
  email: string | null;
  wardId: number;
  adminId: number | null;
  status: WorkStatus;
}

export interface UpdateSupervisorInput {
  supervisorName?: string;
  contactNumber?: string;
  email?: string | null;
  wardId?: number;
  adminId?: number | null;
  status?: WorkStatus;
}

export interface CreateStaffInput {
  staffCode: string;
  staffName: string;
  contactNumber: string;
  wardId: number;
  supervisorId: number | null;
  assignedRole: string;
  workStatus: WorkStatus;
}

export interface UpdateStaffInput {
  staffName?: string;
  contactNumber?: string;
  wardId?: number;
  supervisorId?: number | null;
  assignedRole?: string;
  workStatus?: WorkStatus;
}

export interface ListFilterQuery {
  search?: string;
  wardId?: number;
  status?: WorkStatus;
}
