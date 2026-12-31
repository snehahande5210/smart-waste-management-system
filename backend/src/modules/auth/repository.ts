import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  AdminCreateUserInput,
  AdminUpdateUserInput,
  AuthSessionSummary,
  ListUsersQuery,
  PublicUser,
  UpdateProfileInput,
  UserRole,
  UsersSummary,
  UserStatus,
} from './types.js';

interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  full_name: string;
  phone: string | null;
  role: UserRole;
  zone: string | null;
  status: UserStatus;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

interface SessionJoinedRow {
  session_id: number;
  token_hash: string;
  expires_at: string;
  id: number;
  email: string;
  full_name: string;
  phone: string | null;
  role: UserRole;
  zone: string | null;
  status: UserStatus;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

interface SessionRow {
  id: number;
  token_hash: string;
  user_agent: string | null;
  ip_address: string | null;
  created_at: string;
  expires_at: string;
}

const PUBLIC_USER_COLS = `
  id, email, full_name, phone, role, zone, status, last_login_at, created_at, updated_at
`;

export function mapPublicUser(row: Omit<UserRow, 'password_hash'>): PublicUser {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    role: row.role,
    zone: row.zone,
    status: row.status,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createAuthRepository(db: DatabaseSync) {
  return {
    countActiveAdmins(): number {
      const row = db
        .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND status = 'active'")
        .get() as { count: number };
      return row.count;
    },

    findRawByEmail(email: string): UserRow | null {
      const row = db
        .prepare(`SELECT ${PUBLIC_USER_COLS}, password_hash FROM users WHERE email = ? COLLATE NOCASE`)
        .get(email) as unknown as UserRow | undefined;
      return row ?? null;
    },

    findRawById(id: number): UserRow | null {
      const row = db
        .prepare(`SELECT ${PUBLIC_USER_COLS}, password_hash FROM users WHERE id = ?`)
        .get(id) as unknown as UserRow | undefined;
      return row ?? null;
    },

    findPublicById(id: number): PublicUser | null {
      const row = db
        .prepare(`SELECT ${PUBLIC_USER_COLS} FROM users WHERE id = ?`)
        .get(id) as unknown as Omit<UserRow, 'password_hash'> | undefined;
      return row ? mapPublicUser(row) : null;
    },

    createUser(input: AdminCreateUserInput, passwordHash: string): PublicUser {
      const result = db
        .prepare(`
          INSERT INTO users (email, password_hash, full_name, phone, role, zone, status)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          input.email,
          passwordHash,
          input.fullName,
          input.phone,
          input.role,
          input.zone,
          input.status,
        );

      const created = this.findPublicById(Number(result.lastInsertRowid));
      if (!created) {
        throw new Error('Failed to load created user');
      }
      return created;
    },

    updateLastLogin(userId: number, timestamp: string): void {
      db.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?').run(
        timestamp,
        timestamp,
        userId,
      );
    },

    updateProfile(userId: number, patch: UpdateProfileInput, timestamp: string): PublicUser {
      const sets: string[] = ['updated_at = ?'];
      const params: SQLInputValue[] = [timestamp];

      if (patch.fullName !== undefined) {
        sets.push('full_name = ?');
        params.push(patch.fullName);
      }
      if ('phone' in patch) {
        sets.push('phone = ?');
        params.push(patch.phone ?? null);
      }
      if ('zone' in patch) {
        sets.push('zone = ?');
        params.push(patch.zone ?? null);
      }

      params.push(userId);
      db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...params);

      const updated = this.findPublicById(userId);
      if (!updated) {
        throw new Error('Failed to load updated user');
      }
      return updated;
    },

    updateUserAdmin(userId: number, patch: AdminUpdateUserInput, timestamp: string): PublicUser {
      const sets: string[] = ['updated_at = ?'];
      const params: SQLInputValue[] = [timestamp];

      if (patch.fullName !== undefined) {
        sets.push('full_name = ?');
        params.push(patch.fullName);
      }
      if ('phone' in patch) {
        sets.push('phone = ?');
        params.push(patch.phone ?? null);
      }
      if ('zone' in patch) {
        sets.push('zone = ?');
        params.push(patch.zone ?? null);
      }
      if (patch.role !== undefined) {
        sets.push('role = ?');
        params.push(patch.role);
      }
      if (patch.status !== undefined) {
        sets.push('status = ?');
        params.push(patch.status);
      }

      params.push(userId);
      db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...params);

      const updated = this.findPublicById(userId);
      if (!updated) {
        throw new Error('Failed to load updated user');
      }
      return updated;
    },

    updatePasswordHash(userId: number, passwordHash: string, timestamp: string): void {
      db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
        passwordHash,
        timestamp,
        userId,
      );
    },

    deleteUser(userId: number): void {
      db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    },

    listUsers(query: ListUsersQuery): { users: PublicUser[]; total: number } {
      const where: string[] = [];
      const params: SQLInputValue[] = [];

      if (query.role) {
        where.push('role = ?');
        params.push(query.role);
      }
      if (query.status) {
        where.push('status = ?');
        params.push(query.status);
      }
      if (query.search) {
        const pattern = `%${query.search}%`;
        where.push('(email LIKE ? OR full_name LIKE ? OR COALESCE(zone, \'\') LIKE ?)');
        params.push(pattern, pattern, pattern);
      }

      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const countRow = db
        .prepare(`SELECT COUNT(*) AS total FROM users ${whereSql}`)
        .get(...params) as { total: number };

      const offset = (query.page - 1) * query.limit;
      const rows = db
        .prepare(`
          SELECT ${PUBLIC_USER_COLS}
          FROM users
          ${whereSql}
          ORDER BY
            CASE role
              WHEN 'admin' THEN 1
              WHEN 'operator' THEN 2
              WHEN 'worker' THEN 3
              ELSE 4
            END,
            created_at DESC
          LIMIT ? OFFSET ?
        `)
        .all(...params, query.limit, offset) as unknown as Omit<UserRow, 'password_hash'>[];

      return {
        users: rows.map(mapPublicUser),
        total: countRow.total,
      };
    },

    getUsersSummary(): UsersSummary {
      const statusRows = db
        .prepare('SELECT status, COUNT(*) AS count FROM users GROUP BY status')
        .all() as unknown as Array<{ status: UserStatus; count: number }>;
      const roleRows = db
        .prepare('SELECT role, COUNT(*) AS count FROM users GROUP BY role')
        .all() as unknown as Array<{ role: UserRole; count: number }>;

      const summary: UsersSummary = {
        total: 0,
        active: 0,
        inactive: 0,
        suspended: 0,
        byRole: {
          admin: 0,
          operator: 0,
          worker: 0,
          citizen: 0,
        },
      };

      for (const row of statusRows) {
        summary[row.status] = row.count;
        summary.total += row.count;
      }
      for (const row of roleRows) {
        summary.byRole[row.role] = row.count;
      }

      return summary;
    },

    createSession(params: {
      tokenHash: string;
      userId: number;
      userAgent: string | null;
      ipAddress: string | null;
      expiresAt: string;
    }): number {
      const result = db
        .prepare(`
          INSERT INTO auth_sessions (token_hash, user_id, user_agent, ip_address, expires_at)
          VALUES (?, ?, ?, ?, ?)
        `)
        .run(
          params.tokenHash,
          params.userId,
          params.userAgent ? params.userAgent.slice(0, 240) : null,
          params.ipAddress ? params.ipAddress.slice(0, 64) : null,
          params.expiresAt,
        );
      return Number(result.lastInsertRowid);
    },

    findActiveSessionByTokenHash(
      tokenHash: string,
      nowIso: string,
    ): { sessionId: number; expiresAt: string; user: PublicUser } | null {
      const row = db
        .prepare(`
          SELECT
            s.id AS session_id,
            s.token_hash,
            s.expires_at,
            u.id,
            u.email,
            u.full_name,
            u.phone,
            u.role,
            u.zone,
            u.status,
            u.last_login_at,
            u.created_at,
            u.updated_at
          FROM auth_sessions s
          INNER JOIN users u ON u.id = s.user_id
          WHERE s.token_hash = ?
            AND s.revoked_at IS NULL
            AND s.expires_at > ?
        `)
        .get(tokenHash, nowIso) as unknown as SessionJoinedRow | undefined;

      if (!row) {
        return null;
      }

      return {
        sessionId: row.session_id,
        expiresAt: row.expires_at,
        user: mapPublicUser(row),
      };
    },

    listActiveSessionsForUser(
      userId: number,
      currentTokenHash: string,
      nowIso: string,
    ): AuthSessionSummary[] {
      const rows = db
        .prepare(`
          SELECT id, token_hash, user_agent, ip_address, created_at, expires_at
          FROM auth_sessions
          WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
          ORDER BY created_at DESC
        `)
        .all(userId, nowIso) as unknown as SessionRow[];

      return rows.map((row) => ({
        id: row.id,
        userAgent: row.user_agent,
        ipAddress: row.ip_address,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        isCurrent: row.token_hash === currentTokenHash,
      }));
    },

    revokeSessionByIdForUser(sessionId: number, userId: number, timestamp: string): boolean {
      const result = db
        .prepare(`
          UPDATE auth_sessions
          SET revoked_at = ?
          WHERE id = ? AND user_id = ? AND revoked_at IS NULL
        `)
        .run(timestamp, sessionId, userId);
      return Number(result.changes) > 0;
    },

    revokeSessionByTokenHash(tokenHash: string, timestamp: string): void {
      db.prepare(`
        UPDATE auth_sessions
        SET revoked_at = ?
        WHERE token_hash = ? AND revoked_at IS NULL
      `).run(timestamp, tokenHash);
    },

    revokeAllSessionsForUser(userId: number, timestamp: string, exceptSessionId?: number): number {
      const result = exceptSessionId
        ? db
            .prepare(`
              UPDATE auth_sessions
              SET revoked_at = ?
              WHERE user_id = ? AND revoked_at IS NULL AND id != ?
            `)
            .run(timestamp, userId, exceptSessionId)
        : db
            .prepare(`
              UPDATE auth_sessions
              SET revoked_at = ?
              WHERE user_id = ? AND revoked_at IS NULL
            `)
            .run(timestamp, userId);
      return Number(result.changes);
    },

    pruneExpiredSessions(nowIso: string): void {
      db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').run(nowIso);
    },
  };
}

export type AuthRepository = ReturnType<typeof createAuthRepository>;
