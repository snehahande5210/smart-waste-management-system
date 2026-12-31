import { Router, type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { Logger } from '../../common/logger.js';
import { sendSuccess } from '../../common/response.js';
import type { ModuleRouteDefinition } from '../../common/types.js';
import { createOpsRepository } from './repository.js';
import { createOpsService } from './service.js';

export interface OpsModuleOptions {
  db: DatabaseSync;
  logger: Logger;
  authenticate: (req: Request, res: Response, next: NextFunction) => void;
  authorize: (
    ...roles: Array<'admin' | 'operator' | 'worker' | 'citizen'>
  ) => (req: Request, res: Response, next: NextFunction) => void;
}

export interface OpsModule {
  routes: ModuleRouteDefinition;
  service: ReturnType<typeof createOpsService>;
}

export function createOpsModule(options: OpsModuleOptions): OpsModule {
  const repository = createOpsRepository(options.db);
  const service = createOpsService({ repository, logger: options.logger });

  const router = Router();
  const { authenticate, authorize } = options;

  // Municipal operations control center report (admin & operator only).
  router.get('/report', authenticate, authorize('admin', 'operator'), (_req, res, next) => {
    try {
      sendSuccess(res, { report: service.buildReport() });
    } catch (err) {
      next(err);
    }
  });

  return {
    routes: {
      basePath: '/ops',
      router,
    },
    service,
  };
}
