export type NavView =
  | 'overview'
  | 'bins'
  | 'tracking'
  | 'segregation'
  | 'complaints'
  | 'dispatch'
  | 'recycling'
  | 'citizen'
  | 'system';

// ---- Backend Foundation Envelope Types (matching backend/src/common/response.ts) ----

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiErrorEnvelope {
  success: false;
  error: ApiErrorPayload;
  requestId?: string;
}

export type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;

export interface DatabaseHealth {
  status: 'connected' | 'disconnected' | 'error';
  engine: 'sqlite';
  latencyMs?: number;
  error?: string;
}

export interface HealthData {
  status: 'ok';
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
  database: DatabaseHealth;
}

export interface ReadinessData {
  status: 'ready';
  timestamp: string;
  database: DatabaseHealth;
}

export interface ProbeResult<T = unknown> {
  url: string;
  ok: boolean;
  status: number;
  durationMs: number;
  requestId: string | null;
  body: ApiEnvelope<T> | null;
  networkError?: string;
  checkedAt: string;
}

export interface BackendConnectionState {
  status: 'checking' | 'connected' | 'degraded' | 'offline';
  health: ProbeResult<HealthData> | null;
  readiness: ProbeResult<ReadinessData> | null;
  lastCheckedAt: string | null;
}

// ---- Ward 4 Preview Domain Types (awaiting backend modules in docs/TODO.md) ----

export type BinStream = 'Dry' | 'Wet' | 'Mixed' | 'Recyclable';
export type BinStatus = 'Normal' | 'Attention' | 'Critical' | 'Offline';

export interface SmartBin {
  id: string;
  householdld?:string;
  qrCode?:string;
  code: string;
  location: string;
  zone: string;
  stream: BinStream;
  fillPercent: number;
  batteryPercent: number;
  temperatureC: number;
  lastTelemetry: string;
  status: BinStatus;
}

export type ComplaintSeverity = 'High' | 'Medium' | 'Low';
export type ComplaintStatus = 'Open' | 'Triaged' | 'Dispatched' | 'Resolved';

export interface ComplaintItem {
  id: string;
  ticketNo: string;
  category: string;
  location: string;
  reportedBy: string;
  reportedAt: string;
  severity: ComplaintSeverity;
  status: ComplaintStatus;
  summary: string;
}

export type DispatchStatus = 'Scheduled' | 'En Route' | 'Completed';

export interface DispatchRoute {
  id: string;
  routeCode: string;
  zone: string;
  vehicle: string;
  driver: string;
  stopsCount: number;
  completedStops: number;
  eta: string;
  status: DispatchStatus;
}

export type HandoffStatus = 'Pending Weigh-in' | 'Verified' | 'Processed';

export interface RecyclingBatch {
  id: string;
  batchCode: string;
  material: 'Plastic' | 'Paper & Card' | 'Metal' | 'Organic Compost' | 'E-Waste';
  facility: string;
  weightKg: number;
  handedOffAt: string;
  status: HandoffStatus;
}

export interface CitizenDraftReport {
  id: string;
  reference: string;
  category: string;
  location: string;
  description: string;
  createdAt: string;
}

// ---- QR Home-to-Home Collection & Live Location Tracking (Backend-backed) ----

export type HouseholdWasteStream = 'Wet & Dry' | 'Wet' | 'Dry' | 'Recyclable';
export type PickupWasteType = 'Wet & Dry' | 'Wet' | 'Dry' | 'Mixed' | 'Recyclable' | 'Bulk';
export type PickupStatus = 'pending' | 'accepted' | 'completed' | 'cancelled';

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

export interface QrLookupResponse {
  household: PublicHouseholdCard;
  hasActivePickup: boolean;
  activePickupStatus: PickupStatus | null;
  activePickupCode: string | null;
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

export interface CreateHouseholdPayload {
  householdCode: string;
  binCode: string;
  residentName: string;
  address: string;
  zone: string;
  wasteStream: HouseholdWasteStream;
}
