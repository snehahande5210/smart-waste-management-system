import { Router, type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { Logger } from '../../common/logger.js';
import { sendSuccess } from '../../common/response.js';
import type { ModuleRouteDefinition } from '../../common/types.js';
import { createNotificationsRepository } from './repository.js';
import { createNotificationsService } from './service.js';
import { parseListNotificationsQuery, parsePositiveId } from './validation.js';

export interface NotificationsModuleOptions {
  db: DatabaseSync;
  logger: Logger;
  authenticate: (req: Request, res: Response, next: NextFunction) => void;
}

export interface NotificationsModule {
  routes: ModuleRouteDefinition;
  service: ReturnType<typeof createNotificationsService>;
}

export function createNotificationsModule(
  options: NotificationsModuleOptions,
): NotificationsModule {
  const repository = createNotificationsRepository(options.db);
  const service = createNotificationsService({ repository, logger: options.logger });

  const router = Router();
  const { authenticate } = options;

  router.get('/', authenticate, (req, res, next) => {
    try {
      const query = parseListNotificationsQuery(req.query as Record<string, unknown>);
      sendSuccess(res, service.listForUser(res.locals.auth!.user, query));
    } catch (err) {
      next(err);
    }
  });

  router.get('/unread-count', authenticate, (_req, res, next) => {
    try {
      sendSuccess(res, { unreadCount: service.unreadCountForUser(res.locals.auth!.user) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/read', authenticate, (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'notification id');
      sendSuccess(res, { notification: service.markRead(id, res.locals.auth!.user) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/read-all', authenticate, (req, res, next) => {
    try {
      sendSuccess(res, service.markAllRead(res.locals.auth!.user));
    } catch (err) {
      next(err);
    }
  });

  return {
    routes: {
      basePath: '/notifications',
      router,
    },
    service,
  };
}
