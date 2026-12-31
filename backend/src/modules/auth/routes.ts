import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { Logger } from '../../common/logger.js';
import { sendSuccess } from '../../common/response.js';
import type { ModuleRouteDefinition } from '../../common/types.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { createAuthMiddleware, extractBearerToken } from './middleware.js';
import { createAuthRepository } from './repository.js';
import { createAuthService, type AuthService } from './service.js';
import {
  parseAdminCreateUserInput,
  parseAdminResetPasswordInput,
  parseAdminUpdateUserInput,
  parseChangePasswordInput,
  parseListUsersQuery,
  parseLoginInput,
  parsePositiveId,
  parseRegisterInput,
  parseUpdateProfileInput,
} from './validation.js';

export interface AuthModuleOptions {
  db: DatabaseSync;
  logger: Logger;
  sessionTtlHours: number;
  bootstrapAdminEmail?: string;
  bootstrapAdminPassword?: string;
  disableRateLimit?: boolean;
}

export interface AuthModuleBundle {
  authService: AuthService;
  authenticate: ReturnType<typeof createAuthMiddleware>['authenticate'];
  authorize: ReturnType<typeof createAuthMiddleware>['authorize'];
  routes: ModuleRouteDefinition[];
}

export function createAuthModule(options: AuthModuleOptions): AuthModuleBundle {
  const repository = createAuthRepository(options.db);
  const authService = createAuthService({
    repository,
    logger: options.logger,
    sessionTtlHours: options.sessionTtlHours,
    bootstrapAdminEmail: options.bootstrapAdminEmail,
    bootstrapAdminPassword: options.bootstrapAdminPassword,
  });

  const { authenticate, authorize } = createAuthMiddleware(authService);

  const authRateLimit = options.disableRateLimit
    ? (_req: unknown, _res: unknown, next: () => void) => next()
    : createRateLimiter({
        windowMs: 15 * 60 * 1000,
        maxRequests: 30,
        message: 'Too many authentication attempts. Please wait before trying again.',
      });

  // ---- /api/v1/auth ----
  const authRouter = Router();

  authRouter.post('/register', authRateLimit, async (req, res, next) => {
    try {
      const input = parseRegisterInput(req.body);
      const result = await authService.register(input, {
        userAgent: req.header('user-agent') ?? null,
        ipAddress: req.ip ?? null,
      });
      sendSuccess(res, result, 201);
    } catch (err) {
      next(err);
    }
  });

  authRouter.post('/login', authRateLimit, async (req, res, next) => {
    try {
      const input = parseLoginInput(req.body);
      const result = await authService.login(input, {
        userAgent: req.header('user-agent') ?? null,
        ipAddress: req.ip ?? null,
      });
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  });

  authRouter.post('/logout', (req, res, next) => {
    try {
      authService.logout(extractBearerToken(req));
      sendSuccess(res, { authenticated: false });
    } catch (err) {
      next(err);
    }
  });

  authRouter.post('/logout-all', authenticate, (req, res, next) => {
    try {
      const auth = res.locals.auth!;
      const revokedSessions = authService.logoutAll(auth.user.id);
      void req;
      sendSuccess(res, { authenticated: false, revokedSessions });
    } catch (err) {
      next(err);
    }
  });

  authRouter.get('/me', authenticate, (_req, res, next) => {
    try {
      const auth = res.locals.auth!;
      const token = res.locals.authToken!;
      const sessions = authService.listOwnSessions(auth.user.id, token);
      sendSuccess(res, {
        user: auth.user,
        session: {
          id: auth.sessionId,
          expiresAt: auth.expiresAt,
          activeCount: sessions.length,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  authRouter.patch('/me', authenticate, (req, res, next) => {
    try {
      const auth = res.locals.auth!;
      const patch = parseUpdateProfileInput(req.body);
      const user = authService.updateOwnProfile(auth.user.id, patch);
      sendSuccess(res, { user });
    } catch (err) {
      next(err);
    }
  });

  authRouter.post('/change-password', authenticate, async (req, res, next) => {
    try {
      const auth = res.locals.auth!;
      const input = parseChangePasswordInput(req.body);
      const result = await authService.changeOwnPassword(auth.user.id, auth.sessionId, input);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  });

  authRouter.get('/sessions', authenticate, (_req, res, next) => {
    try {
      const auth = res.locals.auth!;
      const token = res.locals.authToken!;
      const sessions = authService.listOwnSessions(auth.user.id, token);
      sendSuccess(res, { sessions });
    } catch (err) {
      next(err);
    }
  });

  authRouter.delete('/sessions/:id', authenticate, (req, res, next) => {
    try {
      const auth = res.locals.auth!;
      const sessionId = parsePositiveId(req.params.id, 'session id');
      authService.revokeOwnSession(auth.user.id, sessionId);
      sendSuccess(res, { revoked: true, sessionId });
    } catch (err) {
      next(err);
    }
  });

  // ---- /api/v1/users (Admin RBAC only) ----
  const usersRouter = Router();
  usersRouter.use(authenticate, authorize('admin'));

  usersRouter.get('/', (req, res, next) => {
    try {
      const query = parseListUsersQuery(req.query as Record<string, unknown>);
      const result = authService.listUsers(query);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  });

  usersRouter.post('/', async (req, res, next) => {
    try {
      const auth = res.locals.auth!;
      const input = parseAdminCreateUserInput(req.body);
      const user = await authService.createUserByAdmin(auth.user.id, input);
      sendSuccess(res, { user }, 201);
    } catch (err) {
      next(err);
    }
  });

  usersRouter.get('/:id', (req, res, next) => {
    try {
      const userId = parsePositiveId(req.params.id, 'user id');
      const user = authService.getUserById(userId);
      sendSuccess(res, { user });
    } catch (err) {
      next(err);
    }
  });

  usersRouter.patch('/:id', (req, res, next) => {
    try {
      const auth = res.locals.auth!;
      const userId = parsePositiveId(req.params.id, 'user id');
      const patch = parseAdminUpdateUserInput(req.body);
      const user = authService.updateUserByAdmin(auth.user.id, userId, patch);
      sendSuccess(res, { user });
    } catch (err) {
      next(err);
    }
  });

  usersRouter.post('/:id/reset-password', async (req, res, next) => {
    try {
      const auth = res.locals.auth!;
      const userId = parsePositiveId(req.params.id, 'user id');
      const { newPassword } = parseAdminResetPasswordInput(req.body);
      const result = await authService.resetUserPasswordByAdmin(
        auth.user.id,
        userId,
        newPassword,
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  });

  usersRouter.delete('/:id', (req, res, next) => {
    try {
      const auth = res.locals.auth!;
      const userId = parsePositiveId(req.params.id, 'user id');
      authService.deleteUserByAdmin(auth.user.id, userId);
      sendSuccess(res, { deleted: true, userId });
    } catch (err) {
      next(err);
    }
  });

  return {
    authService,
    authenticate,
    authorize,
    routes: [
      { basePath: '/auth', router: authRouter },
      { basePath: '/users', router: usersRouter },
    ],
  };
}
