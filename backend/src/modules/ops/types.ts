import type { ComplaintsSummary } from '../complaints/types.js';
import type { DispatchSummary } from '../dispatch/types.js';
import type { RecyclingSummary } from '../recycling/types.js';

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
