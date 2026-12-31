import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../common/errors.js';
import type { Logger } from '../../common/logger.js';
import {
  DUMMY_PASSWORD_HASH,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from './password.js';
import type { AuthRepository } from './repository.js';
import type {
  AdminCreateUserInput,
  AdminUpdateUserInput,
  AuthenticatedContext,
  AuthResult,
  AuthSessionSummary,
  ChangePasswordInput,
  ListUsersQuery,
  LoginInput,
  PaginatedUsersResult,
  PublicUser,
  RegisterInput,
  UpdateProfileInput,
} from './types.js';

export interface RequestMetadata {
  userAgent?: string | null;
  ipAddress?: string | null;
}

export interface AuthServiceOptions {
  repository: AuthRepository;
  logger: Logger;
  sessionTtlHours: number;
  bootstrapAdminEmail?: string;
  bootstrapAdminPassword?: string;
}

function isUniqueEmailError(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed.*email/i.test(err.message);
}

export function createAuthService(options: AuthServiceOptions) {
  const { repository, logger, sessionTtlHours } = options;
  const sessionTtlMs = sessionTtlHours * 60 * 60 * 1000;

  async function ensureBootstrapAdmin(): Promise<boolean> {
    if (repository.countActiveAdmins() > 0) {
      return false;
    }

    const email = options.bootstrapAdminEmail?.trim().toLowerCase();
    const password = options.bootstrapAdminPassword;
    if (!email || !password) {
      logger.warn(
        'No active admin account exists and BOOTSTRAP_ADMIN_EMAIL/PASSWORD are not configured',
      );
      return false;
    }

    const existing = repository.findRawByEmail(email);
    if (existing) {
      logger.warn('Bootstrap admin email already exists with non-admin or inactive state', {
        email,
      });
      return false;
    }

    const passwordHash = await hashPassword(password);
    repository.createUser(
      {
        email,
        password,
        fullName: 'Ward 4 Administrator',
        phone: null,
        role: 'admin',
        zone: 'All Zones',
        status: 'active',
      },
      passwordHash,
    );

    logger.info('Bootstrapped initial admin account', { email });
    return true;
  }

  function issueSession(userId: number, meta: RequestMetadata): { token: string; expiresAt: string } {
    const now = new Date();
    repository.pruneExpiredSessions(now.toISOString());

    const token = generateSessionToken();
    const expiresAt = new Date(now.getTime() + sessionTtlMs).toISOString();
    repository.createSession({
      tokenHash: hashSessionToken(token),
      userId,
      userAgent: meta.userAgent ?? null,
      ipAddress: meta.ipAddress ?? null,
      expiresAt,
    });

    return { token, expiresAt };
  }

  return {
    ensureBootstrapAdmin,

    async register(input: RegisterInput, meta: RequestMetadata): Promise<AuthResult> {
      const passwordHash = await hashPassword(input.password);
      let user: PublicUser;
      try {
        // Public self-registration is strictly restricted to the "citizen" role.
        user = repository.createUser(
          {
            email: input.email,
            password: input.password,
            fullName: input.fullName,
            phone: input.phone,
            role: 'citizen',
            zone: input.zone,
            status: 'active',
          },
          passwordHash,
        );
      } catch (err) {
        if (isUniqueEmailError(err)) {
          throw new ConflictError('An account with this email address already exists');
        }
        throw err;
      }

      const session = issueSession(user.id, meta);
      logger.info('Citizen registered', { userId: user.id, email: user.email });
      return { token: session.token, expiresAt: session.expiresAt, user };
    },

    async login(input: LoginInput, meta: RequestMetadata): Promise<AuthResult> {
      const rawUser = repository.findRawByEmail(input.email);
      const passwordOk = await verifyPassword(
        input.password,
        rawUser ? rawUser.password_hash : DUMMY_PASSWORD_HASH,
      );

      if (!rawUser || !passwordOk) {
        logger.warn('Failed login attempt', { email: input.email, ipAddress: meta.ipAddress });
        throw new UnauthorizedError('Invalid email or password');
      }

      if (rawUser.status !== 'active') {
        logger.warn('Blocked login for non-active user', {
          userId: rawUser.id,
          status: rawUser.status,
        });
        throw new ForbiddenError(
          `Your account is ${rawUser.status}. Please contact a Ward 4 administrator.`,
        );
      }

      const nowIso = new Date().toISOString();
      repository.updateLastLogin(rawUser.id, nowIso);
      const updatedUser = repository.findPublicById(rawUser.id);
      if (!updatedUser) {
        throw new UnauthorizedError('Invalid email or password');
      }

      const session = issueSession(updatedUser.id, meta);
      logger.info('User signed in', { userId: updatedUser.id, role: updatedUser.role });
      return { token: session.token, expiresAt: session.expiresAt, user: updatedUser };
    },

    verifyToken(rawToken: string | undefined): AuthenticatedContext {
      if (!rawToken || rawToken.trim().length < 32) {
        throw new UnauthorizedError('Authentication required');
      }

      const active = repository.findActiveSessionByTokenHash(
        hashSessionToken(rawToken.trim()),
        new Date().toISOString(),
      );
      if (!active) {
        throw new UnauthorizedError('Session is invalid or expired');
      }

      if (active.user.status !== 'active') {
        throw new ForbiddenError(`Account is ${active.user.status}`);
      }

      return active;
    },

    logout(rawToken: string | undefined): void {
      if (!rawToken || rawToken.trim().length < 32) {
        return;
      }
      repository.revokeSessionByTokenHash(hashSessionToken(rawToken.trim()), new Date().toISOString());
    },

    logoutAll(userId: number): number {
      return repository.revokeAllSessionsForUser(userId, new Date().toISOString());
    },

    listOwnSessions(userId: number, currentRawToken: string): AuthSessionSummary[] {
      return repository.listActiveSessionsForUser(
        userId,
        hashSessionToken(currentRawToken.trim()),
        new Date().toISOString(),
      );
    },

    revokeOwnSession(userId: number, sessionId: number): void {
      const revoked = repository.revokeSessionByIdForUser(
        sessionId,
        userId,
        new Date().toISOString(),
      );
      if (!revoked) {
        throw new NotFoundError('Active session not found');
      }
    },

    getProfile(userId: number): PublicUser {
      const user = repository.findPublicById(userId);
      if (!user) {
        throw new NotFoundError('User not found');
      }
      return user;
    },

    updateOwnProfile(userId: number, patch: UpdateProfileInput): PublicUser {
      const existing = repository.findPublicById(userId);
      if (!existing) {
        throw new NotFoundError('User not found');
      }
      return repository.updateProfile(userId, patch, new Date().toISOString());
    },

    async changeOwnPassword(
      userId: number,
      currentSessionId: number,
      input: ChangePasswordInput,
    ): Promise<{ revokedOtherSessions: number }> {
      const rawUser = repository.findRawById(userId);
      if (!rawUser) {
        throw new NotFoundError('User not found');
      }

      const ok = await verifyPassword(input.currentPassword, rawUser.password_hash);
      if (!ok) {
        throw new UnauthorizedError('Current password is incorrect');
      }

      const nextHash = await hashPassword(input.newPassword);
      const nowIso = new Date().toISOString();
      repository.updatePasswordHash(userId, nextHash, nowIso);
      const revokedOtherSessions = repository.revokeAllSessionsForUser(
        userId,
        nowIso,
        currentSessionId,
      );

      logger.info('User changed password', { userId, revokedOtherSessions });
      return { revokedOtherSessions };
    },

    // ---- Admin User Management ----

    listUsers(query: ListUsersQuery): PaginatedUsersResult {
      const { users, total } = repository.listUsers(query);
      const summary = repository.getUsersSummary();
      const totalPages = Math.max(1, Math.ceil(total / query.limit));

      return {
        users,
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages,
        },
        summary,
      };
    },

    getUserById(userId: number): PublicUser {
      const user = repository.findPublicById(userId);
      if (!user) {
        throw new NotFoundError('User not found');
      }
      return user;
    },

    async createUserByAdmin(actorId: number, input: AdminCreateUserInput): Promise<PublicUser> {
      const passwordHash = await hashPassword(input.password);
      try {
        const user = repository.createUser(input, passwordHash);
        logger.info('Admin created user', {
          actorId,
          userId: user.id,
          role: user.role,
          status: user.status,
        });
        return user;
      } catch (err) {
        if (isUniqueEmailError(err)) {
          throw new ConflictError('A user with this email address already exists');
        }
        throw err;
      }
    },

    updateUserByAdmin(
      actorId: number,
      targetId: number,
      patch: AdminUpdateUserInput,
    ): PublicUser {
      const target = repository.findPublicById(targetId);
      if (!target) {
        throw new NotFoundError('User not found');
      }

      const nextRole = patch.role ?? target.role;
      const nextStatus = patch.status ?? target.status;

      if (actorId === targetId && nextStatus !== 'active') {
        throw new ConflictError('You cannot deactivate or suspend your own account');
      }
      if (actorId === targetId && target.role === 'admin' && nextRole !== 'admin') {
        throw new ConflictError('You cannot remove your own admin role');
      }

      const wasActiveAdmin = target.role === 'admin' && target.status === 'active';
      const staysActiveAdmin = nextRole === 'admin' && nextStatus === 'active';
      if (wasActiveAdmin && !staysActiveAdmin && repository.countActiveAdmins() <= 1) {
        throw new ConflictError('Cannot demote or deactivate the last active admin account');
      }

      const nowIso = new Date().toISOString();
      const updated = repository.updateUserAdmin(targetId, patch, nowIso);

      // Revoke active sessions immediately whenever access is reduced or status is non-active.
      if (nextStatus !== 'active' || (target.role !== nextRole && nextRole !== 'admin')) {
        repository.revokeAllSessionsForUser(targetId, nowIso);
      }

      logger.info('Admin updated user', {
        actorId,
        targetId,
        role: updated.role,
        status: updated.status,
      });
      return updated;
    },

    async resetUserPasswordByAdmin(
      actorId: number,
      targetId: number,
      newPassword: string,
    ): Promise<{ revokedSessions: number }> {
      const target = repository.findPublicById(targetId);
      if (!target) {
        throw new NotFoundError('User not found');
      }

      const passwordHash = await hashPassword(newPassword);
      const nowIso = new Date().toISOString();
      repository.updatePasswordHash(targetId, passwordHash, nowIso);
      const revokedSessions = repository.revokeAllSessionsForUser(targetId, nowIso);

      logger.info('Admin reset user password', { actorId, targetId, revokedSessions });
      return { revokedSessions };
    },

    deleteUserByAdmin(actorId: number, targetId: number): void {
      if (actorId === targetId) {
        throw new ConflictError('You cannot delete your own account');
      }

      const target = repository.findPublicById(targetId);
      if (!target) {
        throw new NotFoundError('User not found');
      }

      if (target.role === 'admin' && target.status === 'active' && repository.countActiveAdmins() <= 1) {
        throw new ConflictError('Cannot delete the last active admin account');
      }

      repository.deleteUser(targetId);
      logger.info('Admin deleted user', { actorId, targetId, email: target.email });
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
