import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_MIGRATIONS_DIR = path.join(__dirname, 'migrations');

export interface AppliedMigration {
  id: number;
  name: string;
  applied_at: string;
}

export interface MigrationStatus {
  applied: readonly AppliedMigration[];
  pending: readonly string[];
}

export function ensureMigrationsTable(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
  `);
}

function listMigrationFiles(migrationsDir: string): string[] {
  if (!fs.existsSync(migrationsDir)) {
    return [];
  }

  return fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));
}

export function getMigrationStatus(
  db: DatabaseSync,
  migrationsDir: string = DEFAULT_MIGRATIONS_DIR,
): MigrationStatus {
  ensureMigrationsTable(db);

  const applied = db
    .prepare('SELECT id, name, applied_at FROM schema_migrations ORDER BY name ASC')
    .all() as unknown as AppliedMigration[];

  const appliedNames = new Set(applied.map((row) => row.name));
  const pending = listMigrationFiles(migrationsDir).filter((file) => !appliedNames.has(file));

  return { applied, pending };
}

export function runMigrations(
  db: DatabaseSync,
  migrationsDir: string = DEFAULT_MIGRATIONS_DIR,
): string[] {
  const { pending } = getMigrationStatus(db, migrationsDir);
  if (pending.length === 0) {
    return [];
  }

  const insertMigration = db.prepare('INSERT INTO schema_migrations (name) VALUES (?)');
  const executed: string[] = [];

  for (const filename of pending) {
    const filePath = path.join(migrationsDir, filename);
    const sql = fs.readFileSync(filePath, 'utf8');

    db.exec('BEGIN;');
    try {
      db.exec(sql);
      insertMigration.run(filename);
      db.exec('COMMIT;');
      executed.push(filename);
    } catch (error) {
      db.exec('ROLLBACK;');
      throw new Error(
        `Migration "${filename}" failed: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
  }

  return executed;
}
