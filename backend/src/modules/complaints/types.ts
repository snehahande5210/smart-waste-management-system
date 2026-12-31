export const COMPLAINT_CATEGORIES = [
  'Overflowing Bin',
  'Missed Pickup',
  'Illegal Dumping',
  'Broken Lid / Sensor',
  'Unsegregated Waste',
  'Other',
] as const;
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

export const COMPLAINT_SEVERITIES = ['High', 'Medium', 'Low'] as const;
export type ComplaintSeverity = (typeof COMPLAINT_SEVERITIES)[number];

export const COMPLAINT_STATUSES = [
  'Open',
  'Triaged',
  'Dispatched',
  'Resolved',
  'Rejected',
] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export const COMPLAINT_CHANNELS = [
  'Citizen Portal',
  'QR Scan',
  'Ward Helpline',
  'Field Supervisor',
] as const;
export type ComplaintChannel = (typeof COMPLAINT_CHANNELS)[number];

export const COMPLAINT_EVENT_TYPES = [
  'CREATED',
  'STATUS_CHANGED',
  'ASSIGNED',
  'SEVERITY_CHANGED',
  'NOTE_ADDED',
] as const;
export type ComplaintEventType = (typeof COMPLAINT_EVENT_TYPES)[number];

export interface PublicComplaintTicket {
  id: number;
  ticketNo: string;
  category: ComplaintCategory;
  severity: ComplaintSeverity;
  status: ComplaintStatus;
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

export interface StaffComplaintRecord extends PublicComplaintTicket {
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

export interface PublicComplaintDetail extends PublicComplaintTicket {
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
  role: 'admin' | 'operator' | 'worker';
  zone: string | null;
}

export interface CreateComplaintInput {
  category: ComplaintCategory;
  severity: ComplaintSeverity;
  location: string;
  zone: string;
  summary: string;
  binCode: string | null;
  reportedVia: ComplaintChannel;
  reporterContact: string | null;
}

export interface ListComplaintsQuery {
  search?: string;
  status?: ComplaintStatus;
  severity?: ComplaintSeverity;
  category?: ComplaintCategory;
  zone?: string;
  binId?: number;
}

export interface TriageComplaintInput {
  status?: ComplaintStatus;
  severity?: ComplaintSeverity;
  resolutionNote?: string | null;
}
