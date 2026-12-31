import { Router, type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { Logger } from '../../common/logger.js';
import { sendSuccess } from '../../common/response.js';
import type { ModuleRouteDefinition } from '../../common/types.js';
import type { RecordNotificationInput } from '../notifications/types.js';
import { createNotificationsRepository } from '../notifications/repository.js';
import { createDispatchRepository } from './repository.js';
import { createDispatchService } from './service.js';
import {
  parseAddStopInput,
  parseCreateRouteInput,
  parseListRoutesQuery,
  parsePositiveId,
  parseUpdateRouteInput,
} from './validation.js';

export interface DispatchModuleOptions {
  db: DatabaseSync;
  logger: Logger;
  authenticate: (req: Request, res: Response, next: NextFunction) => void;
  authorize: (
    ...roles: Array<'admin' | 'operator' | 'worker' | 'citizen'>
  ) => (req: Request, res: Response, next: NextFunction) => void;
}

function createDispatchNotifier(db: DatabaseSync, logger: Logger) {
  const notificationsRepository = createNotificationsRepository(db);
  return (input: RecordNotificationInput): void => {
    try {
      notificationsRepository.create(input);
    } catch (err) {
      logger.warn('Failed to record dispatch notification', { err });
    }
  };
}

export function createDispatchModule(options: DispatchModuleOptions): ModuleRouteDefinition {
  const repository = createDispatchRepository(options.db);
  repository.seedInitialRoutes();

  const service = createDispatchService({
    repository,
    logger: options.logger,
    notify: createDispatchNotifier(options.db, options.logger),
  });

  const router = Router();
  const { authenticate, authorize } = options;

  // Public read model for the municipal Control Center (no credentials involved).
  router.get('/', (req, res, next) => {
    try {
      const query = parseListRoutesQuery(req.query as Record<string, unknown>);
      sendSuccess(res, service.listRoutes(query));
    } catch (err) {
      next(err);
    }
  });

  router.get('/summary', (_req, res, next) => {
    try {
      sendSuccess(res, { summary: service.getSummary() });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', authenticate, authorize('admin', 'operator'), (req, res, next) => {
    try {
      const input = parseCreateRouteInput(req.body);
      const route = service.createRoute(input, res.locals.auth!.user.id);
      sendSuccess(res, { route }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', authenticate, authorize('admin', 'operator'), (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'route id');
      const patch = parseUpdateRouteInput(req.body);
      const route = service.updateRoute(id, patch, res.locals.auth!.user.id);
      sendSuccess(res, { route });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/stops', authenticate, authorize('admin', 'operator'), (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'route id');
      const input = parseAddStopInput(req.body);
      const route = service.addStop(id, input, res.locals.auth!.user.id);
      sendSuccess(res, { route }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:id/start',
    authenticate,
    authorize('admin', 'operator', 'worker'),
    (req, res, next) => {
      try {
        const id = parsePositiveId(req.params.id, 'route id');
        const route = service.startRoute(id, res.locals.auth!.user.id);
        sendSuccess(res, { route });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/complete',
    authenticate,
    authorize('admin', 'operator', 'worker'),
    (req, res, next) => {
      try {
        const id = parsePositiveId(req.params.id, 'route id');
        const route = service.completeRoute(id, res.locals.auth!.user.id);
        sendSuccess(res, { route });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post('/:id/cancel', authenticate, authorize('admin', 'operator'), (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'route id');
      const route = service.cancelRoute(id, res.locals.auth!.user.id);
      sendSuccess(res, { route });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:id/stops/:stopId/complete',
    authenticate,
    authorize('admin', 'operator', 'worker'),
    (req, res, next) => {
      try {
        const id = parsePositiveId(req.params.id, 'route id');
        const stopId = parsePositiveId(req.params.stopId, 'stop id');
        const route = service.settleStop(id, stopId, 'Completed', res.locals.auth!.user.id);
        sendSuccess(res, { route });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/stops/:stopId/skip',
    authenticate,
    authorize('admin', 'operator', 'worker'),
    (req, res, next) => {
      try {
        const id = parsePositiveId(req.params.id, 'route id');
        const stopId = parsePositiveId(req.params.stopId, 'stop id');
        const route = service.settleStop(id, stopId, 'Skipped', res.locals.auth!.user.id);
        sendSuccess(res, { route });
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete('/:id', authenticate, authorize('admin'), (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'route id');
      service.deleteRoute(id, res.locals.auth!.user.id);
      sendSuccess(res, { deleted: true, routeId: id });
    } catch (err) {
      next(err);
    }
  });

  // Detail route is registered last so numeric paths never shadow named ones.
  router.get('/:id', (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'route id');
      sendSuccess(res, { route: service.getRouteDetail(id) });
    } catch (err) {
      next(err);
    }
  });

  return {
    basePath: '/dispatch',
    router,
  };
}
