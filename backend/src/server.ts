import type { Server } from 'node:http';
import { createApp } from './app.js';
import { createLogger } from './common/logger.js';
import { loadConfig, loadEnvFile } from './config/env.js';
import { connectDatabase } from './database/client.js';
import { runMigrations } from './database/migrator.js';
import { createCollectionsModule } from './modules/collections/routes.js';

function startServer(): void {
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

  const collectionsModule = createCollectionsModule({
    db: database.client,
    adminAccessKey: config.adminAccessKey,
  });

  const app = createApp({
    config,
    database,
    logger,
    moduleRoutes: [collectionsModule],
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

try {
  startServer();
} catch (error) {
  process.stderr.write(
    `Failed to start backend server: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
}
