import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  ListNotificationsQuery,
  NotificationAudience,
  NotificationModule,
  NotificationRecord,
  NotificationSeverity,
  RecordNotificationInput,
} from './types.js';

interface NotificationRow {
  id: number;
  module: NotificationModule;
  type: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  audience: NotificationAudience;
  recipient_user_id: number | null;
  read_at: string | null;
  created_at: string;
}

function mapNotification(row: NotificationRow): NotificationRecord {
  return {
    id: row.id,
    module: row.module,
    type: row.type,
    severity: row.severity,
    title: row.title,
    message: row.message,
    audience: row.audience,
    recipientUserId: row.recipient_user_id,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

export function createNotificationsRepository(db: DatabaseSync) {
  function audienceFilter(
    role: 'admin' | 'operator' | 'worker' | 'citizen',
    userId: number,
  ): { clause: string; params: SQLInputValue[] } {
    const isStaff = role === 'admin' || role === 'operator' || role === 'worker';
    // Visible rows: audience 'all'; audience matching the viewer's cohort; or personally addressed rows.
    const clause =
      "(audience = 'all' OR audience = ? OR recipient_user_id = ?)";
    const params: SQLInputValue[] = [isStaff ? 'staff' : 'citizens', userId];
    return { clause, params };
  }

  return {
    create(input: RecordNotificationInput): NotificationRecord {
      const timestamp = new Date().toISOString();
      const res = db
        .prepare(`
          INSERT INTO notifications (module, type, severity, title, message, audience, recipient_user_id, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          input.module,
          input.type.slice(0, 80),
          input.severity,
          input.title.slice(0, 160),
          input.message.slice(0, 500),
          input.audience,
          input.recipientUserId ?? null,
          timestamp,
        );
      const id = Number(res.lastInsertRowid);
      const row = db
        .prepare('SELECT * FROM notifications WHERE id = ?')
        .get(id) as unknown as NotificationRow;
      return mapNotification(row);
    },

    listForViewer(
      role: 'admin' | 'operator' | 'worker' | 'citizen',
      userId: number,
      query: ListNotificationsQuery,
    ): NotificationRecord[] {
      const { clause, params } = audienceFilter(role, userId);
      const conditions = [clause];
      if (query.unreadOnly) {
        conditions.push('read_at IS NULL');
      }
      const limit = Math.max(1, Math.min(query.limit ?? 25, 100));
      const rows = db
        .prepare(`
          SELECT * FROM notifications
          WHERE ${conditions.join(' AND ')}
          ORDER BY created_at DESC, id DESC
          LIMIT ?
        `)
        .all(...params, limit) as unknown as NotificationRow[];
      return rows.map(mapNotification);
    },

    unreadCountForViewer(
      role: 'admin' | 'operator' | 'worker' | 'citizen',
      userId: number,
    ): number {
      const { clause, params } = audienceFilter(role, userId);
      const row = db
        .prepare(
          `SELECT COUNT(*) AS count FROM notifications WHERE ${clause} AND read_at IS NULL`,
        )
        .get(...params) as { count: number };
      return row.count;
    },

    findById(id: number): NotificationRow | null {
      const row = db
        .prepare('SELECT * FROM notifications WHERE id = ?')
        .get(id) as unknown as NotificationRow | undefined;
      return row ?? null;
    },

    markRead(id: number, userId: number, timestamp: string): NotificationRecord {
      db.prepare(
        'UPDATE notifications SET read_at = ?, read_by_user_id = ? WHERE id = ? AND read_at IS NULL',
      ).run(timestamp, userId, id);
      const row = db
        .prepare('SELECT * FROM notifications WHERE id = ?')
        .get(id) as unknown as NotificationRow;
      return mapNotification(row);
    },

    markAllReadForViewer(
      role: 'admin' | 'operator' | 'worker' | 'citizen',
      userId: number,
      timestamp: string,
    ): number {
      const { clause, params } = audienceFilter(role, userId);
      const res = db
        .prepare(
          `UPDATE notifications SET read_at = ?, read_by_user_id = ? WHERE ${clause} AND read_at IS NULL`,
        )
        .run(timestamp, userId, ...params);
      return Number(res.changes);
    },

    unreadStaffCount(): number {
      const row = db
        .prepare(
          "SELECT COUNT(*) AS count FROM notifications WHERE read_at IS NULL AND audience IN ('staff', 'all')",
        )
        .get() as { count: number };
      return row.count;
    },
  };
}

export type NotificationsRepository = ReturnType<typeof createNotificationsRepository>;
