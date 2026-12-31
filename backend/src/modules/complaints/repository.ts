import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  AssignableStaffMember,
  ComplaintCategory,
  ComplaintChannel,
  ComplaintEventRecord,
  ComplaintEventType,
  ComplaintSeverity,
  ComplaintsSummary,
  ComplaintStatus,
  ListComplaintsQuery,
  PublicComplaintTicket,
  StaffComplaintRecord,
} from './types.js';

interface ComplaintJoinedRow {
  id: number;
  ticket_no: string;
  category: ComplaintCategory;
  severity: ComplaintSeverity;
  status: ComplaintStatus;
  location: string;
  zone: string;
  summary: string;
  bin_id: number | null;
  bin_code: string | null;
  reported_by_user_id: number | null;
  reported_by_name: string | null;
  reported_via: ComplaintChannel;
  reporter_contact: string | null;
  assigned_to_user_id: number | null;
  assigned_to_name: string | null;
  resolution_note: string | null;
  triaged_at: string | null;
  dispatched_at: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

interface EventJoinedRow {
  id: number;
  complaint_id: number;
  event_type: ComplaintEventType;
  actor_name: string | null;
  message: string;
  created_at: string;
}

function mapPublicTicket(row: ComplaintJoinedRow): PublicComplaintTicket {
  return {
    id: row.id,
    ticketNo: row.ticket_no,
    category: row.category,
    severity: row.severity,
    status: row.status,
    location: row.location,
    zone: row.zone,
    summary: row.summary,
    binCode: row.bin_code,
    reportedVia: row.reported_via,
    assignedToName: row.assigned_to_name,
    resolutionNote: row.resolution_note,
    triagedAt: row.triaged_at,
    dispatchedAt: row.dispatched_at,
    resolvedAt: row.resolved_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapStaffRecord(row: ComplaintJoinedRow): StaffComplaintRecord {
  return {
    ...mapPublicTicket(row),
    binId: row.bin_id,
    reportedByUserId: row.reported_by_user_id,
    reportedByName: row.reported_by_name,
    reporterContact: row.reporter_contact,
    assignedToUserId: row.assigned_to_user_id,
  };
}

function mapEvent(row: EventJoinedRow): ComplaintEventRecord {
  return {
    id: row.id,
    complaintId: row.complaint_id,
    eventType: row.event_type,
    actorName: row.actor_name,
    message: row.message,
    createdAt: row.created_at,
  };
}

const COMPLAINT_SELECT_SQL = `
  SELECT
    c.id,
    c.ticket_no,
    c.category,
    c.severity,
    c.status,
    c.location,
    c.zone,
    c.summary,
    c.bin_id,
    b.bin_code,
    c.reported_by_user_id,
    ru.full_name AS reported_by_name,
    c.reported_via,
    c.reporter_contact,
    c.assigned_to_user_id,
    au.full_name AS assigned_to_name,
    c.resolution_note,
    c.triaged_at,
    c.dispatched_at,
    c.resolved_at,
    c.created_at,
    c.updated_at
  FROM complaints c
  LEFT JOIN smart_bins b ON b.id = c.bin_id
  LEFT JOIN users ru ON ru.id = c.reported_by_user_id
  LEFT JOIN users au ON au.id = c.assigned_to_user_id
`;

const INITIAL_COMPLAINTS = [
  {
    ticketNo: 'CMP-4091',
    category: 'Overflowing Bin' as ComplaintCategory,
    severity: 'High' as ComplaintSeverity,
    status: 'Open' as ComplaintStatus,
    location: 'Main Market Gate',
    zone: 'Zone A',
    summary: 'Dry and wet bags stacked beside smart bin W4-BN-001.',
    binCode: 'W4-BN-001',
    reportedVia: 'QR Scan' as ComplaintChannel,
    hoursAgo: 2,
  },
  {
    ticketNo: 'CMP-4088',
    category: 'Missed Pickup' as ComplaintCategory,
    severity: 'Medium' as ComplaintSeverity,
    status: 'Triaged' as ComplaintStatus,
    location: 'Pravara Colony Lane 3',
    zone: 'Zone B',
    summary: 'Morning tipper skipped eastern dead-end houses.',
    binCode: null,
    reportedVia: 'Ward Helpline' as ComplaintChannel,
    hoursAgo: 5,
  },
  {
    ticketNo: 'CMP-4084',
    category: 'Illegal Dumping' as ComplaintCategory,
    severity: 'High' as ComplaintSeverity,
    status: 'Dispatched' as ComplaintStatus,
    location: 'Canal Service Road',
    zone: 'Zone C',
    summary: 'Construction debris and mixed plastic sacks near culvert.',
    binCode: null,
    reportedVia: 'Field Supervisor' as ComplaintChannel,
    hoursAgo: 18,
  },
  {
    ticketNo: 'CMP-4079',
    category: 'Broken Lid / Sensor' as ComplaintCategory,
    severity: 'Low' as ComplaintSeverity,
    status: 'Resolved' as ComplaintStatus,
    location: 'Shivaji Chowk Bus Stop',
    zone: 'Zone A',
    summary: 'Hinge pin replaced and bin sensor verified online.',
    binCode: 'W4-BN-004',
    reportedVia: 'QR Scan' as ComplaintChannel,
    hoursAgo: 26,
  },
] as const;

export function createComplaintsRepository(db: DatabaseSync) {
  function seedInitialComplaints(): void {
    const countRow = db.prepare('SELECT COUNT(*) AS count FROM complaints').get() as {
      count: number;
    };
    if (countRow.count > 0) {
      return;
    }

    const findBinId = db.prepare('SELECT id FROM smart_bins WHERE bin_code = ?');
    const insertComplaint = db.prepare(`
      INSERT INTO complaints
        (ticket_no, category, severity, status, location, zone, summary, bin_id, reported_via, triaged_at, dispatched_at, resolved_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertEvent = db.prepare(`
      INSERT INTO complaint_events (complaint_id, event_type, message, created_at)
      VALUES (?, ?, ?, ?)
    `);

    const now = Date.now();
    db.exec('BEGIN;');
    try {
      for (const c of INITIAL_COMPLAINTS) {
        const ts = new Date(now - c.hoursAgo * 3_600_000).toISOString();
        const binRow = c.binCode
          ? (findBinId.get(c.binCode) as { id: number } | undefined)
          : undefined;

        const triagedAt = c.status !== 'Open' ? ts : null;
        const dispatchedAt =
          c.status === 'Dispatched' || c.status === 'Resolved' ? ts : null;
        const resolvedAt = c.status === 'Resolved' ? ts : null;

        const res = insertComplaint.run(
          c.ticketNo,
          c.category,
          c.severity,
          c.status,
          c.location,
          c.zone,
          c.summary,
          binRow?.id ?? null,
          c.reportedVia,
          triagedAt,
          dispatchedAt,
          resolvedAt,
          ts,
          ts,
        );
        const complaintId = Number(res.lastInsertRowid);
        insertEvent.run(
          complaintId,
          'CREATED',
          `Complaint submitted via ${c.reportedVia}.`,
          ts,
        );
        if (c.status === 'Resolved') {
          insertEvent.run(
            complaintId,
            'STATUS_CHANGED',
            'Resolved: hinge pin replaced and sensor verified online.',
            ts,
          );
        }
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  return {
    seedInitialComplaints,

    findBinByCode(binCode: string): { id: number; location: string; zone: string } | null {
      const row = db
        .prepare('SELECT id, location, zone FROM smart_bins WHERE bin_code = ?')
        .get(binCode) as { id: number; location: string; zone: string } | undefined;
      return row ?? null;
    },

    findAssignableStaffById(userId: number): AssignableStaffMember | null {
      const row = db
        .prepare(`
          SELECT id, full_name, role, zone
          FROM users
          WHERE id = ? AND status = 'active' AND role IN ('admin', 'operator', 'worker')
        `)
        .get(userId) as
        | { id: number; full_name: string; role: 'admin' | 'operator' | 'worker'; zone: string | null }
        | undefined;
      return row
        ? { id: row.id, fullName: row.full_name, role: row.role, zone: row.zone }
        : null;
    },

    listAssignableStaff(): AssignableStaffMember[] {
      const rows = db
        .prepare(`
          SELECT id, full_name, role, zone
          FROM users
          WHERE status = 'active' AND role IN ('admin', 'operator', 'worker')
          ORDER BY
            CASE role WHEN 'worker' THEN 1 WHEN 'operator' THEN 2 ELSE 3 END,
            full_name ASC
        `)
        .all() as unknown as Array<{
        id: number;
        full_name: string;
        role: 'admin' | 'operator' | 'worker';
        zone: string | null;
      }>;
      return rows.map((r) => ({
        id: r.id,
        fullName: r.full_name,
        role: r.role,
        zone: r.zone,
      }));
    },

    createComplaint(params: {
      ticketNo: string;
      category: ComplaintCategory;
      severity: ComplaintSeverity;
      location: string;
      zone: string;
      summary: string;
      binId: number | null;
      reportedByUserId: number | null;
      reportedVia: ComplaintChannel;
      reporterContact: string | null;
      timestamp: string;
    }): PublicComplaintTicket {
      db.exec('BEGIN;');
      let id: number;
      try {
        const res = db
          .prepare(`
            INSERT INTO complaints
              (ticket_no, category, severity, status, location, zone, summary, bin_id, reported_by_user_id, reported_via, reporter_contact, created_at, updated_at)
            VALUES (?, ?, ?, 'Open', ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(
            params.ticketNo,
            params.category,
            params.severity,
            params.location,
            params.zone,
            params.summary,
            params.binId,
            params.reportedByUserId,
            params.reportedVia,
            params.reporterContact,
            params.timestamp,
            params.timestamp,
          );
        id = Number(res.lastInsertRowid);

        db.prepare(`
          INSERT INTO complaint_events (complaint_id, event_type, actor_user_id, message, created_at)
          VALUES (?, 'CREATED', ?, ?, ?)
        `).run(
          id,
          params.reportedByUserId,
          `Ticket ${params.ticketNo} submitted via ${params.reportedVia}.`,
          params.timestamp,
        );
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      const created = this.findRawById(id);
      if (!created) {
        throw new Error('Failed to load created complaint');
      }
      return mapPublicTicket(created);
    },

    findRawById(id: number): ComplaintJoinedRow | null {
      const row = db
        .prepare(`${COMPLAINT_SELECT_SQL} WHERE c.id = ?`)
        .get(id) as unknown as ComplaintJoinedRow | undefined;
      return row ?? null;
    },

    findRawByTicketNo(ticketNo: string): ComplaintJoinedRow | null {
      const row = db
        .prepare(`${COMPLAINT_SELECT_SQL} WHERE c.ticket_no = ?`)
        .get(ticketNo) as unknown as ComplaintJoinedRow | undefined;
      return row ?? null;
    },

    listRecentPublic(limit = 4): PublicComplaintTicket[] {
      const rows = db
        .prepare(`
          ${COMPLAINT_SELECT_SQL}
          ORDER BY
            CASE c.status
              WHEN 'Open' THEN 1
              WHEN 'Triaged' THEN 2
              WHEN 'Dispatched' THEN 3
              WHEN 'Resolved' THEN 4
              ELSE 5
            END,
            c.created_at DESC
          LIMIT ?
        `)
        .all(limit) as unknown as ComplaintJoinedRow[];
      return rows.map(mapPublicTicket);
    },

    listForCitizen(userId: number): PublicComplaintTicket[] {
      const rows = db
        .prepare(`
          ${COMPLAINT_SELECT_SQL}
          WHERE c.reported_by_user_id = ?
          ORDER BY c.created_at DESC
          LIMIT 50
        `)
        .all(userId) as unknown as ComplaintJoinedRow[];
      return rows.map(mapPublicTicket);
    },

    listForStaff(query: ListComplaintsQuery, includeContact: boolean): StaffComplaintRecord[] {
      const where: string[] = [];
      const params: SQLInputValue[] = [];

      if (query.status) {
        where.push('c.status = ?');
        params.push(query.status);
      }
      if (query.severity) {
        where.push('c.severity = ?');
        params.push(query.severity);
      }
      if (query.category) {
        where.push('c.category = ?');
        params.push(query.category);
      }
      if (query.zone) {
        where.push('c.zone = ?');
        params.push(query.zone);
      }
      if (query.binId) {
        where.push('c.bin_id = ?');
        params.push(query.binId);
      }
      if (query.search) {
        const pattern = `%${query.search}%`;
        where.push('(c.ticket_no LIKE ? OR c.location LIKE ? OR c.summary LIKE ? OR COALESCE(b.bin_code, \'\') LIKE ?)');
        params.push(pattern, pattern, pattern, pattern);
      }

      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const rows = db
        .prepare(`
          ${COMPLAINT_SELECT_SQL}
          ${whereSql}
          ORDER BY
            CASE c.status
              WHEN 'Open' THEN 1
              WHEN 'Triaged' THEN 2
              WHEN 'Dispatched' THEN 3
              WHEN 'Resolved' THEN 4
              ELSE 5
            END,
            CASE c.severity
              WHEN 'High' THEN 1
              WHEN 'Medium' THEN 2
              ELSE 3
            END,
            c.created_at DESC
          LIMIT 200
        `)
        .all(...params) as unknown as ComplaintJoinedRow[];

      return rows.map((r) => {
        const rec = mapStaffRecord(r);
        if (!includeContact) {
          rec.reporterContact = null;
        }
        return rec;
      });
    },

    getSummary(): ComplaintsSummary {
      const statusRows = db
        .prepare('SELECT status, COUNT(*) AS count FROM complaints GROUP BY status')
        .all() as unknown as Array<{ status: ComplaintStatus; count: number }>;

      const highRow = db
        .prepare(
          "SELECT COUNT(*) AS count FROM complaints WHERE severity = 'High' AND status IN ('Open', 'Triaged', 'Dispatched')",
        )
        .get() as { count: number };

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

    listEvents(complaintId: number): ComplaintEventRecord[] {
      const rows = db
        .prepare(`
          SELECT
            e.id,
            e.complaint_id,
            e.event_type,
            u.full_name AS actor_name,
            e.message,
            e.created_at
          FROM complaint_events e
          LEFT JOIN users u ON u.id = e.actor_user_id
          WHERE e.complaint_id = ?
          ORDER BY e.id ASC
        `)
        .all(complaintId) as unknown as EventJoinedRow[];

      return rows.map(mapEvent);
    },

    addEvent(params: {
      complaintId: number;
      eventType: ComplaintEventType;
      actorUserId: number | null;
      message: string;
      createdAt: string;
    }): void {
      db.prepare(`
        INSERT INTO complaint_events (complaint_id, event_type, actor_user_id, message, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(
        params.complaintId,
        params.eventType,
        params.actorUserId,
        params.message,
        params.createdAt,
      );
    },

    updateTriage(params: {
      id: number;
      status?: ComplaintStatus;
      severity?: ComplaintSeverity;
      resolutionNote?: string | null;
      timestamp: string;
    }): StaffComplaintRecord {
      const sets: string[] = ['updated_at = ?'];
      const sqlParams: SQLInputValue[] = [params.timestamp];

      if (params.status !== undefined) {
        sets.push('status = ?');
        sqlParams.push(params.status);
        if (params.status === 'Triaged') {
          sets.push('triaged_at = COALESCE(triaged_at, ?)');
          sqlParams.push(params.timestamp);
        } else if (params.status === 'Dispatched') {
          sets.push('dispatched_at = COALESCE(dispatched_at, ?)');
          sqlParams.push(params.timestamp);
        } else if (params.status === 'Resolved') {
          sets.push('resolved_at = COALESCE(resolved_at, ?)');
          sqlParams.push(params.timestamp);
        }
      }
      if (params.severity !== undefined) {
        sets.push('severity = ?');
        sqlParams.push(params.severity);
      }
      if ('resolutionNote' in params) {
        sets.push('resolution_note = ?');
        sqlParams.push(params.resolutionNote ?? null);
      }

      sqlParams.push(params.id);
      db.prepare(`UPDATE complaints SET ${sets.join(', ')} WHERE id = ?`).run(...sqlParams);

      const updated = this.findRawById(params.id);
      if (!updated) {
        throw new Error('Failed to load updated complaint');
      }
      return mapStaffRecord(updated);
    },

    assignStaff(id: number, staffUserId: number, timestamp: string): StaffComplaintRecord {
      db.prepare(`
        UPDATE complaints
        SET
          assigned_to_user_id = ?,
          status = CASE WHEN status = 'Open' THEN 'Triaged' ELSE status END,
          triaged_at = COALESCE(triaged_at, ?),
          updated_at = ?
        WHERE id = ?
      `).run(staffUserId, timestamp, timestamp, id);

      const updated = this.findRawById(id);
      if (!updated) {
        throw new Error('Failed to load complaint after staff assignment');
      }
      return mapStaffRecord(updated);
    },

    deleteComplaint(id: number): void {
      db.prepare('DELETE FROM complaints WHERE id = ?').run(id);
    },
  };
}

export type ComplaintsRepository = ReturnType<typeof createComplaintsRepository>;
