export const HOUSEHOLD_WASTE_STREAMS = ['Wet & Dry', 'Wet', 'Dry', 'Recyclable'] as const;
export type HouseholdWasteStream = (typeof HOUSEHOLD_WASTE_STREAMS)[number];

export const PICKUP_WASTE_TYPES = [
  'Wet & Dry',
  'Wet',
  'Dry',
  'Mixed',
  'Recyclable',
  'Bulk',
] as const;
export type PickupWasteType = (typeof PICKUP_WASTE_TYPES)[number];

export const PICKUP_STATUSES = ['pending', 'accepted', 'completed', 'cancelled'] as const;
export type PickupStatus = (typeof PICKUP_STATUSES)[number];

export interface HouseholdRecord {
  id: number;
  householdCode: string;
  binCode: string;
  qrToken: string;
  residentName: string;
  address: string;
  zone: string;
  wasteStream: HouseholdWasteStream;
  activePickupCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicHouseholdCard {
  householdCode: string;
  binCode: string;
  residentName: string;
  address: string;
  zone: string;
  wasteStream: HouseholdWasteStream;
}

export interface WorkerRecord {
  id: number;
  workerCode: string;
  fullName: string;
  vehicleCode: string;
  zone: string;
  isActive: boolean;
}

export interface LocationPoint {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  recordedAt: string;
}

export interface CitizenPickupSummary {
  id: number;
  requestCode: string;
  householdCode: string;
  binCode: string;
  wasteType: PickupWasteType;
  notes: string | null;
  status: PickupStatus;
  assignedWorkerName: string | null;
  assignedVehicleCode: string | null;
  locationConsentGranted: boolean;
  locationSharingActive: boolean;
  locationUpdatedAt: string | null;
  locationStoppedAt: string | null;
  acceptedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminPickupRecord extends CitizenPickupSummary {
  householdId: number;
  residentName: string;
  address: string;
  zone: string;
  assignedWorkerId: number | null;
  assignedWorkerCode: string | null;
  latestLocation: LocationPoint | null;
}

export interface AdminPickupDetail extends AdminPickupRecord {
  locationHistory: LocationPoint[];
}

export interface CreateHouseholdInput {
  householdCode: string;
  binCode: string;
  residentName: string;
  address: string;
  zone: string;
  wasteStream: HouseholdWasteStream;
}

export interface CreatePickupInput {
  wasteType: PickupWasteType;
  notes: string | null;
}

export interface UpdateLocationInput {
  consentGranted: boolean;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
}

export interface AdminSessionResult {
  token: string;
  expiresAt: string;
}
