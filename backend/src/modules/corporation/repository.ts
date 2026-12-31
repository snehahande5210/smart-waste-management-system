import type { DatabaseSync } from 'node:sqlite';
import { hashPassword } from '../auth/password.js';
import type { PickupStatus } from '../collections/types.js';
import type {
  CorporationTaskItem,
  HierarchyTierSummary,
  MunicipalCorporationRecord,
  UpdateCorporationInput,
  WardOfficerAssignment,
  WardOperationsSnapshot,
  WorkerAccountLink,
} from './types.js';

interface CorporationRow {
  id: number;
  corporation_name: string;
  authority_head_name: string;
  authority_head_title: string;
  contact_phone: string;
  contact_email: string;
  headquarters_address: string;
  updated_by_name: string | null;
  created_at: string;
  updated_at: string;
}

interface WardRow {
  id: number;
  ward_code: string;
  ward_name: string;
  zone_label: string;
}

interface TaskRow {
  id: number;
  request_code: string;
  household_code: string;
  bin_code: string;
  resident_name: string;
  address: string;
  zone: string;
  waste_type: string;
  notes: string | null;
  status: PickupStatus;
  assigned_worker_id: number | null;
  assigned_worker_name: string | null;
  assigned_vehicle_code: string | null;
  location_sharing_active: number;
  latest_latitude: number | null;
  latest_longitude: number | null;
  location_updated_at: string | null;
  created_at: string;
  completed_at: string | null;
}

function mapCorporation(row: CorporationRow): MunicipalCorporationRecord {
  return {
    id: row.id,
    corporationName: row.corporation_name,
    authorityHeadName: row.authority_head_name,
    authorityHeadTitle: row.authority_head_title,
    contactPhone: row.contact_phone,
    contactEmail: row.contact_email,
    headquartersAddress: row.headquarters_address,
    updatedByName: row.updated_by_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTask(row: TaskRow): CorporationTaskItem {
  return {
    id: row.id,
    requestCode: row.request_code,
    householdCode: row.household_code,
    binCode: row.bin_code,
    residentName: row.resident_name,
    address: row.address,
    zone: row.zone,
    wasteType: row.waste_type,
    notes: row.notes,
    status: row.status,
    assignedWorkerId: row.assigned_worker_id,
    assignedWorkerName: row.assigned_worker_name,
    assignedVehicleCode: row.assigned_vehicle_code,
    locationSharingActive: row.location_sharing_active === 1,
    latestLatitude: row.latest_latitude,
    latestLongitude: row.latest_longitude,
    locationUpdatedAt: row.location_updated_at,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

const TASK_SELECT_SQL = `
  SELECT
    p.id,
    p.request_code,
    h.household_code,
    h.bin_code,
    h.resident_name,
    h.address,
    h.zone,
    p.waste_type,
    p.notes,
    p.status,
    p.assigned_worker_id,
    w.full_name AS assigned_worker_name,
    w.vehicle_code AS assigned_vehicle_code,
    p.location_sharing_active,
    p.latest_latitude,
    p.latest_longitude,
    p.location_updated_at,
    p.created_at,
    p.completed_at
  FROM pickup_requests p
  INNER JOIN households h ON h.id = p.household_id
  LEFT JOIN workers w ON w.id = p.assigned_worker_id
`;

export function createCorporationRepository(db: DatabaseSync) {
  async function seedInitialHierarchyAccounts(): Promise<void> {
    // 1. Seed Municipal Corporation singleton record (Main Authority / Head)
    const corpExists = db
      .prepare('SELECT id FROM municipal_corporation WHERE id = 1')
      .get() as { id: number } | undefined;

    if (!corpExists) {
      db.prepare(`
        INSERT INTO municipal_corporation
          (id, corporation_name, authority_head_name, authority_head_title, contact_phone, contact_email, headquarters_address)
        VALUES
          (1, 'Sangamner Municipal Corporation', 'Dr. Arvind Deshpande', 'Municipal Commissioner (Head)', '+91 2425 225400', 'commissioner@sangamnermc.gov.in', 'Corporation Headquarters, Main Road, Sangamner - 422605')
      `).run();
    }

    // Ensure at least one ward exists before linking officers
    const wardA = db
      .prepare("SELECT id FROM municipal_wards WHERE zone_label = 'Zone A' LIMIT 1")
      .get() as { id: number } | undefined;

    // 2. Seed one demo Ward Officer account (operator role) assigned to Zone A if absent
    const officerEmail = 'officer.zonea@ward4.local';
    const existingOfficer = db
      .prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE')
      .get(officerEmail) as { id: number } | undefined;

    let officerId = existingOfficer?.id;
    if (!officerId) {
      const officerHash = await hashPassword('Officer@Ward4!2026');
      const res = db
        .prepare(`
          INSERT INTO users (email, password_hash, full_name, phone, role, zone, status)
          VALUES (?, ?, 'Prakash Kale (Ward Officer)', '+91 98220 21001', 'operator', 'Zone A', 'active')
        `)
        .run(officerEmail, officerHash);
      officerId = Number(res.lastInsertRowid);
    }
    if (wardA && officerId) {
      db.prepare(`
        INSERT OR IGNORE INTO user_ward_assignments (user_id, ward_id)
        VALUES (?, ?)
      `).run(officerId, wardA.id);
    }

    // 3. Seed one Collection Staff account (worker role) linked to WRK-W4-01 if absent
    const workerEmail = 'staff.rdeshmukh@ward4.local';
    const existingWorkerUser = db
      .prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE')
      .get(workerEmail) as { id: number } | undefined;

    let workerUserId = existingWorkerUser?.id;
    if (!workerUserId) {
      const workerHash = await hashPassword('Staff@Ward4!2026');
      const res = db
        .prepare(`
          INSERT INTO users (email, password_hash, full_name, phone, role, zone, status)
          VALUES (?, ?, 'R. Deshmukh', '+91 98220 31001', 'worker', 'Zone A', 'active')
        `)
        .run(workerEmail, workerHash);
      workerUserId = Number(res.lastInsertRowid);
    }

    const workerRow = db
      .prepare("SELECT id FROM workers WHERE worker_code = 'WRK-W4-01' LIMIT 1")
      .get() as { id: number } | undefined;
    if (workerRow && workerUserId) {
      db.prepare(`
        INSERT OR IGNORE INTO user_worker_links (user_id, worker_id)
        VALUES (?, ?)
      `).run(workerUserId, workerRow.id);
    }
  }

  return {
    seedInitialHierarchyAccounts,

    getCorporation(): MunicipalCorporationRecord {
      const row = db
        .prepare(`
          SELECT
            c.id,
            c.corporation_name,
            c.authority_head_name,
            c.authority_head_title,
            c.contact_phone,
            c.contact_email,
            c.headquarters_address,
            u.full_name AS updated_by_name,
            c.created_at,
            c.updated_at
          FROM municipal_corporation c
          LEFT JOIN users u ON u.id = c.updated_by_user_id
          WHERE c.id = 1
        `)
        .get() as unknown as CorporationRow | undefined;

      if (!row) {
        throw new Error('Municipal corporation record missing');
      }
      return mapCorporation(row);
    },

    updateCorporation(
      input: UpdateCorporationInput,
      updatedByUserId: number,
      timestamp: string,
    ): MunicipalCorporationRecord {
      db.prepare(`
        UPDATE municipal_corporation
        SET
          corporation_name = ?,
          authority_head_name = ?,
          authority_head_title = ?,
          contact_phone = ?,
          contact_email = ?,
          headquarters_address = ?,
          updated_by_user_id = ?,
          updated_at = ?
        WHERE id = 1
      `).run(
        input.corporationName,
        input.authorityHeadName,
        input.authorityHeadTitle,
        input.contactPhone,
        input.contactEmail,
        input.headquartersAddress,
        updatedByUserId,
        timestamp,
      );
      return this.getCorporation();
    },

    getHierarchySummary(): HierarchyTierSummary[] {
      const adminCount = (db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'").get() as { c: number }).c;
      const officerCount = (db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'operator'").get() as { c: number }).c;
      const workerCount = (db.prepare("SELECT COUNT(*) AS c FROM workers WHERE is_active = 1").get() as { c: number }).c;
      const citizenCount = (db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'citizen'").get() as { c: number }).c;

      return [
        {
          level: 1,
          label: 'Municipal Corporation',
          roleKey: 'authority',
          description: 'Main Authority & Head overseeing all departments and wards',
          count: 1,
        },
        {
          level: 2,
          label: 'Municipal Admin',
          roleKey: 'admin',
          description: 'Manages all wards, users, bins, complaints, requests, reports & task assignment',
          count: adminCount,
        },
        {
          level: 3,
          label: 'Ward Officer',
          roleKey: 'operator',
          description: 'Manages operations, bins, complaints, and pickups strictly within assigned ward',
          count: officerCount,
        },
        {
          level: 4,
          label: 'Collection Staff',
          roleKey: 'worker',
          description: 'Views assigned pickup requests and updates live collection status',
          count: workerCount,
        },
        {
          level: 5,
          label: 'Citizen',
          roleKey: 'citizen',
          description: 'Submits QR/portal garbage collection requests and tracks status',
          count: citizenCount,
        },
      ];
    },

    getAssignedWardForUser(
      userId: number,
    ): { wardId: number; wardCode: string; wardName: string; zoneLabel: string } | null {
      const row = db
        .prepare(`
          SELECT w.id AS ward_id, w.ward_code, w.ward_name, w.zone_label
          FROM user_ward_assignments a
          INNER JOIN municipal_wards w ON w.id = a.ward_id
          WHERE a.user_id = ?
        `)
        .get(userId) as
        | { ward_id: number; ward_code: string; ward_name: string; zone_label: string }
        | undefined;
      return row
        ? {
            wardId: row.ward_id,
            wardCode: row.ward_code,
            wardName: row.ward_name,
            zoneLabel: row.zone_label,
          }
        : null;
    },

    getLinkedWorkerForUser(
      userId: number,
    ): { workerId: number; workerCode: string; fullName: string; vehicleCode: string; zone: string } | null {
      const row = db
        .prepare(`
          SELECT w.id AS worker_id, w.worker_code, w.full_name, w.vehicle_code, w.zone
          FROM user_worker_links l
          INNER JOIN workers w ON w.id = l.worker_id
          WHERE l.user_id = ?
        `)
        .get(userId) as
        | { worker_id: number; worker_code: string; full_name: string; vehicle_code: string; zone: string }
        | undefined;
      return row
        ? {
            workerId: row.worker_id,
            workerCode: row.worker_code,
            fullName: row.full_name,
            vehicleCode: row.vehicle_code,
            zone: row.zone,
          }
        : null;
    },

    listWardOfficers(): WardOfficerAssignment[] {
      const rows = db
        .prepare(`
          SELECT
            u.id AS user_id,
            u.full_name,
            u.email,
            u.status,
            w.id AS ward_id,
            w.ward_code,
            w.ward_name,
            w.zone_label
          FROM users u
          LEFT JOIN user_ward_assignments a ON a.user_id = u.id
          LEFT JOIN municipal_wards w ON w.id = a.ward_id
          WHERE u.role = 'operator'
          ORDER BY u.full_name ASC
        `)
        .all() as unknown as Array<{
        user_id: number;
        full_name: string;
        email: string;
        status: string;
        ward_id: number | null;
        ward_code: string | null;
        ward_name: string | null;
        zone_label: string | null;
      }>;
      return rows.map((r) => ({
        userId: r.user_id,
        fullName: r.full_name,
        email: r.email,
        status: r.status,
        wardId: r.ward_id,
        wardCode: r.ward_code,
        wardName: r.ward_name,
        zoneLabel: r.zone_label,
      }));
    },

    listWorkerAccountLinks(): WorkerAccountLink[] {
      const rows = db
        .prepare(`
          SELECT
            u.id AS user_id,
            u.full_name,
            u.email,
            u.status,
            w.id AS worker_id,
            w.worker_code,
            w.vehicle_code,
            w.zone
          FROM users u
          LEFT JOIN user_worker_links l ON l.user_id = u.id
          LEFT JOIN workers w ON w.id = l.worker_id
          WHERE u.role = 'worker'
          ORDER BY u.full_name ASC
        `)
        .all() as unknown as Array<{
        user_id: number;
        full_name: string;
        email: string;
        status: string;
        worker_id: number | null;
        worker_code: string | null;
        vehicle_code: string | null;
        zone: string | null;
      }>;
      return rows.map((r) => ({
        userId: r.user_id,
        fullName: r.full_name,
        email: r.email,
        status: r.status,
        workerId: r.worker_id,
        workerCode: r.worker_code,
        vehicleCode: r.vehicle_code,
        zone: r.zone,
      }));
    },

    listAvailableWorkers(zoneLabel?: string): Array<{ id: number; workerCode: string; fullName: string; vehicleCode: string; zone: string }> {
      const rows = zoneLabel
        ? db.prepare(`
          SELECT id, worker_code, full_name, vehicle_code, zone
          FROM workers
          WHERE is_active = 1 AND zone = ?
          ORDER BY worker_code ASC
        `).all(zoneLabel) as unknown as Array<{ id: number; worker_code: string; full_name: string; vehicle_code: string; zone: string }>
        : db
        .prepare(`
          SELECT id, worker_code, full_name, vehicle_code, zone
          FROM workers
          WHERE is_active = 1
          ORDER BY worker_code ASC
        `)
        .all() as unknown as Array<{ id: number; worker_code: string; full_name: string; vehicle_code: string; zone: string }>;
      return rows.map((r) => ({
        id: r.id,
        workerCode: r.worker_code,
        fullName: r.full_name,
        vehicleCode: r.vehicle_code,
        zone: r.zone,
      }));
    },

    listWards(): Array<{ id: number; wardCode: string; wardName: string; zoneLabel: string }> {
      const rows = db
        .prepare('SELECT id, ward_code, ward_name, zone_label FROM municipal_wards ORDER BY ward_code ASC')
        .all() as unknown as WardRow[];
      return rows.map((r) => ({
        id: r.id,
        wardCode: r.ward_code,
        wardName: r.ward_name,
        zoneLabel: r.zone_label,
      }));
    },

    findWardById(wardId: number): { id: number; wardCode: string; wardName: string; zoneLabel: string } | null {
      const row = db
        .prepare('SELECT id, ward_code, ward_name, zone_label FROM municipal_wards WHERE id = ?')
        .get(wardId) as unknown as WardRow | undefined;
      return row
        ? {
            id: row.id,
            wardCode: row.ward_code,
            wardName: row.ward_name,
            zoneLabel: row.zone_label,
          }
        : null;
    },

    findUserRoleById(userId: number): { id: number; role: string } | null {
      const row = db
        .prepare('SELECT id, role FROM users WHERE id = ?')
        .get(userId) as { id: number; role: string } | undefined;
      return row ?? null;
    },

    workerExists(workerId: number): boolean {
      const row = db
        .prepare('SELECT id FROM workers WHERE id = ? AND is_active = 1')
        .get(workerId) as { id: number } | undefined;
      return row !== undefined;
    },

    assignWardToOfficer(userId: number, wardId: number, zoneLabel: string, assignedByUserId: number): void {
      db.exec('BEGIN;');
      try {
        db.prepare(`
          INSERT INTO user_ward_assignments (user_id, ward_id, assigned_by_user_id)
          VALUES (?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            ward_id = excluded.ward_id,
            assigned_by_user_id = excluded.assigned_by_user_id,
            assigned_at = (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        `).run(userId, wardId, assignedByUserId);

        db.prepare('UPDATE users SET zone = ?, updated_at = (strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\')) WHERE id = ?').run(
          zoneLabel,
          userId,
        );
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    },

    linkUserToWorker(userId: number, workerId: number): void {
      db.exec('BEGIN;');
      try {
        db.prepare('DELETE FROM user_worker_links WHERE worker_id = ?').run(workerId);
        db.prepare(`
          INSERT INTO user_worker_links (user_id, worker_id)
          VALUES (?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            worker_id = excluded.worker_id,
            linked_at = (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        `).run(userId, workerId);
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    },

    getWardSnapshots(zoneFilter?: string): WardOperationsSnapshot[] {
      const wards = zoneFilter
        ? (db
            .prepare('SELECT id, ward_code, ward_name, zone_label FROM municipal_wards WHERE zone_label = ? ORDER BY ward_code ASC')
            .all(zoneFilter) as unknown as WardRow[])
        : (db
            .prepare('SELECT id, ward_code, ward_name, zone_label FROM municipal_wards ORDER BY ward_code ASC')
            .all() as unknown as WardRow[]);

      return wards.map((w) => {
        const binsTotal = (db.prepare('SELECT COUNT(*) AS c FROM smart_bins WHERE zone = ?').get(w.zone_label) as { c: number }).c;
        const binsCritical = (db.prepare("SELECT COUNT(*) AS c FROM smart_bins WHERE zone = ? AND status = 'Critical'").get(w.zone_label) as { c: number }).c;
        const complaintsOpen = (db.prepare("SELECT COUNT(*) AS c FROM complaints WHERE zone = ? AND status IN ('Open', 'Triaged', 'Dispatched')").get(w.zone_label) as { c: number }).c;
        const householdsCount = (db.prepare('SELECT COUNT(*) AS c FROM households WHERE zone = ?').get(w.zone_label) as { c: number }).c;
        const pickupsPending = (db.prepare(`
          SELECT COUNT(*) AS c FROM pickup_requests p
          INNER JOIN households h ON h.id = p.household_id
          WHERE h.zone = ? AND p.status = 'pending'
        `).get(w.zone_label) as { c: number }).c;
        const pickupsAccepted = (db.prepare(`
          SELECT COUNT(*) AS c FROM pickup_requests p
          INNER JOIN households h ON h.id = p.household_id
          WHERE h.zone = ? AND p.status = 'accepted'
        `).get(w.zone_label) as { c: number }).c;
        const pickupsCompleted = (db.prepare(`
          SELECT COUNT(*) AS c FROM pickup_requests p
          INNER JOIN households h ON h.id = p.household_id
          WHERE h.zone = ? AND p.status = 'completed'
        `).get(w.zone_label) as { c: number }).c;
        const staffCount = (db.prepare('SELECT COUNT(*) AS c FROM municipal_staff WHERE ward_id = ?').get(w.id) as { c: number }).c;
        const supervisorsCount = (db.prepare('SELECT COUNT(*) AS c FROM municipal_supervisors WHERE ward_id = ?').get(w.id) as { c: number }).c;

        return {
          wardId: w.id,
          wardCode: w.ward_code,
          wardName: w.ward_name,
          zoneLabel: w.zone_label,
          binsTotal,
          binsCritical,
          complaintsOpen,
          householdsCount,
          pickupsPending,
          pickupsAccepted,
          pickupsCompleted,
          staffCount,
          supervisorsCount,
        };
      });
    },

    getGlobalTotals() {
      return {
        wards: (db.prepare('SELECT COUNT(*) AS c FROM municipal_wards').get() as { c: number }).c,
        users: (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c,
        smartBins: (db.prepare('SELECT COUNT(*) AS c FROM smart_bins').get() as { c: number }).c,
        criticalBins: (db.prepare("SELECT COUNT(*) AS c FROM smart_bins WHERE status = 'Critical'").get() as { c: number }).c,
        openComplaints: (db.prepare("SELECT COUNT(*) AS c FROM complaints WHERE status IN ('Open', 'Triaged', 'Dispatched')").get() as { c: number }).c,
        pendingPickups: (db.prepare("SELECT COUNT(*) AS c FROM pickup_requests WHERE status = 'pending'").get() as { c: number }).c,
        acceptedPickups: (db.prepare("SELECT COUNT(*) AS c FROM pickup_requests WHERE status = 'accepted'").get() as { c: number }).c,
        completedPickups: (db.prepare("SELECT COUNT(*) AS c FROM pickup_requests WHERE status = 'completed'").get() as { c: number }).c,
        recycledKg:
          ((db.prepare('SELECT COALESCE(SUM(weight_kg), 0) AS total FROM recycling_batches').get() as { total: number }).total) ?? 0,
      };
    },

    countCitizenComplaints(userId: number): number {
      return (db.prepare('SELECT COUNT(*) AS c FROM complaints WHERE reported_by_user_id = ?').get(userId) as { c: number }).c;
    },

    listTasksForZone(zoneLabel?: string): CorporationTaskItem[] {
      const rows = zoneLabel
        ? (db
            .prepare(`
              ${TASK_SELECT_SQL}
              WHERE h.zone = ?
              ORDER BY CASE p.status WHEN 'pending' THEN 1 WHEN 'accepted' THEN 2 WHEN 'completed' THEN 3 ELSE 4 END, p.created_at DESC
            `)
            .all(zoneLabel) as unknown as TaskRow[])
        : (db
            .prepare(`
              ${TASK_SELECT_SQL}
              ORDER BY CASE p.status WHEN 'pending' THEN 1 WHEN 'accepted' THEN 2 WHEN 'completed' THEN 3 ELSE 4 END, p.created_at DESC
            `)
            .all() as unknown as TaskRow[]);
      return rows.map(mapTask);
    },

    listTasksForWorker(workerId: number): CorporationTaskItem[] {
      const rows = db
        .prepare(`
          ${TASK_SELECT_SQL}
          WHERE p.assigned_worker_id = ?
          ORDER BY CASE p.status WHEN 'accepted' THEN 1 WHEN 'pending' THEN 2 WHEN 'completed' THEN 3 ELSE 4 END, p.created_at DESC
        `)
        .all(workerId) as unknown as TaskRow[];
      return rows.map(mapTask);
    },

    findTaskById(pickupId: number): CorporationTaskItem | null {
      const row = db
        .prepare(`${TASK_SELECT_SQL} WHERE p.id = ?`)
        .get(pickupId) as unknown as TaskRow | undefined;
      return row ? mapTask(row) : null;
    },

    assignTaskToWorker(pickupId: number, workerId: number, timestamp: string): CorporationTaskItem {
      db.prepare(`
        UPDATE pickup_requests
        SET
          assigned_worker_id = ?,
          status = CASE WHEN status = 'pending' THEN 'accepted' ELSE status END,
          accepted_at = COALESCE(accepted_at, ?),
          updated_at = ?
        WHERE id = ?
      `).run(workerId, timestamp, timestamp, pickupId);
      return this.findTaskById(pickupId)!;
    },

    updateTaskStatus(
      pickupId: number,
      status: Extract<PickupStatus, 'accepted' | 'completed' | 'cancelled'>,
      timestamp: string,
    ): CorporationTaskItem {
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
      } else {
        db.prepare(`
          UPDATE pickup_requests
          SET
            status = 'accepted',
            accepted_at = COALESCE(accepted_at, ?),
            updated_at = ?
          WHERE id = ?
        `).run(timestamp, timestamp, pickupId);
      }
      return this.findTaskById(pickupId)!;
    },

    listBinsForZone(zoneLabel: string) {
      return db
        .prepare('SELECT id, bin_code AS binCode, location, zone, stream, fill_percent AS fillPercent, status FROM smart_bins WHERE zone = ? ORDER BY fill_percent DESC')
        .all(zoneLabel);
    },

    listComplaintsForZone(zoneLabel: string) {
      return db
        .prepare('SELECT id, ticket_no AS ticketNo, category, severity, status, location, zone, summary, created_at AS createdAt FROM complaints WHERE zone = ? ORDER BY created_at DESC LIMIT 50')
        .all(zoneLabel);
    },
  };
}

export type CorporationRepository = ReturnType<typeof createCorporationRepository>;
