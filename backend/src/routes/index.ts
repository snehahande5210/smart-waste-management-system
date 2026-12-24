import { Router } from 'express';
import { ServiceUnavailableError } from '../common/errors.js';
import { sendSuccess } from '../common/response.js';
import type { ModuleRouteDefinition } from '../common/types.js';
import type { AppConfig } from '../config/env.js';
import type { DatabaseConnection } from '../database/client.js';

export interface RouteRegistrationOptions {
  config: AppConfig;
  database: DatabaseConnection;
  /**
   * Future business module routers will be mounted under `config.apiPrefix`.
   * Leave empty during the foundation phase.
   */
  moduleRoutes?: readonly ModuleRouteDefinition[];
}

export function createHealthRouter(config: AppConfig, database: DatabaseConnection): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const dbHealth = database.healthCheck();
    sendSuccess(res, {
      status: 'ok',
      environment: config.nodeEnv,
      uptimeSeconds: Number(process.uptime().toFixed(2)),
      timestamp: new Date().toISOString(),
      database: dbHealth,
    });
  });

  router.get('/health/ready', (_req, _res, next) => {
    const dbHealth = database.healthCheck();
    if (dbHealth.status !== 'connected') {
      next(
        new ServiceUnavailableError('Database is not ready', {
          database: dbHealth,
        }),
      );
      return;
    }

    sendSuccess(_res, {
      status: 'ready',
      timestamp: new Date().toISOString(),
      database: dbHealth,
    });
  });

  return router;
}

export function createApiRouter(moduleRoutes: readonly ModuleRouteDefinition[] = []): Router {
  const router = Router();

  // Register future module routers here, for example:
  // router.use('/bins', createBinsRouter(deps));
  for (const mod of moduleRoutes) {
    router.use(mod.basePath, mod.router);
  }

  return router;
}

export function registerRoutes(app: Router, options: RouteRegistrationOptions): void {
  const { config, database, moduleRoutes = [] } = options;

  app.use(createHealthRouter(config, database));
  app.use(config.apiPrefix, createApiRouter(moduleRoutes));
}
