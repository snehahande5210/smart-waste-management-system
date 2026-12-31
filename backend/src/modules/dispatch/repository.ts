import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  DispatchRouteDetail,
  DispatchRouteRecord,
  DispatchRouteStatus,
  DispatchStopRecord,
  DispatchStopStatus,
  DispatchStopType,
  DispatchSummary,
  ListRoutesQuery,
} from './types.js';

interface RouteJoinedRow {
  id: number;
  route_code: string;
  zone: string;
  vehicle_code: string;
  driver_name: string;
  worker_id: number | null;
  worker_name: string | null;
  status: DispatchRouteStatus;
  stops_count: number;
  completed_stops: number;
  scheduled_date: string;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface StopJoinedRow {
  id: number;
  route_id: number;
  sequence_no: number;
  stop_type: DispatchStopType;
  bin_id: number | null;
  bin_code: string | null;
  household_id: number | null;
  household_code: string | null;
  location: string;
  status: DispatchStopStatus;
  completed_by_name: string | null;
  completed_at: string | null;
  created_at: string;
}

function mapRoute(row: RouteJoinedRow): DispatchRouteRecord {
  return {
    id: row.id,
    routeCode: row.route_code,
    zone: row.zone,
    vehicleCode: row.vehicle_code,
    driverName: row.driver_name,
    workerId: row.worker_id,
    workerName: row.worker_name,
    status: row.status,
    stopsCount: row.stops_count,
    completedStops: row.completed_stops,
    scheduledDate: row.scheduled_date,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapStop(row: StopJoinedRow): DispatchStopRecord {
  return {
    id: row.id,
    routeId: row.route_id,
    sequenceNo: row.sequence_no,
    stopType: row.stop_type,
    binId: row.bin_id,
    binCode: row.bin_code,
    householdId: row.household_id,
    householdCode: row.household_code,
    location: row.location,
    status: row.status,
    completedByName: row.completed_by_name,
    completedAt: row.completed_at,
    createdAt: row.created_at,
  };
}

const ROUTE_SELECT_SQL = `
  SELECT
    r.id,
    r.route_code,
    r.zone,
    r.vehicle_code,
    r.driver_name,
    r.worker_id,
    w.full_name AS worker_name,
    r.status,
    r.stops_count,
    r.completed_stops,
    r.scheduled_date,
    r.started_at,
    r.completed_at,
    r.created_at,
    r.updated_at
  FROM dispatch_routes r
  LEFT JOIN workers w ON w.id = r.worker_id
`;

const STOP_SELECT_SQL = `
  SELECT
    s.id,
    s.route_id,
    s.sequence_no,
    s.stop_type,
    s.bin_id,
    b.bin_code,
    s.household_id,
    h.household_code,
    s.location,
    s.status,
    u.full_name AS completed_by_name,
    s.completed_at,
    s.created_at
  FROM dispatch_stops s
  LEFT JOIN smart_bins b ON b.id = s.bin_id
  LEFT JOIN households h ON h.id = s.household_id
  LEFT JOIN users u ON u.id = s.completed_by_user_id
`;

interface SeedStopSpec {
  binCode: string | null;
  householdCode: string | null;
  completed: boolean;
}

const INITIAL_ROUTES: Array<{
  routeCode: string;
  zone: string;
  vehicleCode: string;
  driverName: string;
  status: DispatchRouteStatus;
  scheduledDateOffsetDays: number;
  stops: SeedStopSpec[];
}> = [
  {
    routeCode: 'RT-W4-MORNING-A',
    zone: 'Zone A',
    vehicleCode: 'MH-17-CV-4412',
    driverName: 'R. Deshmukh',
    status: 'En Route',
    scheduledDateOffsetDays: 0,
    stops: [
      { binCode: 'W4-BN-001', householdCode: null, completed: true },
      { binCode: 'W4-BN-004', householdCode: null, completed: true },
      { binCode: null, householdCode: null, completed: false },
    ],
  },
  {
    routeCode: 'RT-W4-MORNING-B',
    zone: 'Zone B',
    vehicleCode: 'MH-17-CV-4418',
    driverName: 'S. Shinde',
    status: 'Completed',
    scheduledDateOffsetDays: 0,
    stops: [
      { binCode: 'W4-BN-007', householdCode: null, completed: true },
      { binCode: 'W4-BN-011', householdCode: null, completed: true },
    ],
  },
  {
    routeCode: 'RT-W4-MIDDAY-C',
    zone: 'Zone C',
    vehicleCode: 'MH-17-CV-4425',
    driverName: 'A. Pawar',
    status: 'Scheduled',
    scheduledDateOffsetDays: 0,
    stops: [
      { binCode: 'W4-BN-015', householdCode: null, completed: false },
      { binCode: 'W4-BN-018', householdCode: null, completed: false },
    ],
  },
];

export function createDispatchRepository(db: DatabaseSync) {
  function findBinTarget(binId: number): { id: number; location: string } | null {
    const row = db
      .prepare('SELECT id, location FROM smart_bins WHERE id = ?')
      .get(binId) as { id: number; location: string } | undefined;
    return row ?? null;
  }

  function findBinIdByCode(binCode: string): number | null {
    const row = db
      .prepare('SELECT id FROM smart_bins WHERE bin_code = ?')
      .get(binCode) as { id: number } | undefined;
    return row?.id ?? null;
  }

  function findHouseholdTarget(householdId: number): { id: number; location: string } | null {
    const row = db
      .prepare('SELECT id, address AS location FROM households WHERE id = ?')
      .get(householdId) as { id: number; location: string } | undefined;
    return row ?? null;
  }

  function findHouseholdIdByCode(householdCode: string): number | null {
    const row = db
      .prepare('SELECT id FROM households WHERE household_code = ?')
      .get(householdCode) as { id: number } | undefined;
    return row?.id ?? null;
  }

  function listAnyHouseholdIds(limit: number): number[] {
    const rows = db
      .prepare('SELECT id FROM households ORDER BY id ASC LIMIT ?')
      .all(limit) as unknown as Array<{ id: number }>;
    return rows.map((r) => r.id);
  }

  function seedInitialRoutes(): void {
    const countRow = db.prepare('SELECT COUNT(*) AS count FROM dispatch_routes').get() as {
      count: number;
    };
    if (countRow.count > 0) {
      return;
    }

    const insertRoute = db.prepare(`
      INSERT INTO dispatch_routes
        (route_code, zone, vehicle_code, driver_name, status, stops_count, completed_stops, scheduled_date, started_at, completed_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertStop = db.prepare(`
      INSERT INTO dispatch_stops
        (route_id, sequence_no, stop_type, bin_id, household_id, location, status, completed_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const now = Date.now();
    db.exec('BEGIN;');
    try {
      for (const route of INITIAL_ROUTES) {
        const ts = new Date(now - 3 * 3_600_000).toISOString();
        const scheduledDate = new Date(now).toISOString().slice(0, 10);
        const householdPool = route.stops.some((s) => !s.binCode)
          ? listAnyHouseholdIds(route.stops.length)
          : [];

        const resolvedStops = route.stops.map((stop, index) => {
          const binId = stop.binCode ? findBinIdByCode(stop.binCode) : null;
          const householdId =
            !stop.binCode && !stop.householdCode && householdPool.length > index
              ? householdPool[index] ?? null
              : stop.householdCode
                ? findHouseholdIdByCode(stop.householdCode)
                : null;
          const target =
            binId !== null
              ? findBinTarget(binId)
              : householdId !== null
                ? findHouseholdTarget(householdId)
                : null;

          return {
            stopType: (binId !== null ? 'Smart Bin' : 'Household') as
              | 'Smart Bin'
              | 'Household',
            binId,
            householdId,
            location: target?.location ?? 'Ward 4 collection point',
            completed: stop.completed,
          };
        });

        const completedCount = resolvedStops.filter((s) => s.completed).length;
        const res = insertRoute.run(
          route.routeCode,
          route.zone,
          route.vehicleCode,
          route.driverName,
          route.status,
          resolvedStops.length,
          completedCount,
          scheduledDate,
          route.status === 'Scheduled' ? null : ts,
          route.status === 'Completed' ? ts : null,
          ts,
          ts,
        );
        const routeId = Number(res.lastInsertRowid);

        resolvedStops.forEach((stop, index) => {
          insertStop.run(
            routeId,
            index + 1,
            stop.stopType,
            stop.binId,
            stop.householdId,
            stop.location,
            stop.completed ? 'Completed' : 'Pending',
            stop.completed ? ts : null,
            ts,
          );
        });
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  return {
    seedInitialRoutes,

    findBinTarget,
    findHouseholdTarget,

    routeCodeExists(routeCode: string): boolean {
      const row = db
        .prepare('SELECT id FROM dispatch_routes WHERE route_code = ?')
        .get(routeCode) as { id: number } | undefined;
      return Boolean(row);
    },

    countRoutesWithPrefix(prefix: string): number {
      const row = db
        .prepare('SELECT COUNT(*) AS count FROM dispatch_routes WHERE route_code LIKE ?')
        .get(`${prefix}%`) as { count: number };
      return row.count;
    },

    findWorkerById(workerId: number): { id: number; fullName: string } | null {
      const row = db
        .prepare('SELECT id, full_name FROM workers WHERE id = ?')
        .get(workerId) as { id: number; full_name: string } | undefined;
      return row ? { id: row.id, fullName: row.full_name } : null;
    },

    findRawRouteById(id: number): RouteJoinedRow | null {
      const row = db
        .prepare(`${ROUTE_SELECT_SQL} WHERE r.id = ?`)
        .get(id) as unknown as RouteJoinedRow | undefined;
      return row ?? null;
    },

    createRoute(params: {
      routeCode: string;
      zone: string;
      vehicleCode: string;
      driverName: string;
      workerId: number | null;
      scheduledDate: string;
      stops: Array<{
        stopType: DispatchStopType;
        binId: number | null;
        householdId: number | null;
        location: string;
      }>;
      createdByUserId: number | null;
      timestamp: string;
    }): DispatchRouteRecord {
      db.exec('BEGIN;');
      let routeId: number;
      try {
        const res = db
          .prepare(`
            INSERT INTO dispatch_routes
              (route_code, zone, vehicle_code, driver_name, worker_id, status, stops_count, completed_stops, scheduled_date, created_by_user_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 'Scheduled', ?, 0, ?, ?, ?, ?)
          `)
          .run(
            params.routeCode,
            params.zone,
            params.vehicleCode,
            params.driverName,
            params.workerId,
            params.stops.length,
            params.scheduledDate,
            params.createdByUserId,
            params.timestamp,
            params.timestamp,
          );
        routeId = Number(res.lastInsertRowid);

        const insertStop = db.prepare(`
          INSERT INTO dispatch_stops (route_id, sequence_no, stop_type, bin_id, household_id, location, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        params.stops.forEach((stop, index) => {
          insertStop.run(
            routeId,
            index + 1,
            stop.stopType,
            stop.binId,
            stop.householdId,
            stop.location,
            params.timestamp,
          );
        });
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      const created = this.findRawRouteById(routeId);
      if (!created) {
        throw new Error('Failed to load created dispatch route');
      }
      return mapRoute(created);
    },

    updateRoute(
      params: {
        id: number;
        zone?: string;
        vehicleCode?: string;
        driverName?: string;
        workerId?: number | null;
        scheduledDate?: string;
      },
      timestamp: string,
    ): DispatchRouteRecord {
      const sets: string[] = ['updated_at = ?'];
      const values: SQLInputValue[] = [timestamp];
      if (params.zone !== undefined) {
        sets.push('zone = ?');
        values.push(params.zone);
      }
      if (params.vehicleCode !== undefined) {
        sets.push('vehicle_code = ?');
        values.push(params.vehicleCode);
      }
      if (params.driverName !== undefined) {
        sets.push('driver_name = ?');
        values.push(params.driverName);
      }
      if (params.workerId !== undefined) {
        sets.push('worker_id = ?');
        values.push(params.workerId);
      }
      if (params.scheduledDate !== undefined) {
        sets.push('scheduled_date = ?');
        values.push(params.scheduledDate);
      }
      values.push(params.id);
      db.prepare(`UPDATE dispatch_routes SET ${sets.join(', ')} WHERE id = ?`).run(
        ...values,
      );

      const updated = this.findRawRouteById(params.id);
      if (!updated) {
        throw new Error('Failed to load updated dispatch route');
      }
      return mapRoute(updated);
    },

    setStatus(
      id: number,
      status: DispatchRouteStatus,
      timestamp: string,
      options?: { startedAt?: string | null; completedAt?: string | null },
    ): DispatchRouteRecord {
      db.prepare(`
        UPDATE dispatch_routes
        SET
          status = ?,
          started_at = COALESCE(?, started_at),
          completed_at = COALESCE(?, completed_at),
          updated_at = ?
        WHERE id = ?
      `).run(status, options?.startedAt ?? null, options?.completedAt ?? null, timestamp, id);

      const updated = this.findRawRouteById(id);
      if (!updated) {
        throw new Error('Failed to load dispatch route after status update');
      }
      return mapRoute(updated);
    },

    deleteRoute(id: number): void {
      db.prepare('DELETE FROM dispatch_routes WHERE id = ?').run(id);
    },

    listRoutes(query: ListRoutesQuery): DispatchRouteRecord[] {
      const where: string[] = [];
      const params: SQLInputValue[] = [];
      if (query.status) {
        where.push('r.status = ?');
        params.push(query.status);
      }
      if (query.zone) {
        where.push('r.zone = ?');
        params.push(query.zone);
      }
      if (query.search) {
        const pattern = `%${query.search}%`;
        where.push(
          '(r.route_code LIKE ? OR r.zone LIKE ? OR r.vehicle_code LIKE ? OR r.driver_name LIKE ?)',
        );
        params.push(pattern, pattern, pattern, pattern);
      }
      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const rows = db
        .prepare(
          `${ROUTE_SELECT_SQL} ${whereSql} ORDER BY r.scheduled_date DESC, r.id DESC LIMIT 100`,
        )
        .all(...params) as unknown as RouteJoinedRow[];
      return rows.map(mapRoute);
    },

    getSummary(): DispatchSummary {
      const statusRows = db
        .prepare('SELECT status, COUNT(*) AS count FROM dispatch_routes GROUP BY status')
        .all() as unknown as Array<{ status: DispatchRouteStatus; count: number }>;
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

    listStops(routeId: number): DispatchStopRecord[] {
      const rows = db
        .prepare(`${STOP_SELECT_SQL} WHERE s.route_id = ? ORDER BY s.sequence_no ASC`)
        .all(routeId) as unknown as StopJoinedRow[];
      return rows.map(mapStop);
    },

    findRawStopById(stopId: number): StopJoinedRow | null {
      const row = db
        .prepare(`${STOP_SELECT_SQL} WHERE s.id = ?`)
        .get(stopId) as unknown as StopJoinedRow | undefined;
      return row ?? null;
    },

    nextStopSequence(routeId: number): number {
      const row = db
        .prepare(
          'SELECT COALESCE(MAX(sequence_no), 0) AS max_seq FROM dispatch_stops WHERE route_id = ?',
        )
        .get(routeId) as { max_seq: number };
      return row.max_seq + 1;
    },

    addStop(params: {
      routeId: number;
      sequenceNo: number;
      stopType: DispatchStopType;
      binId: number | null;
      householdId: number | null;
      location: string;
      timestamp: string;
    }): void {
      db.exec('BEGIN;');
      try {
        db.prepare(`
          INSERT INTO dispatch_stops (route_id, sequence_no, stop_type, bin_id, household_id, location, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          params.routeId,
          params.sequenceNo,
          params.stopType,
          params.binId,
          params.householdId,
          params.location,
          params.timestamp,
        );
        db.prepare(
          'UPDATE dispatch_routes SET stops_count = stops_count + 1, updated_at = ? WHERE id = ?',
        ).run(params.timestamp, params.routeId);
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    },

    settleStop(params: {
      stopId: number;
      routeId: number;
      status: 'Completed' | 'Skipped';
      completedByUserId: number | null;
      timestamp: string;
    }): DispatchRouteRecord {
      db.exec('BEGIN;');
      try {
        db.prepare(`
          UPDATE dispatch_stops
          SET status = ?, completed_by_user_id = ?, completed_at = ?
          WHERE id = ?
        `).run(params.status, params.completedByUserId, params.timestamp, params.stopId);

        if (params.status === 'Completed') {
          db.prepare(`
            UPDATE dispatch_routes
            SET completed_stops = completed_stops + 1, updated_at = ?
            WHERE id = ?
          `).run(params.timestamp, params.routeId);
        } else {
          db.prepare('UPDATE dispatch_routes SET updated_at = ? WHERE id = ?').run(
            params.timestamp,
            params.routeId,
          );
        }

        db.prepare(`
          UPDATE dispatch_routes
          SET
            status = CASE
              WHEN status = 'En Route'
                AND (SELECT COUNT(*) FROM dispatch_stops
                     WHERE route_id = ? AND status = 'Pending') = 0
              THEN 'Completed'
              ELSE status
            END,
            completed_at = CASE
              WHEN status = 'En Route'
                AND (SELECT COUNT(*) FROM dispatch_stops
                     WHERE route_id = ? AND status = 'Pending') = 0
              THEN ?
              ELSE completed_at
            END,
            updated_at = ?
          WHERE id = ?
        `).run(params.routeId, params.routeId, params.timestamp, params.timestamp, params.routeId);

        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      const updated = this.findRawRouteById(params.routeId);
      if (!updated) {
        throw new Error('Failed to load dispatch route after stop settlement');
      }
      return mapRoute(updated);
    },

    countPendingStops(routeId: number): number {
      const row = db
        .prepare(
          "SELECT COUNT(*) AS count FROM dispatch_stops WHERE route_id = ? AND status = 'Pending'",
        )
        .get(routeId) as { count: number };
      return row.count;
    },
  };
}

export type DispatchRepository = ReturnType<typeof createDispatchRepository>;

export function buildRouteDetail(
  route: DispatchRouteRecord,
  stops: DispatchStopRecord[],
): DispatchRouteDetail {
  return { ...route, stops };
}
