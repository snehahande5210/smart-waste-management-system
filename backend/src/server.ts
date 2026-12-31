import type { Server } from 'node:http';
import { createApp } from './app.js';
import { createLogger } from './common/logger.js';
import { loadConfig, loadEnvFile } from './config/env.js';
import { connectDatabase } from './database/client.js';
import { runMigrations } from './database/migrator.js';
import { createAuthModule } from './modules/auth/routes.js';
import { createBinsModule } from './modules/bins/routes.js';
import { createCollectionsModule } from './modules/collections/routes.js';
import { createComplaintsModule } from './modules/complaints/routes.js';
import { createDispatchModule } from './modules/dispatch/routes.js';
import { createRecyclingModule } from './modules/recycling/routes.js';
import { createNotificationsModule } from './modules/notifications/routes.js';
import { createOpsModule } from './modules/ops/routes.js';
import { createAiModule } from './modules/ai/routes.js';
import { createAiService } from './modules/ai/service.js';
import { createCorporationModule } from './modules/corporation/routes.js';
import { createStaffModule } from './modules/staff/routes.js';

async function startServer(): Promise<void> {
  loadEnvFile();
  const config = loadConfig();
  const logger = createLogger({ level: config.logLevel, pretty: !config.isProduction });

  const database = connectDatabase(config.databasePath);
  const appliedMigrations = runMigrations(database.client);
  const dbHealth = database.healthCheck();

  logger.info('Database initialized', {
    engine: dbHealth.engine,
    status: dbHealth.status,
    path: database.path,
    appliedMigrations: appliedMigrations.length,
  });

  const authModule = createAuthModule({
    db: database.client,
    logger,
    sessionTtlHours: config.authSessionTtlHours,
    bootstrapAdminEmail: config.bootstrapAdminEmail,
    bootstrapAdminPassword: config.bootstrapAdminPassword,
  });
  await authModule.authService.ensureBootstrapAdmin();

  // Municipal notifications feed shared by Modules 2-4 as an event sink.
  const notificationsModule = createNotificationsModule({
    db: database.client,
    logger,
    authenticate: authModule.authenticate,
  });
  const notify = notificationsModule.service.record.bind(notificationsModule.service);

  const binsModule = createBinsModule({
    db: database.client,
    logger,
    authService: authModule.authService,
    authenticate: authModule.authenticate,
    authorize: authModule.authorize,
    notify,
  });

  const complaintsModule = createComplaintsModule({
    db: database.client,
    logger,
    authService: authModule.authService,
    authenticate: authModule.authenticate,
    authorize: authModule.authorize,
    notify,
  });

  const dispatchModule = createDispatchModule({
    db: database.client,
    logger,
    authenticate: authModule.authenticate,
    authorize: authModule.authorize,
  });

  const recyclingModule = createRecyclingModule({
    db: database.client,
    logger,
    authenticate: authModule.authenticate,
    authorize: authModule.authorize,
  });

  const opsModule = createOpsModule({
    db: database.client,
    logger,
    authenticate: authModule.authenticate,
    authorize: authModule.authorize,
  });

  const aiModule = createAiModule({
    service: createAiService({
      apiKey: config.geminiApiKey,
      model: config.aiModel,
      logger,
      opsService: opsModule.service,
    }),
    authenticate: authModule.authenticate,
    authorize: authModule.authorize,
  });

  const collectionsModule = createCollectionsModule({
    db: database.client,
    adminAccessKey: config.adminAccessKey,
    authService: authModule.authService,
  });

  const staffModule = createStaffModule({
    db: database.client,
    logger,
    authenticate: authModule.authenticate,
    authorize: authModule.authorize,
  });

  const corporationModule = createCorporationModule({
    db: database.client,
    logger,
    authenticate: authModule.authenticate,
    authorize: authModule.authorize,
  });
  await corporationModule.seedInitialHierarchyAccounts();

  const app = createApp({
    config,
    database,
    logger,
    moduleRoutes: [
      ...authModule.routes,
      binsModule,
      complaintsModule,
      dispatchModule,
      recyclingModule,
      notificationsModule.routes,
      opsModule.routes,
      aiModule,
      collectionsModule,
      staffModule,
      corporationModule.routes,
    ],
  });

  const server: Server = app.listen(config.port, config.host, () => {
    logger.info('Backend server started', {
      environment: config.nodeEnv,
      host: config.host,
      port: config.port,
      apiPrefix: config.apiPrefix,
      healthUrl: `http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}/health`,
    });
  });

  let shuttingDown = false;

  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;

    logger.info('Shutdown signal received', { signal });

    const forceTimer = setTimeout(() => {
      logger.error('Forced shutdown after timeout', { timeoutMs: config.shutdownTimeoutMs });
      database.close();
      process.exit(1);
    }, config.shutdownTimeoutMs);
    forceTimer.unref();

    server.close((err) => {
      clearTimeout(forceTimer);
      if (err) {
        logger.error('Error closing HTTP server', { err });
      } else {
        logger.info('HTTP server closed');
      }

      try {
        database.close();
        logger.info('Database connection closed');
      } catch (dbErr) {
        logger.error('Error closing database connection', { err: dbErr });
        process.exit(1);
      }

      process.exit(err ? 1 : 0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.on('error', (err) => {
    logger.error('HTTP server failed to start', { err });
    database.close();
    process.exit(1);
  });
}

startServer().catch((error) => {
  process.stderr.write(
    `Failed to start backend server: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
});
