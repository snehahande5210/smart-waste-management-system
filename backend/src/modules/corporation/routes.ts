import { Router, type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { Logger } from '../../common/logger.js';
import { sendSuccess } from '../../common/response.js';
import type { ModuleRouteDefinition } from '../../common/types.js';
import { createCorporationRepository } from './repository.js';
import { createCorporationService } from './service.js';
import {
  parseAssignTaskInput,
  parseAssignWardInput,
  parseLinkWorkerInput,
  parsePositiveId,
  parseTaskStatusInput,
  parseUpdateCorporationInput,
} from './validation.js';

export interface CorporationModuleOptions {
  db: DatabaseSync;
  logger: Logger;
  authenticate: (req: Request, res: Response, next: NextFunction) => void;
  authorize: (
    ...roles: Array<'admin' | 'operator' | 'worker' | 'citizen'>
  ) => (req: Request, res: Response, next: NextFunction) => void;
}

export interface CorporationModuleBundle {
  routes: ModuleRouteDefinition;
  seedInitialHierarchyAccounts: () => Promise<void>;
}

export function createCorporationModule(options: CorporationModuleOptions): CorporationModuleBundle {
  const repository = createCorporationRepository(options.db);
  const service = createCorporationService({
    repository,
    logger: options.logger,
  });

  const router = Router();
  const { authenticate, authorize } = options;

  // Public non-PII Municipal Corporation authority header & 5-tier hierarchy summary
  router.get('/authority', (_req, res, next) => {
    try {
      sendSuccess(res, service.getAuthoritySummary());
    } catch (err) {
      next(err);
    }
  });

  // Update Municipal Corporation main authority details (Municipal Admin only)
  router.patch('/authority', authenticate, authorize('admin'), (req, res, next) => {
    try {
      const input = parseUpdateCorporationInput(req.body);
      const corporation = service.updateAuthority(input, res.locals.auth!.user.id);
      sendSuccess(res, { corporation });
    } catch (err) {
      next(err);
    }
  });

  // Role-based dashboard for Admin, Ward Officer, Collection Staff, or Citizen
  router.get('/dashboard', authenticate, (_req, res, next) => {
    try {
      const dashboard = service.getRoleDashboard(res.locals.auth!.user);
      sendSuccess(res, { dashboard });
    } catch (err) {
      next(err);
    }
  });

  // Admin: Ward Officer & Collection Staff account bindings
  router.get('/assignments', authenticate, authorize('admin'), (_req, res, next) => {
    try {
      sendSuccess(res, service.getAssignmentsDirectory());
    } catch (err) {
      next(err);
    }
  });

  router.get('/assignable-workers', authenticate, authorize('admin', 'operator'), (req, res, next) => {
    try {
      sendSuccess(res, service.getAssignableWorkers(res.locals.auth!.user));
    } catch (err) {
      next(err);
    }
  });

  router.put('/ward-assignments/:userId', authenticate, authorize('admin'), (req, res, next) => {
    try {
      const userId = parsePositiveId(req.params.userId, 'userId');
      const { wardId } = parseAssignWardInput(req.body);
      sendSuccess(res, service.assignWardOfficer(userId, wardId, res.locals.auth!.user.id));
    } catch (err) {
      next(err);
    }
  });

  router.put('/worker-links/:userId', authenticate, authorize('admin'), (req, res, next) => {
    try {
      const userId = parsePositiveId(req.params.userId, 'userId');
      const { workerId } = parseLinkWorkerInput(req.body);
      sendSuccess(res, service.linkWorkerAccount(userId, workerId, res.locals.auth!.user.id));
    } catch (err) {
      next(err);
    }
  });

  // Ward operations (Admin sees all or filtered ward; Ward Officer strictly locked to assigned ward)
  router.get('/ward-operations', authenticate, authorize('admin', 'operator'), (req, res, next) => {
    try {
      const wardId =
        typeof req.query.wardId === 'string' && req.query.wardId.trim() !== '' && req.query.wardId !== 'all'
          ? parsePositiveId(req.query.wardId.trim(), 'wardId')
          : undefined;
      sendSuccess(res, service.getWardOperations(res.locals.auth!.user, wardId));
    } catch (err) {
      next(err);
    }
  });

  // Assigned pickup tasks (Admin, Ward Officer, Collection Staff)
  router.get('/my-tasks', authenticate, authorize('admin', 'operator', 'worker'), (_req, res, next) => {
    try {
      sendSuccess(res, service.getMyTasks(res.locals.auth!.user));
    } catch (err) {
      next(err);
    }
  });

  // Assign a pickup request to a collection worker (Admin or Ward Officer in own ward)
  router.post('/assign-task', authenticate, authorize('admin', 'operator'), (req, res, next) => {
    try {
      const { pickupId, workerId } = parseAssignTaskInput(req.body);
      const task = service.assignTask(res.locals.auth!.user, pickupId, workerId);
      sendSuccess(res, { task });
    } catch (err) {
      next(err);
    }
  });

  // Update collection status (Worker only own assigned task; Officer own ward; Admin any)
  router.patch(
    '/my-tasks/:pickupId/status',
    authenticate,
    authorize('admin', 'operator', 'worker'),
    (req, res, next) => {
      try {
        const pickupId = parsePositiveId(req.params.pickupId, 'pickupId');
        const { status } = parseTaskStatusInput(req.body);
        const task = service.updateTaskStatus(res.locals.auth!.user, pickupId, status);
        sendSuccess(res, { task });
      } catch (err) {
        next(err);
      }
    },
  );

  return {
    routes: {
      basePath: '/corporation',
      router,
    },
    seedInitialHierarchyAccounts: () => repository.seedInitialHierarchyAccounts(),
  };
}
