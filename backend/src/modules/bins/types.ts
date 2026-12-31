export const BIN_STREAMS = ['Dry', 'Wet', 'Mixed', 'Recyclable'] as const;
export type BinStream = (typeof BIN_STREAMS)[number];

export const BIN_STATUSES = ['Normal', 'Attention', 'Critical', 'Offline', 'Maintenance'] as const;
export type BinStatus = (typeof BIN_STATUSES)[number];

export const ALERT_TYPES = [
  'OVERFLOW_CRITICAL',
  'FILL_ATTENTION',
  'LOW_BATTERY',
  'HIGH_TEMP',
  'SENSOR_OFFLINE',
] as const;
export type BinAlertType = (typeof ALERT_TYPES)[number];

export const ALERT_SEVERITIES = ['high', 'medium', 'low'] as const;
export type BinAlertSeverity = (typeof ALERT_SEVERITIES)[number];

export const ALERT_STATUSES = ['open', 'acknowledged', 'resolved'] as const;
export type BinAlertStatus = (typeof ALERT_STATUSES)[number];

export const TELEMETRY_SOURCES = ['device', 'operator', 'emptied'] as const;
export type TelemetrySource = (typeof TELEMETRY_SOURCES)[number];

export interface SmartBinRecord {
  id: number;
  binCode: string;
  location: string;
  zone: string;
  stream: BinStream;
  capacityLiters: number;
  latitude: number | null;
  longitude: number | null;
  status: BinStatus;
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

export interface ListBinsQuery {
  search?: string;
  status?: BinStatus;
  zone?: string;
  stream?: BinStream;
}

export interface CreateBinInput {
  binCode: string;
  location: string;
  zone: string;
  stream: BinStream;
  capacityLiters: number;
  latitude: number | null;
  longitude: number | null;
}

export interface UpdateBinInput {
  location?: string;
  zone?: string;
  stream?: BinStream;
  capacityLiters?: number;
  latitude?: number | null;
  longitude?: number | null;
  maintenanceMode?: boolean;
}

export interface IngestTelemetryInput {
  fillPercent: number;
  batteryPercent: number;
  temperatureC: number | null;
  online: boolean;
}
