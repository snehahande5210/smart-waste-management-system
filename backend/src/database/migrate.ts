import { createLogger } from '../common/logger.js';
import { loadConfig, loadEnvFile } from '../config/env.js';
import { connectDatabase } from './client.js';
import { getMigrationStatus, runMigrations } from './migrator.js';

function main(): void {
  loadEnvFile();
  const config = loadConfig();
  const logger = createLogger({ level: config.logLevel, pretty: !config.isProduction });
  const command = process.argv[2] ?? 'up';

  const db = connectDatabase(config.databasePath);
  try {
    if (command === 'up') {
      const executed = runMigrations(db.client);
      if (executed.length === 0) {
        logger.info('No pending database migrations', { databasePath: config.databasePath });
      } else {
        logger.info('Applied database migrations', { count: executed.length, migrations: executed });
      }
      return;
    }

    if (command === 'status') {
      const status = getMigrationStatus(db.client);
      logger.info('Database migration status', {
        databasePath: config.databasePath,
        applied: status.applied.map((m) => m.name),
        pending: status.pending,
      });
      return;
    }

    throw new Error(`Unknown migration command "${command}". Expected "up" or "status".`);
  } finally {
    db.close();
  }
}

try {
  main();
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
