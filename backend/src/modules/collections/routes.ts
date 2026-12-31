import { Router, type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { ForbiddenError, UnauthorizedError } from '../../common/errors.js';
import { sendSuccess } from '../../common/response.js';
import type { ModuleRouteDefinition } from '../../common/types.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import type { AuthService } from '../auth/service.js';
import { createCollectionsRepository } from './repository.js';
import { createCollectionsService } from './service.js';
import {
  parseAdminLoginInput,
  parseAssignWorkerInput,
  parseCreateHouseholdInput,
  parseCreatePickupInput,
  parsePickupStatus,
  parsePositiveId,
  parseQrToken,
  parseStatusUpdateInput,
  parseUpdateLocationInput,
} from './validation.js';

function extractBearerToken(req: Request): string | undefined {
  const auth = req.header('authorization');
  if (!auth) {
    return undefined;
  }
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match?.[1]?.trim();
}

function extractTrackingToken(req: Request): string | undefined {
  const header = req.header('x-tracking-token');
  return header?.trim() || undefined;
}

export interface CollectionsModuleOptions {
  db: DatabaseSync;
  adminAccessKey: string;
  authService?: AuthService;
}

export function createCollectionsRouter(options: CollectionsModuleOptions): Router {
  const repository = createCollectionsRepository(options.db);
  repository.seedReferenceData();

  const service = createCollectionsService({
    repository,
    adminAccessKey: options.adminAccessKey,
  });

  const router = Router();
  const adminSessionRateLimit = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 30,
    message: 'Too many admin unlock attempts. Please wait before trying again.',
  });

  const requireAdmin = (req: Request, res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req);
    if (!token) {
      next(new UnauthorizedError('Admin authentication required'));
      return;
    }

    // 1. Prefer Module 1 RBAC user session if authService is wired.
    if (options.authService) {
      try {
        const auth = options.authService.verifyToken(token);
        if (auth.user.role !== 'admin' && auth.user.role !== 'operator') {
          next(new ForbiddenError('Admin or operator role is required for this action'));
          return;
        }
        res.locals.auth = auth;
        res.locals.authToken = token;
        next();
        return;
      } catch (err) {
        if (err instanceof ForbiddenError) {
          next(err);
          return;
        }
        // Otherwise fall through to legacy admin access key session check.
      }
    }

    // 2. Backwards-compatible ADMIN_ACCESS_KEY session token check.
    try {
      service.verifyAdminToken(token);
      next();
    } catch (err) {
      next(err);
    }
  };

  // ---- Public / QR-scoped citizen endpoints (no exposure of other citizens' GPS data) ----

  router.get('/qr/:qrToken', (req, res, next) => {
    try {
      const qrToken = parseQrToken(req.params.qrToken);
      const data = service.getHouseholdByQr(qrToken);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  });

  router.post('/qr/:qrToken/pickup', (req, res, next) => {
    try {
      const qrToken = parseQrToken(req.params.qrToken);
      const input = parseCreatePickupInput(req.body);
      const result = service.createPickupFromQr(qrToken, input);
      sendSuccess(res, result, 201);
    } catch (err) {
      next(err);
    }
  });

  router.get('/pickups/:id/status', (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'pickup id');
      const pickup = service.getCitizenPickupStatus(id, extractTrackingToken(req));
      sendSuccess(res, { pickup });
    } catch (err) {
      next(err);
    }
  });

  router.post('/pickups/:id/location', (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'pickup id');
      const input = parseUpdateLocationInput(req.body);
      const pickup = service.updateCitizenLocation(id, extractTrackingToken(req), input);
      sendSuccess(res, { pickup });
    } catch (err) {
      next(err);
    }
  });

  router.post('/pickups/:id/location/stop', (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'pickup id');
      const pickup = service.stopCitizenLocation(id, extractTrackingToken(req));
      sendSuccess(res, { pickup });
    } catch (err) {
      next(err);
    }
  });

  // ---- Admin authentication ----

  router.post('/admin/session', adminSessionRateLimit, (req, res, next) => {
    try {
      const { accessKey } = parseAdminLoginInput(req.body);
      const session = service.createAdminSession(accessKey);
      sendSuccess(res, session, 201);
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/session', (req, res, next) => {
    try {
      const session = service.verifyAdminToken(extractBearerToken(req));
      sendSuccess(res, { authenticated: true, expiresAt: session.expiresAt });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/admin/session', (req, res, next) => {
    try {
      service.revokeAdminToken(extractBearerToken(req));
      sendSuccess(res, { authenticated: false });
    } catch (err) {
      next(err);
    }
  });

  // ---- Protected Admin endpoints ----

  router.get('/households', requireAdmin, (_req, res, next) => {
    try {
      const households = service.listHouseholds();
      sendSuccess(res, { households });
    } catch (err) {
      next(err);
    }
  });

  router.post('/households', requireAdmin, (req, res, next) => {
    try {
      const input = parseCreateHouseholdInput(req.body);
      const household = service.createHousehold(input);
      sendSuccess(res, { household }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.get('/workers', requireAdmin, (_req, res, next) => {
    try {
      const workers = service.listWorkers();
      sendSuccess(res, { workers });
    } catch (err) {
      next(err);
    }
  });

  router.get('/pickups', requireAdmin, (req, res, next) => {
    try {
      const rawStatus = req.query.status;
      const statusFilter =
        rawStatus === undefined || rawStatus === '' ? undefined : parsePickupStatus(rawStatus);
      const pickups = service.listPickups(statusFilter);
      sendSuccess(res, { pickups });
    } catch (err) {
      next(err);
    }
  });

  router.get('/pickups/:id', requireAdmin, (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'pickup id');
      const pickup = service.getAdminPickupDetail(id);
      sendSuccess(res, { pickup });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/pickups/:id/assign', requireAdmin, (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'pickup id');
      const { workerId } = parseAssignWorkerInput(req.body);
      const pickup = service.assignWorker(id, workerId);
      sendSuccess(res, { pickup });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/pickups/:id/status', requireAdmin, (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'pickup id');
      const { status } = parseStatusUpdateInput(req.body);
      const pickup = service.updatePickupStatus(id, status);
      sendSuccess(res, { pickup });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export function createCollectionsModule(options: CollectionsModuleOptions): ModuleRouteDefinition {
  return {
    basePath: '/collections',
    router: createCollectionsRouter(options),
  };
}
