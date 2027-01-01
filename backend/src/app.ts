import express, { type Application } from 'express';
import { createLogger, type Logger } from './common/logger.js';
import type { ModuleRouteDefinition } from './common/types.js';
import type { AppConfig } from './config/env.js';
import type { DatabaseConnection } from './database/client.js';
import { createCorsMiddleware } from './middleware/cors.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { createRequestLoggerMiddleware } from './middleware/requestLogger.js';
import { registerRoutes } from './routes/index.js';

export interface CreateAppOptions {
  config: AppConfig;
  database: DatabaseConnection;
  logger?: Logger;
  moduleRoutes?: readonly ModuleRouteDefinition[];
}

export function createApp(options: CreateAppOptions): Application {
  const { config, database, moduleRoutes } = options;
  const logger =
    options.logger ?? createLogger({ level: config.logLevel, pretty: !config.isProduction });

  const app = express();
  app.disable('x-powered-by');
  if (config.isProduction) {
    app.set('trust proxy', 1);
  }

  app.locals.config = config;
  app.locals.database = database;
  app.locals.logger = logger;

  app.use(requestIdMiddleware);
  app.use(createCorsMiddleware(config.corsOrigins));
  app.use(createRequestLoggerMiddleware(logger));
  app.use(express.json({ limit: '1mb' }));

  registerRoutes(app, { config, database, moduleRoutes });

  app.use(notFoundHandler);
  app.use(createErrorHandler({ logger, isProduction: config.isProduction }));

  return app;
}
