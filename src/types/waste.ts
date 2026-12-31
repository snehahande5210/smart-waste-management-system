export type NavView =
  | 'overview'
  | 'auth'
  | 'staff'
  | 'bins'
  | 'tracking'
  | 'segregation'
  | 'complaints'
  | 'dispatch'
  | 'recycling'
  | 'citizen'
  | 'municipal'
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

// ---- Ward 4 Domain Types (backend-backed modules 1-4) ----

export type BinStream = 'Dry' | 'Wet' | 'Mixed' | 'Recyclable';

export type ComplaintSeverity = 'High' | 'Medium' | 'Low';
export type ComplaintStatus = 'Open' | 'Triaged' | 'Dispatched' | 'Resolved' | 'Rejected';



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

// ---- Module 1: Authentication, Authorization & User Management (Backend-backed) ----

export type UserRole = 'admin' | 'operator' | 'worker' | 'citizen';
export type UserStatus = 'active' | 'inactive' | 'suspended';

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  zone: string | null;
  status: UserStatus;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionSummary {
  id: number;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface AuthSessionResponse {
  token: string;
  expiresAt: string;
  user: AuthUser;
}

export interface UsersSummary {
  total: number;
  active: number;
  inactive: number;
  suspended: number;
  byRole: Record<UserRole, number>;
}

export interface PaginatedUsersResult {
  users: AuthUser[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  summary: UsersSummary;
}

export interface CreateUserPayload {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  role: UserRole;
  zone?: string;
  status: UserStatus;
}

export interface UpdateUserAdminPayload {
  fullName?: string;
  phone?: string | null;
  zone?: string | null;
  role?: UserRole;
  status?: UserStatus;
}

// ---- Module 2: IoT Smart Bins & Telemetry (Backend-backed) ----

export type SmartBinStatus = 'Normal' | 'Attention' | 'Critical' | 'Offline' | 'Maintenance';
export type BinAlertType =
  | 'OVERFLOW_CRITICAL'
  | 'FILL_ATTENTION'
  | 'LOW_BATTERY'
  | 'HIGH_TEMP'
  | 'SENSOR_OFFLINE';
export type BinAlertSeverity = 'high' | 'medium' | 'low';
export type BinAlertStatus = 'open' | 'acknowledged' | 'resolved';
export type TelemetrySource = 'device' | 'operator' | 'emptied';

export interface SmartBinRecord {
  id: number;
  binCode: string;
  location: string;
  zone: string;
  stream: BinStream;
  capacityLiters: number;
  latitude: number | null;
  longitude: number | null;
  status: SmartBinStatus;
  fillPercent: number;
  batteryPercent: number;
  temperatureC: number | null;
  lastTelemetryAt: string | null;
  lastEmptiedAt: string | null;
  openAlertsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface BinTelemetryRecord {
  id: number;
  binId: number;
  fillPercent: number;
  batteryPercent: number;
  temperatureC: number | null;
  source: TelemetrySource;
  recordedByName: string | null;
  recordedAt: string;
}

export interface BinAlertRecord {
  id: number;
  binId: number;
  binCode: string;
  location: string;
  zone: string;
  alertType: BinAlertType;
  severity: BinAlertSeverity;
  message: string;
  status: BinAlertStatus;
  acknowledgedByName: string | null;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface BinsSummary {
  total: number;
  normal: number;
  attention: number;
  critical: number;
  offline: number;
  maintenance: number;
  avgFillPercent: number;
  openAlerts: number;
}

export interface SmartBinDetail extends SmartBinRecord {
  telemetryHistory: BinTelemetryRecord[];
  alerts: BinAlertRecord[];
}

export interface CreateBinPayload {
  binCode: string;
  location: string;
  zone: string;
  stream: BinStream;
  capacityLiters?: number;
  latitude?: number | null;
  longitude?: number | null;
}

export interface UpdateBinPayload {
  location?: string;
  zone?: string;
  stream?: BinStream;
  capacityLiters?: number;
  latitude?: number | null;
  longitude?: number | null;
  maintenanceMode?: boolean;
}

// ---- Module 3: Complaints Triage & Citizen Reporting Portal (Backend-backed) ----

export const COMPLAINT_CATEGORIES = [
  'Overflowing Bin',
  'Missed Pickup',
  'Illegal Dumping',
  'Broken Lid / Sensor',
  'Unsegregated Waste',
  'Other',
] as const;
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

export type ComplaintChannel = 'Citizen Portal' | 'QR Scan' | 'Ward Helpline' | 'Field Supervisor';
export type ComplaintTicketStatus = ComplaintStatus;
export type ComplaintEventType =
  | 'CREATED'
  | 'STATUS_CHANGED'
  | 'ASSIGNED'
  | 'SEVERITY_CHANGED'
  | 'NOTE_ADDED';

export interface ComplaintTicketRecord {
  id: number;
  ticketNo: string;
  category: ComplaintCategory;
  severity: ComplaintSeverity;
  status: ComplaintTicketStatus;
  location: string;
  zone: string;
  summary: string;
  binCode: string | null;
  reportedVia: ComplaintChannel;
  assignedToName: string | null;
  resolutionNote: string | null;
  triagedAt: string | null;
  dispatchedAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffComplaintRecord extends ComplaintTicketRecord {
  binId: number | null;
  reportedByUserId: number | null;
  reportedByName: string | null;
  reporterContact: string | null;
  assignedToUserId: number | null;
}

export interface ComplaintEventRecord {
  id: number;
  complaintId: number;
  eventType: ComplaintEventType;
  actorName: string | null;
  message: string;
  createdAt: string;
}

export interface PublicComplaintDetail extends ComplaintTicketRecord {
  events: ComplaintEventRecord[];
}

export interface StaffComplaintDetail extends StaffComplaintRecord {
  events: ComplaintEventRecord[];
}

export interface ComplaintsSummary {
  total: number;
  open: number;
  triaged: number;
  dispatched: number;
  resolved: number;
  rejected: number;
  highSeverityOpen: number;
}

export interface AssignableStaffMember {
  id: number;
  fullName: string;
  role: Exclude<UserRole, 'citizen'>;
  zone: string | null;
}

export interface SubmitComplaintPayload {
  category: ComplaintCategory;
  severity?: ComplaintSeverity;
  location: string;
  zone?: string;
  summary: string;
  binCode?: string;
  reportedVia?: ComplaintChannel;
  reporterContact?: string;
}

export interface TriageComplaintPayload {
  status?: ComplaintTicketStatus;
  severity?: ComplaintSeverity;
  resolutionNote?: string | null;
}

export interface ComplaintsListFilters {
  search?: string;
  status?: 'All' | ComplaintTicketStatus;
  severity?: 'All' | ComplaintSeverity;
  category?: 'All' | ComplaintCategory;
  zone?: string;
}

// ---- Module 4: Collection Dispatch Routes (Backend-backed) ----

export type DispatchRouteStatus = 'Scheduled' | 'En Route' | 'Completed' | 'Cancelled';
export type DispatchStopStatus = 'Pending' | 'Completed' | 'Skipped';
export type DispatchStopType = 'Smart Bin' | 'Household';

export interface DispatchStopRecord {
  id: number;
  routeId: number;
  sequenceNo: number;
  stopType: DispatchStopType;
  binId: number | null;
  binCode: string | null;
  householdId: number | null;
  householdCode: string | null;
  location: string;
  status: DispatchStopStatus;
  completedByName: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface DispatchRouteRecord {
  id: number;
  routeCode: string;
  zone: string;
  vehicleCode: string;
  driverName: string;
  workerId: number | null;
  workerName: string | null;
  status: DispatchRouteStatus;
  stopsCount: number;
  completedStops: number;
  scheduledDate: string;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DispatchRouteDetail extends DispatchRouteRecord {
  stops: DispatchStopRecord[];
}

export interface DispatchSummary {
  total: number;
  scheduled: number;
  enRoute: number;
  completed: number;
  cancelled: number;
  stopsTotal: number;
  stopsCompleted: number;
}

export interface CreateRoutePayload {
  routeCode?: string;
  zone: string;
  vehicleCode: string;
  driverName: string;
  workerId?: number | null;
  scheduledDate?: string;
  binIds?: number[];
  householdIds?: number[];
}

export interface UpdateRoutePayload {
  zone?: string;
  vehicleCode?: string;
  driverName?: string;
  workerId?: number | null;
  scheduledDate?: string;
}

export interface DispatchListFilters {
  search?: string;
  status?: 'All' | DispatchRouteStatus;
  zone?: string;
}

// ---- Module 4: Recycling Handoff (Backend-backed) ----

export type RecyclingMaterial = 'Plastic' | 'Paper & Card' | 'Metal' | 'Organic Compost' | 'E-Waste';
export type RecyclingBatchStatus = 'Pending Weigh-in' | 'Verified' | 'Processed';

export interface RecyclingBatchRecord {
  id: number;
  batchCode: string;
  material: RecyclingMaterial;
  facility: string;
  weightKg: number;
  status: RecyclingBatchStatus;
  handedOffByName: string | null;
  verifiedByName: string | null;
  handedOffAt: string;
  verifiedAt: string | null;
  processedAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecyclingSummary {
  totalBatches: number;
  pendingWeighIn: number;
  verified: number;
  processed: number;
  totalWeightKg: number;
  verifiedWeightKg: number;
  byMaterialKg: Record<RecyclingMaterial, number>;
}

export interface CreateBatchPayload {
  material: RecyclingMaterial;
  facility: string;
  weightKg: number;
  notes?: string;
}

export interface UpdateBatchPayload {
  facility?: string;
  weightKg?: number;
  notes?: string | null;
}

export interface RecyclingListFilters {
  search?: string;
  status?: 'All' | RecyclingBatchStatus;
  material?: 'All' | RecyclingMaterial;
}

// ---- Module 4: Municipal Notifications Feed (Backend-backed) ----

export type NotificationModule =
  | 'bins'
  | 'complaints'
  | 'collections'
  | 'dispatch'
  | 'recycling'
  | 'system';
export type NotificationSeverity = 'high' | 'medium' | 'low';
export type NotificationAudience = 'staff' | 'citizens' | 'all';

export interface NotificationRecord {
  id: number;
  module: NotificationModule;
  type: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  audience: NotificationAudience;
  recipientUserId: number | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsFeed {
  notifications: NotificationRecord[];
  unreadCount: number;
}

// ---- Module 4: Municipal Ops Report & Gemini AI Insights (Backend-backed) ----

export interface OpsBinsSnapshot {
  total: number;
  normal: number;
  attention: number;
  critical: number;
  offline: number;
  maintenance: number;
  avgFillPercent: number;
  openAlerts: number;
}

export interface OpsCollectionsSnapshot {
  households: number;
  activeWorkers: number;
  pendingPickups: number;
  acceptedPickups: number;
  completedPickupsToday: number;
  cancelledPickups: number;
}

export interface TrendPoint {
  date: string;
  count: number;
}

export interface OpsTrends {
  complaintsCreatedPerDay: TrendPoint[];
  pickupsCompletedPerDay: TrendPoint[];
}

export interface OpsReport {
  generatedAt: string;
  bins: OpsBinsSnapshot;
  complaints: ComplaintsSummary;
  collections: OpsCollectionsSnapshot;
  dispatch: DispatchSummary;
  recycling: RecyclingSummary;
  notificationsUnread: number;
  trends: OpsTrends;
}

export interface AiStatus {
  configured: boolean;
  model: string;
}

export interface AiInsights {
  summary: string;
  recommendations: string[];
  model: string;
  generatedAt: string;
  cached: boolean;
}

// ---- Municipal Corporation Management (Backend-backed) ----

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

export interface CorporationWardSnapshot {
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

export interface CorporationTask {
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

export interface CorporationDashboard {
  role: UserRole;
  displayRole: string;
  corporation: MunicipalCorporationRecord;
  hierarchy: Array<{
    level: 1 | 2 | 3 | 4 | 5;
    label: string;
    roleKey: string;
    description: string;
    count: number;
  }>;
  assignedWard: { wardId: number; wardCode: string; wardName: string; zoneLabel: string } | null;
  linkedWorker: { workerId: number; workerCode: string; fullName: string; vehicleCode: string; zone: string } | null;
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
  wardSnapshots: CorporationWardSnapshot[];
  myComplaintsCount?: number;
  assignedTasks?: CorporationTask[];
}

export interface CorporationWorker {
  id: number;
  workerCode: string;
  fullName: string;
  vehicleCode: string;
  zone: string;
}

export interface CorporationWardOperations {
  ward: { wardId: number; wardCode: string; wardName: string; zoneLabel: string } | null;
  snapshot: CorporationWardSnapshot | null;
  bins?: Array<{
    id: number;
    binCode: string;
    location: string;
    zone: string;
    stream: BinStream;
    fillPercent: number;
    status: string;
  }>;
  complaints?: Array<{
    id: number;
    ticketNo: string;
    category: string;
    severity: ComplaintSeverity;
    status: ComplaintStatus;
    location: string;
    zone: string;
    summary: string;
    createdAt: string;
  }>;
  tasks: CorporationTask[];
  workers: CorporationWorker[];
}

export interface CorporationWardOfficer {
  userId: number;
  fullName: string;
  email: string;
  status: UserStatus;
  zone: string | null;
  wardId: number | null;
  wardCode: string | null;
  wardName: string | null;
  zoneLabel: string | null;
  assignedAt: string | null;
}

export interface CorporationWorkerAccount {
  userId: number;
  fullName: string;
  email: string;
  status: UserStatus;
  zone: string | null;
  workerId: number | null;
  workerCode: string | null;
  workerName: string | null;
  vehicleCode: string | null;
  workerZone: string | null;
  linkedAt: string | null;
}

export interface CorporationAssignmentsDirectory {
  wards: Array<{ id: number; wardCode: string; wardName: string; zoneLabel: string }>;
  officers: CorporationWardOfficer[];
  workerAccounts: CorporationWorkerAccount[];
  workers: CorporationWorker[];
}

// ---- Municipal Staff & Supervisor Management (Admin-only, Backend-backed) ----

export type WorkStatus = 'Active' | 'Inactive';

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

export interface MunicipalOverviewResponse {
  department: MunicipalDepartmentRecord;
  wards: MunicipalWardRecord[];
  summary: MunicipalOverviewSummary;
}


