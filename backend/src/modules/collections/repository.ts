import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  AdminPickupRecord,
  CitizenPickupSummary,
  CreateHouseholdInput,
  HouseholdRecord,
  HouseholdWasteStream,
  LocationPoint,
  PickupStatus,
  PickupWasteType,
  WorkerRecord,
} from './types.js';

interface HouseholdRow {
  id: number;
  household_code: string;
  bin_code: string;
  qr_token: string;
  resident_name: string;
  address: string;
  zone: string;
  waste_stream: HouseholdWasteStream;
  active_pickup_count: number;
  created_at: string;
  updated_at: string;
}

interface WorkerRow {
  id: number;
  worker_code: string;
  full_name: string;
  vehicle_code: string;
  zone: string;
  is_active: number;
}

interface PickupJoinedRow {
  id: number;
  request_code: string;
  household_id: number;
  household_code: string;
  bin_code: string;
  resident_name: string;
  address: string;
  zone: string;
  waste_type: PickupWasteType;
  notes: string | null;
  status: PickupStatus;
  assigned_worker_id: number | null;
  assigned_worker_code: string | null;
  assigned_worker_name: string | null;
  assigned_vehicle_code: string | null;
  tracking_token_hash: string;
  location_consent_granted: number;
  location_sharing_active: number;
  latest_latitude: number | null;
  latest_longitude: number | null;
  latest_accuracy_m: number | null;
  location_updated_at: string | null;
  location_stopped_at: string | null;
  accepted_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface LocationLogRow {
  latitude: number;
  longitude: number;
  accuracy_m: number | null;
  recorded_at: string;
}

function mapHousehold(row: HouseholdRow): HouseholdRecord {
  return {
    id: row.id,
    householdCode: row.household_code,
    binCode: row.bin_code,
    qrToken: row.qr_token,
    residentName: row.resident_name,
    address: row.address,
    zone: row.zone,
    wasteStream: row.waste_stream,
    activePickupCount: row.active_pickup_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapWorker(row: WorkerRow): WorkerRecord {
  return {
    id: row.id,
    workerCode: row.worker_code,
    fullName: row.full_name,
    vehicleCode: row.vehicle_code,
    zone: row.zone,
    isActive: row.is_active === 1,
  };
}

export function mapCitizenPickup(row: PickupJoinedRow): CitizenPickupSummary {
  return {
    id: row.id,
    requestCode: row.request_code,
    householdCode: row.household_code,
    binCode: row.bin_code,
    wasteType: row.waste_type,
    notes: row.notes,
    status: row.status,
    assignedWorkerName: row.assigned_worker_name,
    assignedVehicleCode: row.assigned_vehicle_code,
    locationConsentGranted: row.location_consent_granted === 1,
    locationSharingActive: row.location_sharing_active === 1,
    locationUpdatedAt: row.location_updated_at,
    locationStoppedAt: row.location_stopped_at,
    acceptedAt: row.accepted_at,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAdminPickup(row: PickupJoinedRow): AdminPickupRecord {
  const latestLocation: LocationPoint | null =
    row.latest_latitude !== null && row.latest_longitude !== null && row.location_updated_at
      ? {
          latitude: row.latest_latitude,
          longitude: row.latest_longitude,
          accuracyMeters: row.latest_accuracy_m,
          recordedAt: row.location_updated_at,
        }
      : null;

  return {
    ...mapCitizenPickup(row),
    householdId: row.household_id,
    residentName: row.resident_name,
    address: row.address,
    zone: row.zone,
    assignedWorkerId: row.assigned_worker_id,
    assignedWorkerCode: row.assigned_worker_code,
    latestLocation,
  };
}

const PICKUP_SELECT_SQL = `
  SELECT
    p.id,
    p.request_code,
    p.household_id,
    h.household_code,
    h.bin_code,
    h.resident_name,
    h.address,
    h.zone,
    p.waste_type,
    p.notes,
    p.status,
    p.assigned_worker_id,
    w.worker_code AS assigned_worker_code,
    w.full_name AS assigned_worker_name,
    w.vehicle_code AS assigned_vehicle_code,
    p.tracking_token_hash,
    p.location_consent_granted,
    p.location_sharing_active,
    p.latest_latitude,
    p.latest_longitude,
    p.latest_accuracy_m,
    p.location_updated_at,
    p.location_stopped_at,
    p.accepted_at,
    p.completed_at,
    p.created_at,
    p.updated_at
  FROM pickup_requests p
  INNER JOIN households h ON h.id = p.household_id
  LEFT JOIN workers w ON w.id = p.assigned_worker_id
`;

const INITIAL_HOUSEHOLDS: ReadonlyArray<Omit<CreateHouseholdInput, 'wasteStream'> & { wasteStream: HouseholdWasteStream }> = [
  {
    householdCode: 'HH-W4-101',
    binCode: 'W4-HB-101',
    residentName: 'Patil Residence',
    address: 'Plot 12, Main Market Lane, Ward 4',
    zone: 'Zone A',
    wasteStream: 'Wet & Dry',
  },
  {
    householdCode: 'HH-W4-102',
    binCode: 'W4-HB-102',
    residentName: 'Deshmukh Home',
    address: '18 Shivaji Chowk East, Ward 4',
    zone: 'Zone A',
    wasteStream: 'Wet & Dry',
  },
  {
    householdCode: 'HH-W4-103',
    binCode: 'W4-HB-103',
    residentName: 'Joshi Apartment',
    address: 'Flat 2B, Pravara Colony, Ward 4',
    zone: 'Zone B',
    wasteStream: 'Recyclable',
  },
  {
    householdCode: 'HH-W4-104',
    binCode: 'W4-HB-104',
    residentName: 'Kadam Residence',
    address: '7 Municipal School Road, Ward 4',
    zone: 'Zone B',
    wasteStream: 'Wet & Dry',
  },
  {
    householdCode: 'HH-W4-105',
    binCode: 'W4-HB-105',
    residentName: 'Sawant Family',
    address: '24 Ganesh Nagar Cross, Ward 4',
    zone: 'Zone C',
    wasteStream: 'Wet',
  },
  {
    householdCode: 'HH-W4-106',
    binCode: 'W4-HB-106',
    residentName: 'More Residence',
    address: '5 Depot Lane Corner, Ward 4',
    zone: 'Zone C',
    wasteStream: 'Dry',
  },
];

const INITIAL_WORKERS = [
  { workerCode: 'WRK-W4-01', fullName: 'R. Deshmukh', vehicleCode: 'MH-17-CV-4412', zone: 'Zone A' },
  { workerCode: 'WRK-W4-02', fullName: 'S. Shinde', vehicleCode: 'MH-17-CV-4418', zone: 'Zone B' },
  { workerCode: 'WRK-W4-03', fullName: 'A. Pawar', vehicleCode: 'MH-17-CV-4425', zone: 'Zone C' },
  { workerCode: 'WRK-W4-04', fullName: 'M. Kulkarni', vehicleCode: 'MH-17-CV-4431', zone: 'All Zones' },
] as const;

export function createCollectionsRepository(db: DatabaseSync) {
  function seedReferenceData(): void {
    const existingHouseholds = db
      .prepare('SELECT COUNT(*) AS count FROM households')
      .get() as { count: number };

    if (existingHouseholds.count === 0) {
      const insertHousehold = db.prepare(`
        INSERT OR IGNORE INTO households
          (household_code, bin_code, qr_token, resident_name, address, zone, waste_stream)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const hh of INITIAL_HOUSEHOLDS) {
        insertHousehold.run(
          hh.householdCode,
          hh.binCode,
          crypto.randomBytes(16).toString('hex'),
          hh.residentName,
          hh.address,
          hh.zone,
          hh.wasteStream,
        );
      }
    }

    const existingWorkers = db
      .prepare('SELECT COUNT(*) AS count FROM workers')
      .get() as { count: number };

    if (existingWorkers.count === 0) {
      const insertWorker = db.prepare(`
        INSERT OR IGNORE INTO workers (worker_code, full_name, vehicle_code, zone)
        VALUES (?, ?, ?, ?)
      `);
      for (const worker of INITIAL_WORKERS) {
        insertWorker.run(worker.workerCode, worker.fullName, worker.vehicleCode, worker.zone);
      }
    }
  }

  return {
    seedReferenceData,

    listHouseholds(): HouseholdRecord[] {
      const rows = db
        .prepare(`
          SELECT
            h.id,
            h.household_code,
            h.bin_code,
            h.qr_token,
            h.resident_name,
            h.address,
            h.zone,
            h.waste_stream,
            h.created_at,
            h.updated_at,
            (
              SELECT COUNT(*)
              FROM pickup_requests p
              WHERE p.household_id = h.id AND p.status IN ('pending', 'accepted')
            ) AS active_pickup_count
          FROM households h
          ORDER BY h.household_code ASC
        `)
        .all() as unknown as HouseholdRow[];

      return rows.map(mapHousehold);
    },

    findHouseholdByQrToken(qrToken: string): HouseholdRecord | null {
      const row = db
        .prepare(`
          SELECT
            h.id,
            h.household_code,
            h.bin_code,
            h.qr_token,
            h.resident_name,
            h.address,
            h.zone,
            h.waste_stream,
            h.created_at,
            h.updated_at,
            (
              SELECT COUNT(*)
              FROM pickup_requests p
              WHERE p.household_id = h.id AND p.status IN ('pending', 'accepted')
            ) AS active_pickup_count
          FROM households h
          WHERE h.qr_token = ?
        `)
        .get(qrToken) as unknown as HouseholdRow | undefined;

      return row ? mapHousehold(row) : null;
    },

    createHousehold(input: CreateHouseholdInput, qrToken: string): HouseholdRecord {
      const result = db
        .prepare(`
          INSERT INTO households
            (household_code, bin_code, qr_token, resident_name, address, zone, waste_stream)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          input.householdCode,
          input.binCode,
          qrToken,
          input.residentName,
          input.address,
          input.zone,
          input.wasteStream,
        );

      const id = Number(result.lastInsertRowid);
      const row = db
        .prepare(`
          SELECT
            id, household_code, bin_code, qr_token, resident_name, address, zone, waste_stream,
            0 AS active_pickup_count, created_at, updated_at
          FROM households
          WHERE id = ?
        `)
        .get(id) as unknown as HouseholdRow;

      return mapHousehold(row);
    },

    listWorkers(): WorkerRecord[] {
      const rows = db
        .prepare(`
          SELECT id, worker_code, full_name, vehicle_code, zone, is_active
          FROM workers
          WHERE is_active = 1
          ORDER BY worker_code ASC
        `)
        .all() as unknown as WorkerRow[];

      return rows.map(mapWorker);
    },

    findWorkerById(id: number): WorkerRecord | null {
      const row = db
        .prepare(`
          SELECT id, worker_code, full_name, vehicle_code, zone, is_active
          FROM workers
          WHERE id = ? AND is_active = 1
        `)
        .get(id) as unknown as WorkerRow | undefined;

      return row ? mapWorker(row) : null;
    },

    findActivePickupByHouseholdId(householdId: number): PickupJoinedRow | null {
      const row = db
        .prepare(`
          ${PICKUP_SELECT_SQL}
          WHERE p.household_id = ? AND p.status IN ('pending', 'accepted')
          ORDER BY p.id DESC
          LIMIT 1
        `)
        .get(householdId) as unknown as PickupJoinedRow | undefined;

      return row ?? null;
    },

    findPickupRawById(id: number): PickupJoinedRow | null {
      const row = db
        .prepare(`${PICKUP_SELECT_SQL} WHERE p.id = ?`)
        .get(id) as unknown as PickupJoinedRow | undefined;

      return row ?? null;
    },

    createPickupRequest(params: {
      householdId: number;
      requestCode: string;
      wasteType: PickupWasteType;
      notes: string | null;
      trackingTokenHash: string;
    }): PickupJoinedRow {
      const result = db
        .prepare(`
          INSERT INTO pickup_requests
            (request_code, household_id, waste_type, notes, tracking_token_hash)
          VALUES (?, ?, ?, ?, ?)
        `)
        .run(
          params.requestCode,
          params.householdId,
          params.wasteType,
          params.notes,
          params.trackingTokenHash,
        );

      const id = Number(result.lastInsertRowid);
      const row = this.findPickupRawById(id);
      if (!row) {
        throw new Error('Failed to load created pickup request');
      }
      return row;
    },

    recordPickupLocation(params: {
      pickupId: number;
      latitude: number;
      longitude: number;
      accuracyMeters: number | null;
      recordedAt: string;
    }): PickupJoinedRow {
      db.exec('BEGIN;');
      try {
        db.prepare(`
          UPDATE pickup_requests
          SET
            location_consent_granted = 1,
            location_sharing_active = 1,
            latest_latitude = ?,
            latest_longitude = ?,
            latest_accuracy_m = ?,
            location_updated_at = ?,
            location_stopped_at = NULL,
            updated_at = ?
          WHERE id = ?
        `).run(
          params.latitude,
          params.longitude,
          params.accuracyMeters,
          params.recordedAt,
          params.recordedAt,
          params.pickupId,
        );

        db.prepare(`
          INSERT INTO pickup_location_logs (pickup_request_id, latitude, longitude, accuracy_m, recorded_at)
          VALUES (?, ?, ?, ?, ?)
        `).run(
          params.pickupId,
          params.latitude,
          params.longitude,
          params.accuracyMeters,
          params.recordedAt,
        );

        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      const row = this.findPickupRawById(params.pickupId);
      if (!row) {
        throw new Error('Failed to load updated pickup request');
      }
      return row;
    },

    stopPickupLocation(pickupId: number, stoppedAt: string): PickupJoinedRow {
      db.prepare(`
        UPDATE pickup_requests
        SET
          location_sharing_active = 0,
          location_stopped_at = ?,
          updated_at = ?
        WHERE id = ?
      `).run(stoppedAt, stoppedAt, pickupId);

      const row = this.findPickupRawById(pickupId);
      if (!row) {
        throw new Error('Failed to load pickup request after stopping location sharing');
      }
      return row;
    },

    listPickups(statusFilter?: PickupStatus): AdminPickupRecord[] {
      const rows = statusFilter
        ? (db
            .prepare(`
              ${PICKUP_SELECT_SQL}
              WHERE p.status = ?
              ORDER BY p.location_sharing_active DESC, p.created_at DESC
            `)
            .all(statusFilter) as unknown as PickupJoinedRow[])
        : (db
            .prepare(`
              ${PICKUP_SELECT_SQL}
              ORDER BY
                CASE p.status
                  WHEN 'pending' THEN 1
                  WHEN 'accepted' THEN 2
                  WHEN 'completed' THEN 3
                  ELSE 4
                END,
                p.location_sharing_active DESC,
                p.created_at DESC
            `)
            .all() as unknown as PickupJoinedRow[]);

      return rows.map(mapAdminPickup);
    },

    getAdminPickupById(id: number): AdminPickupRecord | null {
      const row = this.findPickupRawById(id);
      return row ? mapAdminPickup(row) : null;
    },

    getPickupLocationHistory(pickupId: number, limit = 50): LocationPoint[] {
      const rows = db
        .prepare(`
          SELECT latitude, longitude, accuracy_m, recorded_at
          FROM pickup_location_logs
          WHERE pickup_request_id = ?
          ORDER BY id DESC
          LIMIT ?
        `)
        .all(pickupId, limit) as unknown as LocationLogRow[];

      return rows
        .reverse()
        .map((r) => ({
          latitude: r.latitude,
          longitude: r.longitude,
          accuracyMeters: r.accuracy_m,
          recordedAt: r.recorded_at,
        }));
    },

    assignWorker(pickupId: number, workerId: number, timestamp: string): AdminPickupRecord {
      db.prepare(`
        UPDATE pickup_requests
        SET
          assigned_worker_id = ?,
          status = CASE WHEN status = 'pending' THEN 'accepted' ELSE status END,
          accepted_at = COALESCE(accepted_at, ?),
          updated_at = ?
        WHERE id = ?
      `).run(workerId, timestamp, timestamp, pickupId);

      const updated = this.getAdminPickupById(pickupId);
      if (!updated) {
        throw new Error('Failed to load pickup after worker assignment');
      }
      return updated;
    },

    updatePickupStatus(pickupId: number, status: PickupStatus, timestamp: string): AdminPickupRecord {
      if (status === 'completed' || status === 'cancelled') {
        db.prepare(`
          UPDATE pickup_requests
          SET
            status = ?,
            completed_at = CASE WHEN ? = 'completed' THEN COALESCE(completed_at, ?) ELSE completed_at END,
            location_sharing_active = 0,
            location_stopped_at = CASE WHEN location_sharing_active = 1 THEN ? ELSE location_stopped_at END,
            updated_at = ?
          WHERE id = ?
        `).run(status, status, timestamp, timestamp, timestamp, pickupId);
      } else if (status === 'accepted') {
        db.prepare(`
          UPDATE pickup_requests
          SET
            status = 'accepted',
            accepted_at = COALESCE(accepted_at, ?),
            updated_at = ?
          WHERE id = ?
        `).run(timestamp, timestamp, pickupId);
      } else {
        db.prepare(`
          UPDATE pickup_requests
          SET status = ?, updated_at = ?
          WHERE id = ?
        `).run(status, timestamp, pickupId);
      }

      const updated = this.getAdminPickupById(pickupId);
      if (!updated) {
        throw new Error('Failed to load pickup after status update');
      }
      return updated;
    },

    createAdminSession(tokenHash: string, expiresAt: string): void {
      db.prepare(`
        INSERT INTO admin_sessions (token_hash, expires_at)
        VALUES (?, ?)
      `).run(tokenHash, expiresAt);
    },

    findActiveAdminSession(tokenHash: string, nowIso: string): { tokenHash: string; expiresAt: string } | null {
      const row = db
        .prepare(`
          SELECT token_hash, expires_at
          FROM admin_sessions
          WHERE token_hash = ? AND expires_at > ?
        `)
        .get(tokenHash, nowIso) as { token_hash: string; expires_at: string } | undefined;

      return row ? { tokenHash: row.token_hash, expiresAt: row.expires_at } : null;
    },

    deleteAdminSession(tokenHash: string): void {
      db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash);
    },

    pruneExpiredAdminSessions(nowIso: string): void {
      db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').run(nowIso);
    },
  };
}

export type CollectionsRepository = ReturnType<typeof createCollectionsRepository>;
