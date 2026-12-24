import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type DatabaseStatus = 'connected' | 'disconnected' | 'error';

export interface DatabaseHealth {
  status: DatabaseStatus;
  engine: 'sqlite';
  latencyMs?: number;
  error?: string;
}

export interface DatabaseConnection {
  readonly path: string;
  readonly client: DatabaseSync;
  isOpen(): boolean;
  healthCheck(): DatabaseHealth;
  close(): void;
}

export function connectDatabase(databasePath: string): DatabaseConnection {
  const isMemory = databasePath === ':memory:';
  if (!isMemory) {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }

  const client = new DatabaseSync(databasePath);

  if (!isMemory) {
    client.exec('PRAGMA journal_mode = WAL;');
  }
  client.exec('PRAGMA foreign_keys = ON;');
  client.exec('PRAGMA busy_timeout = 5000;');

  let open = true;

  return {
    path: databasePath,
    client,
    isOpen(): boolean {
      return open;
    },
    healthCheck(): DatabaseHealth {
      if (!open) {
        return {
          status: 'disconnected',
          engine: 'sqlite',
          error: 'Database connection is closed',
        };
      }

      const start = performance.now();
      try {
        const row = client.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
        if (row?.ok !== 1) {
          return {
            status: 'error',
            engine: 'sqlite',
            error: 'Unexpected health check query result',
          };
        }

        return {
          status: 'connected',
          engine: 'sqlite',
          latencyMs: Number((performance.now() - start).toFixed(2)),
        };
      } catch (err) {
        return {
          status: 'error',
          engine: 'sqlite',
          error: err instanceof Error ? err.message : 'Unknown database error',
        };
      }
    },
    close(): void {
      if (!open) {
        return;
      }
      client.close();
      open = false;
    },
  };
}
