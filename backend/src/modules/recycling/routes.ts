import { Router, type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { Logger } from '../../common/logger.js';
import { sendSuccess } from '../../common/response.js';
import type { ModuleRouteDefinition } from '../../common/types.js';
import type { RecordNotificationInput } from '../notifications/types.js';
import { createNotificationsRepository } from '../notifications/repository.js';
import { createRecyclingRepository } from './repository.js';
import { createRecyclingService } from './service.js';
import {
  parseCreateBatchInput,
  parseListBatchesQuery,
  parsePositiveId,
  parseUpdateBatchInput,
  parseVerifyBatchInput,
} from './validation.js';

export interface RecyclingModuleOptions {
  db: DatabaseSync;
  logger: Logger;
  authenticate: (req: Request, res: Response, next: NextFunction) => void;
  authorize: (
    ...roles: Array<'admin' | 'operator' | 'worker' | 'citizen'>
  ) => (req: Request, res: Response, next: NextFunction) => void;
}

function createRecyclingNotifier(db: DatabaseSync, logger: Logger) {
  const notificationsRepository = createNotificationsRepository(db);
  return (input: RecordNotificationInput): void => {
    try {
      notificationsRepository.create(input);
    } catch (err) {
      logger.warn('Failed to record recycling notification', { err });
    }
  };
}

export function createRecyclingModule(options: RecyclingModuleOptions): ModuleRouteDefinition {
  const repository = createRecyclingRepository(options.db);
  repository.seedInitialBatches();

  const service = createRecyclingService({
    repository,
    logger: options.logger,
    notify: createRecyclingNotifier(options.db, options.logger),
  });

  const router = Router();
  const { authenticate, authorize } = options;

  // Public diversion dashboard reads (facility names and weights are operational data).
  router.get('/', (req, res, next) => {
    try {
      const query = parseListBatchesQuery(req.query as Record<string, unknown>);
      sendSuccess(res, service.listBatches(query));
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
      const input = parseCreateBatchInput(req.body);
      const batch = service.createBatch(input, res.locals.auth!.user.id);
      sendSuccess(res, { batch }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', authenticate, authorize('admin', 'operator'), (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'batch id');
      const patch = parseUpdateBatchInput(req.body);
      const batch = service.updateBatch(id, patch, res.locals.auth!.user.id);
      sendSuccess(res, { batch });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/verify', authenticate, authorize('admin', 'operator'), (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'batch id');
      const input = parseVerifyBatchInput(req.body);
      const batch = service.verifyBatch(id, input, res.locals.auth!.user.id);
      sendSuccess(res, { batch });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/process', authenticate, authorize('admin', 'operator'), (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'batch id');
      const batch = service.processBatch(id, res.locals.auth!.user.id);
      sendSuccess(res, { batch });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', authenticate, authorize('admin'), (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'batch id');
      service.deleteBatch(id, res.locals.auth!.user.id);
      sendSuccess(res, { deleted: true, batchId: id });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'batch id');
      sendSuccess(res, { batch: service.getBatch(id) });
    } catch (err) {
      next(err);
    }
  });

  return {
    basePath: '/recycling',
    router,
  };
}
