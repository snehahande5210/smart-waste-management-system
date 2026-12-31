import type { UserRole } from '../auth/types.js';
import type { PickupStatus } from '../collections/types.js';

export interface MunicipalCorporationRecord {
  id: number;
  corporationName: string;
  authorityHeadName: string;
  authorityHeadTitle: string;
  contactPhone: string;
  contactEmail: string;
  headquartersAddress: string;
  updatedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HierarchyTierSummary {
  level: 1 | 2 | 3 | 4 | 5;
  label: string;
  roleKey: string;
  description: string;
  count: number;
}

export interface WardOfficerAssignment {
  userId: number;
  fullName: string;
  email: string;
  status: string;
  wardId: number | null;
  wardCode: string | null;
  wardName: string | null;
  zoneLabel: string | null;
}

export interface WorkerAccountLink {
  userId: number;
  fullName: string;
  email: string;
  status: string;
  workerId: number | null;
  workerCode: string | null;
  vehicleCode: string | null;
  zone: string | null;
}

export interface CorporationTaskItem {
  id: number;
  requestCode: string;
  householdCode: string;
  binCode: string;
  residentName: string;
  address: string;
  zone: string;
  wasteType: string;
  notes: string | null;
  status: PickupStatus;
  assignedWorkerId: number | null;
  assignedWorkerName: string | null;
  assignedVehicleCode: string | null;
  locationSharingActive: boolean;
  latestLatitude: number | null;
  latestLongitude: number | null;
  locationUpdatedAt: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface WardOperationsSnapshot {
  wardId: number;
  wardCode: string;
  wardName: string;
  zoneLabel: string;
  binsTotal: number;
  binsCritical: number;
  complaintsOpen: number;
  householdsCount: number;
  pickupsPending: number;
  pickupsAccepted: number;
  pickupsCompleted: number;
  staffCount: number;
  supervisorsCount: number;
}

export interface RoleDashboardPayload {
  role: UserRole;
  displayRole: string;
  corporation: MunicipalCorporationRecord;
  hierarchy: HierarchyTierSummary[];
  assignedWard: {
    wardId: number;
    wardCode: string;
    wardName: string;
    zoneLabel: string;
  } | null;
  linkedWorker: {
    workerId: number;
    workerCode: string;
    fullName: string;
    vehicleCode: string;
    zone: string;
  } | null;
  totals: {
    wards: number;
    users: number;
    smartBins: number;
    criticalBins: number;
    openComplaints: number;
    pendingPickups: number;
    acceptedPickups: number;
    completedPickups: number;
    recycledKg: number;
  };
  wardSnapshots: WardOperationsSnapshot[];
  myComplaintsCount?: number;
  assignedTasks?: CorporationTaskItem[];
}

export interface UpdateCorporationInput {
  corporationName: string;
  authorityHeadName: string;
  authorityHeadTitle: string;
  contactPhone: string;
  contactEmail: string;
  headquartersAddress: string;
}
