import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  CreateAdminInput,
  CreateStaffInput,
  CreateSupervisorInput,
  ListFilterQuery,
  MunicipalAdminRecord,
  MunicipalDepartmentRecord,
  MunicipalOverviewSummary,
  MunicipalStaffRecord,
  MunicipalSupervisorRecord,
  MunicipalWardRecord,
  UpdateAdminInput,
  UpdateDepartmentInput,
  UpdateStaffInput,
  UpdateSupervisorInput,
  WorkStatus,
} from './types.js';

interface DepartmentRow {
  id: number;
  department_name: string;
  council_name: string;
  contact_phone: string;
  contact_email: string;
  office_address: string;
  updated_by_name: string | null;
  created_at: string;
  updated_at: string;
}

interface WardRow {
  id: number;
  ward_code: string;
  ward_name: string;
  zone_label: string;
  supervisor_count: number;
  staff_count: number;
}

interface AdminRow {
  id: number;
  admin_code: string;
  user_id: number | null;
  department_id: number;
  admin_name: string;
  email: string;
  contact_number: string | null;
  role_title: string;
  responsibilities: string;
  status: WorkStatus;
  supervisors_count: number;
  created_at: string;
  updated_at: string;
}

interface SupervisorRow {
  id: number;
  supervisor_code: string;
  department_id: number;
  admin_id: number | null;
  admin_name: string | null;
  admin_code: string | null;
  ward_id: number;
  ward_code: string;
  ward_name: string;
  zone_label: string;
  supervisor_name: string;
  contact_number: string;
  email: string | null;
  status: WorkStatus;
  staff_count: number;
  created_at: string;
  updated_at: string;
}

interface StaffRow {
  id: number;
  staff_code: string;
  department_id: number;
  ward_id: number;
  ward_code: string;
  ward_name: string;
  zone_label: string;
  supervisor_id: number | null;
  supervisor_code: string | null;
  supervisor_name: string | null;
  staff_name: string;
  contact_number: string;
  assigned_role: string;
  work_status: WorkStatus;
  created_at: string;
  updated_at: string;
}

function mapDepartment(row: DepartmentRow): MunicipalDepartmentRecord {
  return {
    id: row.id,
    departmentName: row.department_name,
    councilName: row.council_name,
    contactPhone: row.contact_phone,
    contactEmail: row.contact_email,
    officeAddress: row.office_address,
    updatedByName: row.updated_by_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapWard(row: WardRow): MunicipalWardRecord {
  return {
    id: row.id,
    wardCode: row.ward_code,
    wardName: row.ward_name,
    zoneLabel: row.zone_label,
    supervisorCount: row.supervisor_count,
    staffCount: row.staff_count,
  };
}

function mapAdmin(row: AdminRow): MunicipalAdminRecord {
  return {
    id: row.id,
    adminCode: row.admin_code,
    userId: row.user_id,
    departmentId: row.department_id,
    adminName: row.admin_name,
    email: row.email,
    contactNumber: row.contact_number,
    roleTitle: row.role_title,
    responsibilities: row.responsibilities,
    status: row.status,
    supervisorsCount: row.supervisors_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSupervisor(row: SupervisorRow): MunicipalSupervisorRecord {
  return {
    id: row.id,
    supervisorCode: row.supervisor_code,
    departmentId: row.department_id,
    adminId: row.admin_id,
    adminName: row.admin_name,
    adminCode: row.admin_code,
    wardId: row.ward_id,
    wardCode: row.ward_code,
    wardName: row.ward_name,
    zoneLabel: row.zone_label,
    supervisorName: row.supervisor_name,
    contactNumber: row.contact_number,
    email: row.email,
    status: row.status,
    staffCount: row.staff_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapStaff(row: StaffRow): MunicipalStaffRecord {
  return {
    id: row.id,
    staffCode: row.staff_code,
    departmentId: row.department_id,
    wardId: row.ward_id,
    wardCode: row.ward_code,
    wardName: row.ward_name,
    zoneLabel: row.zone_label,
    supervisorId: row.supervisor_id,
    supervisorCode: row.supervisor_code,
    supervisorName: row.supervisor_name,
    staffName: row.staff_name,
    contactNumber: row.contact_number,
    assignedRole: row.assigned_role,
    workStatus: row.work_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const ADMIN_SELECT_SQL = `
  SELECT
    a.id,
    a.admin_code,
    a.user_id,
    a.department_id,
    a.admin_name,
    a.email,
    a.contact_number,
    a.role_title,
    a.responsibilities,
    a.status,
    a.created_at,
    a.updated_at,
    (SELECT COUNT(*) FROM municipal_supervisors s WHERE s.admin_id = a.id) AS supervisors_count
  FROM municipal_admins a
`;

const SUPERVISOR_SELECT_SQL = `
  SELECT
    s.id,
    s.supervisor_code,
    s.department_id,
    s.admin_id,
    a.admin_name,
    a.admin_code,
    s.ward_id,
    w.ward_code,
    w.ward_name,
    w.zone_label,
    s.supervisor_name,
    s.contact_number,
    s.email,
    s.status,
    s.created_at,
    s.updated_at,
    (SELECT COUNT(*) FROM municipal_staff st WHERE st.supervisor_id = s.id) AS staff_count
  FROM municipal_supervisors s
  INNER JOIN municipal_wards w ON w.id = s.ward_id
  LEFT JOIN municipal_admins a ON a.id = s.admin_id
`;

const STAFF_SELECT_SQL = `
  SELECT
    st.id,
    st.staff_code,
    st.department_id,
    st.ward_id,
    w.ward_code,
    w.ward_name,
    w.zone_label,
    st.supervisor_id,
    s.supervisor_code,
    s.supervisor_name,
    st.staff_name,
    st.contact_number,
    st.assigned_role,
    st.work_status,
    st.created_at,
    st.updated_at
  FROM municipal_staff st
  INNER JOIN municipal_wards w ON w.id = st.ward_id
  LEFT JOIN municipal_supervisors s ON s.id = st.supervisor_id
`;

export function createStaffRepository(db: DatabaseSync) {
  function seedInitialData(): void {
    db.exec('BEGIN;');
    try {
      const deptExists = db
        .prepare('SELECT id FROM municipal_department WHERE id = 1')
        .get() as { id: number } | undefined;

      if (!deptExists) {
        db.prepare(`
          INSERT INTO municipal_department
            (id, department_name, council_name, contact_phone, contact_email, office_address)
          VALUES
            (1, 'Solid Waste Management Department', 'Sangamner Municipal Council', '+91 2425 225410', 'swm@sangamnermc.gov.in', 'Sanitation Wing, Municipal Council Bhavan, Sangamner - 422605')
        `).run();
      }

      const wardCount = db
        .prepare('SELECT COUNT(*) AS count FROM municipal_wards')
        .get() as { count: number };

      if (wardCount.count === 0) {
        const insertWard = db.prepare(`
          INSERT OR IGNORE INTO municipal_wards (ward_code, ward_name, zone_label, department_id)
          VALUES (?, ?, ?, 1)
        `);
        insertWard.run('WARD-4-A', 'Main Market & Shivaji Chowk', 'Zone A');
        insertWard.run('WARD-4-B', 'Pravara Colony & School Road', 'Zone B');
        insertWard.run('WARD-4-C', 'Ganesh Nagar & Depot Lane', 'Zone C');
      }

      const adminCount = db
        .prepare('SELECT COUNT(*) AS count FROM municipal_admins')
        .get() as { count: number };

      if (adminCount.count === 0) {
        const authAdmin = db
          .prepare("SELECT id, full_name, email, phone FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1")
          .get() as { id: number; full_name: string; email: string; phone: string | null } | undefined;

        db.prepare(`
          INSERT OR IGNORE INTO municipal_admins
            (admin_code, user_id, department_id, admin_name, email, contact_number, role_title, responsibilities, status)
          VALUES (?, ?, 1, ?, ?, ?, ?, ?, 'Active')
        `).run(
          'ADM-W4-001',
          authAdmin?.id ?? null,
          authAdmin?.full_name ?? 'Ward 4 Administrator',
          authAdmin?.email ?? 'admin@ward4.local',
          authAdmin?.phone ?? '+91 98220 10001',
          'Chief Municipal Sanitation Admin',
          'Ward-wide SWM oversight, staff & supervisor allocation, complaint escalation, and recycling compliance.',
        );
      }

      const supCount = db
        .prepare('SELECT COUNT(*) AS count FROM municipal_supervisors')
        .get() as { count: number };

      if (supCount.count === 0) {
        const defaultAdmin = db
          .prepare('SELECT id FROM municipal_admins ORDER BY id ASC LIMIT 1')
          .get() as { id: number } | undefined;
        const findWard = db.prepare('SELECT id FROM municipal_wards WHERE zone_label = ?');
        const wardA = findWard.get('Zone A') as { id: number } | undefined;
        const wardB = findWard.get('Zone B') as { id: number } | undefined;
        const wardC = findWard.get('Zone C') as { id: number } | undefined;

        const insertSup = db.prepare(`
          INSERT OR IGNORE INTO municipal_supervisors
            (supervisor_code, department_id, admin_id, ward_id, supervisor_name, contact_number, email, status)
          VALUES (?, 1, ?, ?, ?, ?, ?, 'Active')
        `);
        if (wardA) {
          insertSup.run('SUP-W4-001', defaultAdmin?.id ?? null, wardA.id, 'Prakash Kale', '+91 98220 21001', 'p.kale@sangamnermc.gov.in');
        }
        if (wardB) {
          insertSup.run('SUP-W4-002', defaultAdmin?.id ?? null, wardB.id, 'Sunita Jadhav', '+91 98220 21002', 's.jadhav@sangamnermc.gov.in');
        }
        if (wardC) {
          insertSup.run('SUP-W4-003', defaultAdmin?.id ?? null, wardC.id, 'Nitin Bhosale', '+91 98220 21003', 'n.bhosale@sangamnermc.gov.in');
        }
      }

      const staffCount = db
        .prepare('SELECT COUNT(*) AS count FROM municipal_staff')
        .get() as { count: number };

      if (staffCount.count === 0) {
        const findWard = db.prepare('SELECT id FROM municipal_wards WHERE zone_label = ?');
        const findSup = db.prepare('SELECT id FROM municipal_supervisors WHERE supervisor_code = ?');
        const wardA = findWard.get('Zone A') as { id: number } | undefined;
        const wardB = findWard.get('Zone B') as { id: number } | undefined;
        const wardC = findWard.get('Zone C') as { id: number } | undefined;
        const sup1 = findSup.get('SUP-W4-001') as { id: number } | undefined;
        const sup2 = findSup.get('SUP-W4-002') as { id: number } | undefined;
        const sup3 = findSup.get('SUP-W4-003') as { id: number } | undefined;

        const insertStaff = db.prepare(`
          INSERT OR IGNORE INTO municipal_staff
            (staff_code, department_id, ward_id, supervisor_id, staff_name, contact_number, assigned_role, work_status)
          VALUES (?, 1, ?, ?, ?, ?, ?, ?)
        `);
        if (wardA) {
          insertStaff.run('STF-W4-001', wardA.id, sup1?.id ?? null, 'R. Deshmukh', '+91 98220 31001', 'Tipper Driver', 'Active');
          insertStaff.run('STF-W4-002', wardA.id, sup1?.id ?? null, 'V. Gite', '+91 98220 31002', 'Collection Worker', 'Active');
        }
        if (wardB) {
          insertStaff.run('STF-W4-003', wardB.id, sup2?.id ?? null, 'S. Shinde', '+91 98220 31003', 'Tipper Driver', 'Active');
          insertStaff.run('STF-W4-004', wardB.id, sup2?.id ?? null, 'M. Kulkarni', '+91 98220 31004', 'Segregation Helper', 'Active');
        }
        if (wardC) {
          insertStaff.run('STF-W4-005', wardC.id, sup3?.id ?? null, 'A. Pawar', '+91 98220 31005', 'Collection Worker', 'Active');
          insertStaff.run('STF-W4-006', wardC.id, sup3?.id ?? null, 'K. Thorat', '+91 98220 31006', 'Loader', 'Inactive');
        }
      }

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  return {
    seedInitialData,

    getDepartment(): MunicipalDepartmentRecord {
      const row = db
        .prepare(`
          SELECT
            d.id,
            d.department_name,
            d.council_name,
            d.contact_phone,
            d.contact_email,
            d.office_address,
            u.full_name AS updated_by_name,
            d.created_at,
            d.updated_at
          FROM municipal_department d
          LEFT JOIN users u ON u.id = d.updated_by_user_id
          WHERE d.id = 1
        `)
        .get() as unknown as DepartmentRow | undefined;

      if (!row) {
        throw new Error('Municipal department record missing');
      }
      return mapDepartment(row);
    },

    updateDepartment(
      input: UpdateDepartmentInput,
      updatedByUserId: number,
      timestamp: string,
    ): MunicipalDepartmentRecord {
      db.prepare(`
        UPDATE municipal_department
        SET
          department_name = ?,
          council_name = ?,
          contact_phone = ?,
          contact_email = ?,
          office_address = ?,
          updated_by_user_id = ?,
          updated_at = ?
        WHERE id = 1
      `).run(
        input.departmentName,
        input.councilName,
        input.contactPhone,
        input.contactEmail,
        input.officeAddress,
        updatedByUserId,
        timestamp,
      );
      return this.getDepartment();
    },

    listWards(): MunicipalWardRecord[] {
      const rows = db
        .prepare(`
          SELECT
            w.id,
            w.ward_code,
            w.ward_name,
            w.zone_label,
            (SELECT COUNT(*) FROM municipal_supervisors s WHERE s.ward_id = w.id) AS supervisor_count,
            (SELECT COUNT(*) FROM municipal_staff st WHERE st.ward_id = w.id) AS staff_count
          FROM municipal_wards w
          ORDER BY w.ward_code ASC
        `)
        .all() as unknown as WardRow[];
      return rows.map(mapWard);
    },

    wardExists(wardId: number): boolean {
      const row = db
        .prepare('SELECT id FROM municipal_wards WHERE id = ?')
        .get(wardId) as { id: number } | undefined;
      return row !== undefined;
    },

    adminExists(adminId: number): boolean {
      const row = db
        .prepare('SELECT id FROM municipal_admins WHERE id = ?')
        .get(adminId) as { id: number } | undefined;
      return row !== undefined;
    },

    supervisorExists(supervisorId: number): boolean {
      const row = db
        .prepare('SELECT id FROM municipal_supervisors WHERE id = ?')
        .get(supervisorId) as { id: number } | undefined;
      return row !== undefined;
    },

    getSummary(): MunicipalOverviewSummary {
      const totalWards = (db.prepare('SELECT COUNT(*) AS c FROM municipal_wards').get() as { c: number }).c;
      const totalAdmins = (db.prepare('SELECT COUNT(*) AS c FROM municipal_admins').get() as { c: number }).c;
      const activeAdmins = (db.prepare("SELECT COUNT(*) AS c FROM municipal_admins WHERE status = 'Active'").get() as { c: number }).c;
      const totalSupervisors = (db.prepare('SELECT COUNT(*) AS c FROM municipal_supervisors').get() as { c: number }).c;
      const activeSupervisors = (db.prepare("SELECT COUNT(*) AS c FROM municipal_supervisors WHERE status = 'Active'").get() as { c: number }).c;
      const totalStaff = (db.prepare('SELECT COUNT(*) AS c FROM municipal_staff').get() as { c: number }).c;
      const activeStaff = (db.prepare("SELECT COUNT(*) AS c FROM municipal_staff WHERE work_status = 'Active'").get() as { c: number }).c;

      return {
        totalWards,
        totalAdmins,
        activeAdmins,
        totalSupervisors,
        activeSupervisors,
        totalStaff,
        activeStaff,
        inactiveStaff: totalStaff - activeStaff,
      };
    },

    // ---- Admins ----

    listAdmins(search?: string): MunicipalAdminRecord[] {
      const rows = search
        ? (db
            .prepare(`
              ${ADMIN_SELECT_SQL}
              WHERE a.admin_code LIKE ? OR a.admin_name LIKE ? OR a.email LIKE ? OR a.role_title LIKE ?
              ORDER BY a.admin_code ASC
            `)
            .all(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`) as unknown as AdminRow[])
        : (db
            .prepare(`${ADMIN_SELECT_SQL} ORDER BY a.admin_code ASC`)
            .all() as unknown as AdminRow[]);
      return rows.map(mapAdmin);
    },

    findAdminById(id: number): MunicipalAdminRecord | null {
      const row = db
        .prepare(`${ADMIN_SELECT_SQL} WHERE a.id = ?`)
        .get(id) as unknown as AdminRow | undefined;
      return row ? mapAdmin(row) : null;
    },

    createAdmin(input: CreateAdminInput): MunicipalAdminRecord {
      const result = db
        .prepare(`
          INSERT INTO municipal_admins
            (admin_code, department_id, admin_name, email, contact_number, role_title, responsibilities, status)
          VALUES (?, 1, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          input.adminCode,
          input.adminName,
          input.email,
          input.contactNumber,
          input.roleTitle,
          input.responsibilities,
          input.status,
        );
      return this.findAdminById(Number(result.lastInsertRowid))!;
    },

    updateAdmin(id: number, patch: UpdateAdminInput, timestamp: string): MunicipalAdminRecord {
      const sets: string[] = ['updated_at = ?'];
      const params: SQLInputValue[] = [timestamp];

      if (patch.adminName !== undefined) {
        sets.push('admin_name = ?');
        params.push(patch.adminName);
      }
      if (patch.email !== undefined) {
        sets.push('email = ?');
        params.push(patch.email);
      }
      if ('contactNumber' in patch) {
        sets.push('contact_number = ?');
        params.push(patch.contactNumber ?? null);
      }
      if (patch.roleTitle !== undefined) {
        sets.push('role_title = ?');
        params.push(patch.roleTitle);
      }
      if (patch.responsibilities !== undefined) {
        sets.push('responsibilities = ?');
        params.push(patch.responsibilities);
      }
      if (patch.status !== undefined) {
        sets.push('status = ?');
        params.push(patch.status);
      }

      params.push(id);
      db.prepare(`UPDATE municipal_admins SET ${sets.join(', ')} WHERE id = ?`).run(...params);
      return this.findAdminById(id)!;
    },

    deleteAdmin(id: number): void {
      db.prepare('DELETE FROM municipal_admins WHERE id = ?').run(id);
    },

    // ---- Supervisors ----

    listSupervisors(query: ListFilterQuery): MunicipalSupervisorRecord[] {
      const where: string[] = [];
      const params: SQLInputValue[] = [];

      if (query.wardId) {
        where.push('s.ward_id = ?');
        params.push(query.wardId);
      }
      if (query.status) {
        where.push('s.status = ?');
        params.push(query.status);
      }
      if (query.search) {
        const pattern = `%${query.search}%`;
        where.push('(s.supervisor_code LIKE ? OR s.supervisor_name LIKE ? OR s.contact_number LIKE ? OR w.ward_name LIKE ? OR w.zone_label LIKE ?)');
        params.push(pattern, pattern, pattern, pattern, pattern);
      }

      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const rows = db
        .prepare(`${SUPERVISOR_SELECT_SQL} ${whereSql} ORDER BY w.ward_code ASC, s.supervisor_code ASC`)
        .all(...params) as unknown as SupervisorRow[];
      return rows.map(mapSupervisor);
    },

    findSupervisorById(id: number): MunicipalSupervisorRecord | null {
      const row = db
        .prepare(`${SUPERVISOR_SELECT_SQL} WHERE s.id = ?`)
        .get(id) as unknown as SupervisorRow | undefined;
      return row ? mapSupervisor(row) : null;
    },

    createSupervisor(input: CreateSupervisorInput): MunicipalSupervisorRecord {
      const result = db
        .prepare(`
          INSERT INTO municipal_supervisors
            (supervisor_code, department_id, admin_id, ward_id, supervisor_name, contact_number, email, status)
          VALUES (?, 1, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          input.supervisorCode,
          input.adminId,
          input.wardId,
          input.supervisorName,
          input.contactNumber,
          input.email,
          input.status,
        );
      return this.findSupervisorById(Number(result.lastInsertRowid))!;
    },

    updateSupervisor(
      id: number,
      patch: UpdateSupervisorInput,
      timestamp: string,
    ): MunicipalSupervisorRecord {
      const sets: string[] = ['updated_at = ?'];
      const params: SQLInputValue[] = [timestamp];

      if (patch.supervisorName !== undefined) {
        sets.push('supervisor_name = ?');
        params.push(patch.supervisorName);
      }
      if (patch.contactNumber !== undefined) {
        sets.push('contact_number = ?');
        params.push(patch.contactNumber);
      }
      if ('email' in patch) {
        sets.push('email = ?');
        params.push(patch.email ?? null);
      }
      if (patch.wardId !== undefined) {
        sets.push('ward_id = ?');
        params.push(patch.wardId);
      }
      if ('adminId' in patch) {
        sets.push('admin_id = ?');
        params.push(patch.adminId ?? null);
      }
      if (patch.status !== undefined) {
        sets.push('status = ?');
        params.push(patch.status);
      }

      params.push(id);
      db.prepare(`UPDATE municipal_supervisors SET ${sets.join(', ')} WHERE id = ?`).run(...params);
      return this.findSupervisorById(id)!;
    },

    deleteSupervisor(id: number): void {
      db.prepare('DELETE FROM municipal_supervisors WHERE id = ?').run(id);
    },

    // ---- Staff ----

    listStaff(query: ListFilterQuery): MunicipalStaffRecord[] {
      const where: string[] = [];
      const params: SQLInputValue[] = [];

      if (query.wardId) {
        where.push('st.ward_id = ?');
        params.push(query.wardId);
      }
      if (query.status) {
        where.push('st.work_status = ?');
        params.push(query.status);
      }
      if (query.search) {
        const pattern = `%${query.search}%`;
        where.push(
          "(st.staff_code LIKE ? OR st.staff_name LIKE ? OR st.contact_number LIKE ? OR st.assigned_role LIKE ? OR w.zone_label LIKE ? OR COALESCE(s.supervisor_name, '') LIKE ?)",
        );
        params.push(pattern, pattern, pattern, pattern, pattern, pattern);
      }

      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const rows = db
        .prepare(`${STAFF_SELECT_SQL} ${whereSql} ORDER BY st.work_status ASC, w.ward_code ASC, st.staff_code ASC`)
        .all(...params) as unknown as StaffRow[];
      return rows.map(mapStaff);
    },

    findStaffById(id: number): MunicipalStaffRecord | null {
      const row = db
        .prepare(`${STAFF_SELECT_SQL} WHERE st.id = ?`)
        .get(id) as unknown as StaffRow | undefined;
      return row ? mapStaff(row) : null;
    },

    createStaff(input: CreateStaffInput): MunicipalStaffRecord {
      const result = db
        .prepare(`
          INSERT INTO municipal_staff
            (staff_code, department_id, ward_id, supervisor_id, staff_name, contact_number, assigned_role, work_status)
          VALUES (?, 1, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          input.staffCode,
          input.wardId,
          input.supervisorId,
          input.staffName,
          input.contactNumber,
          input.assignedRole,
          input.workStatus,
        );
      return this.findStaffById(Number(result.lastInsertRowid))!;
    },

    updateStaff(id: number, patch: UpdateStaffInput, timestamp: string): MunicipalStaffRecord {
      const sets: string[] = ['updated_at = ?'];
      const params: SQLInputValue[] = [timestamp];

      if (patch.staffName !== undefined) {
        sets.push('staff_name = ?');
        params.push(patch.staffName);
      }
      if (patch.contactNumber !== undefined) {
        sets.push('contact_number = ?');
        params.push(patch.contactNumber);
      }
      if (patch.wardId !== undefined) {
        sets.push('ward_id = ?');
        params.push(patch.wardId);
      }
      if ('supervisorId' in patch) {
        sets.push('supervisor_id = ?');
        params.push(patch.supervisorId ?? null);
      }
      if (patch.assignedRole !== undefined) {
        sets.push('assigned_role = ?');
        params.push(patch.assignedRole);
      }
      if (patch.workStatus !== undefined) {
        sets.push('work_status = ?');
        params.push(patch.workStatus);
      }

      params.push(id);
      db.prepare(`UPDATE municipal_staff SET ${sets.join(', ')} WHERE id = ?`).run(...params);
      return this.findStaffById(id)!;
    },

    deleteStaff(id: number): void {
      db.prepare('DELETE FROM municipal_staff WHERE id = ?').run(id);
    },
  };
}

export type StaffRepository = ReturnType<typeof createStaffRepository>;
