import type { DatabaseSync } from 'node:sqlite';
import type {
  OpsBinsSnapshot,
  OpsCollectionsSnapshot,
  OpsTrends,
  TrendPoint,
} from './types.js';
import type { ComplaintsSummary } from '../complaints/types.js';
import type { DispatchSummary } from '../dispatch/types.js';
import type { RecyclingMaterial, RecyclingSummary } from '../recycling/types.js';

interface CountRow {
  count: number;
}

function count(db: DatabaseSync, sql: string, ...params: Array<string | number>): number {
  const row = db.prepare(sql).get(...params) as unknown as CountRow;
  return row.count;
}

function lastNDates(days: number): string[] {
  const dates: string[] = [];
  const today = new Date();
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = new Date(today.getTime() - offset * 86_400_000);
    dates.push(day.toISOString().slice(0, 10));
  }
  return dates;
}

function buildTrendSeries(
  db: DatabaseSync,
  sql: string,
  dateColumn: string,
  dates: string[],
): TrendPoint[] {
  const rows = db
    .prepare(`SELECT substr(${dateColumn}, 1, 10) AS day, COUNT(*) AS count ${sql}`)
    .all() as unknown as Array<{ day: string; count: number }>;

  const byDay = new Map<string, number>();
  for (const row of rows) {
    byDay.set(row.day, row.count);
  }
  return dates.map((date) => ({ date, count: byDay.get(date) ?? 0 }));
}

export function createOpsRepository(db: DatabaseSync) {
  return {
    getBinsSnapshot(): OpsBinsSnapshot {
      const statusRows = db
        .prepare('SELECT status, COUNT(*) AS count FROM smart_bins GROUP BY status')
        .all() as unknown as Array<{ status: string; count: number }>;
      const fillRow = db
        .prepare('SELECT COALESCE(AVG(fill_percent), 0) AS avg_fill FROM smart_bins')
        .get() as unknown as { avg_fill: number };

      const snapshot: OpsBinsSnapshot = {
        total: 0,
        normal: 0,
        attention: 0,
        critical: 0,
        offline: 0,
        maintenance: 0,
        avgFillPercent: Math.round(fillRow.avg_fill * 10) / 10,
        openAlerts: count(
          db,
          "SELECT COUNT(*) AS count FROM bin_alerts WHERE status != 'resolved'",
        ),
      };
      for (const row of statusRows) {
        snapshot.total += row.count;
        if (row.status === 'Normal') snapshot.normal = row.count;
        if (row.status === 'Attention') snapshot.attention = row.count;
        if (row.status === 'Critical') snapshot.critical = row.count;
        if (row.status === 'Offline') snapshot.offline = row.count;
        if (row.status === 'Maintenance') snapshot.maintenance = row.count;
      }
      return snapshot;
    },

    getComplaintsSummary(): ComplaintsSummary {
      const statusRows = db
        .prepare('SELECT status, COUNT(*) AS count FROM complaints GROUP BY status')
        .all() as unknown as Array<{ status: string; count: number }>;
      const highRow = db
        .prepare(
          "SELECT COUNT(*) AS count FROM complaints WHERE severity = 'High' AND status IN ('Open', 'Triaged', 'Dispatched')",
        )
        .get() as unknown as CountRow;

      const summary: ComplaintsSummary = {
        total: 0,
        open: 0,
        triaged: 0,
        dispatched: 0,
        resolved: 0,
        rejected: 0,
        highSeverityOpen: highRow.count,
      };
      for (const row of statusRows) {
        summary.total += row.count;
        if (row.status === 'Open') summary.open = row.count;
        if (row.status === 'Triaged') summary.triaged = row.count;
        if (row.status === 'Dispatched') summary.dispatched = row.count;
        if (row.status === 'Resolved') summary.resolved = row.count;
        if (row.status === 'Rejected') summary.rejected = row.count;
      }
      return summary;
    },

    getCollectionsSnapshot(): OpsCollectionsSnapshot {
      const today = new Date().toISOString().slice(0, 10);
      const statusRows = db
        .prepare('SELECT status, COUNT(*) AS count FROM pickup_requests GROUP BY status')
        .all() as unknown as Array<{ status: string; count: number }>;

      const snapshot: OpsCollectionsSnapshot = {
        households: count(db, 'SELECT COUNT(*) AS count FROM households'),
        activeWorkers: count(
          db,
          'SELECT COUNT(*) AS count FROM workers WHERE is_active = 1',
        ),
        pendingPickups: 0,
        acceptedPickups: 0,
        completedPickupsToday: count(
          db,
          "SELECT COUNT(*) AS count FROM pickup_requests WHERE status = 'completed' AND substr(completed_at, 1, 10) = ?",
          today,
        ),
        cancelledPickups: 0,
      };
      for (const row of statusRows) {
        if (row.status === 'pending') snapshot.pendingPickups = row.count;
        if (row.status === 'accepted') snapshot.acceptedPickups = row.count;
        if (row.status === 'cancelled') snapshot.cancelledPickups = row.count;
      }
      return snapshot;
    },

    getDispatchSummary(): DispatchSummary {
      const statusRows = db
        .prepare('SELECT status, COUNT(*) AS count FROM dispatch_routes GROUP BY status')
        .all() as unknown as Array<{ status: string; count: number }>;
      const stopRow = db
        .prepare(
          'SELECT COALESCE(SUM(stops_count), 0) AS stops_total, COALESCE(SUM(completed_stops), 0) AS stops_completed FROM dispatch_routes',
        )
        .get() as unknown as { stops_total: number; stops_completed: number };

      const summary: DispatchSummary = {
        total: 0,
        scheduled: 0,
        enRoute: 0,
        completed: 0,
        cancelled: 0,
        stopsTotal: stopRow.stops_total,
        stopsCompleted: stopRow.stops_completed,
      };
      for (const row of statusRows) {
        summary.total += row.count;
        if (row.status === 'Scheduled') summary.scheduled = row.count;
        if (row.status === 'En Route') summary.enRoute = row.count;
        if (row.status === 'Completed') summary.completed = row.count;
        if (row.status === 'Cancelled') summary.cancelled = row.count;
      }
      return summary;
    },

    getRecyclingSummary(): RecyclingSummary {
      const statusRows = db
        .prepare('SELECT status, COUNT(*) AS count FROM recycling_batches GROUP BY status')
        .all() as unknown as Array<{ status: string; count: number }>;
      const weightRow = db
        .prepare(
          "SELECT COALESCE(SUM(weight_kg), 0) AS total_kg, COALESCE(SUM(CASE WHEN status != 'Pending Weigh-in' THEN weight_kg ELSE 0 END), 0) AS verified_kg FROM recycling_batches",
        )
        .get() as unknown as { total_kg: number; verified_kg: number };
      const materialRows = db
        .prepare(
          'SELECT material, COALESCE(SUM(weight_kg), 0) AS kg FROM recycling_batches GROUP BY material',
        )
        .all() as unknown as Array<{ material: RecyclingMaterial; kg: number }>;

      const byMaterialKg: Record<RecyclingMaterial, number> = {
        Plastic: 0,
        'Paper & Card': 0,
        Metal: 0,
        'Organic Compost': 0,
        'E-Waste': 0,
      };
      for (const row of materialRows) {
        byMaterialKg[row.material] = Math.round(row.kg * 100) / 100;
      }

      const summary: RecyclingSummary = {
        totalBatches: 0,
        pendingWeighIn: 0,
        verified: 0,
        processed: 0,
        totalWeightKg: Math.round(weightRow.total_kg * 100) / 100,
        verifiedWeightKg: Math.round(weightRow.verified_kg * 100) / 100,
        byMaterialKg,
      };
      for (const row of statusRows) {
        summary.totalBatches += row.count;
        if (row.status === 'Pending Weigh-in') summary.pendingWeighIn = row.count;
        if (row.status === 'Verified') summary.verified = row.count;
        if (row.status === 'Processed') summary.processed = row.count;
      }
      return summary;
    },

    getUnreadStaffNotifications(): number {
      return count(
        db,
        "SELECT COUNT(*) AS count FROM notifications WHERE read_at IS NULL AND audience IN ('staff', 'all')",
      );
    },

    getTrends(): OpsTrends {
      const dates = lastNDates(7);
      return {
        complaintsCreatedPerDay: buildTrendSeries(
          db,
          'FROM complaints',
          'created_at',
          dates,
        ),
        pickupsCompletedPerDay: buildTrendSeries(
          db,
          'FROM pickup_requests WHERE completed_at IS NOT NULL',
          'completed_at',
          dates,
        ),
      };
    },
  };
}

export type OpsRepository = ReturnType<typeof createOpsRepository>;
