import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { connectDatabase } from '../../src/database/client.js';
import { getMigrationStatus, runMigrations } from '../../src/database/migrator.js';

describe('database client and migrator', () => {
  it('connects to an in-memory SQLite database and reports healthy status', () => {
    const db = connectDatabase(':memory:');
    try {
      assert.equal(db.isOpen(), true);
      const health = db.healthCheck();
      assert.equal(health.status, 'connected');
      assert.equal(health.engine, 'sqlite');
      assert.equal(typeof health.latencyMs, 'number');
    } finally {
      db.close();
    }

    assert.equal(db.isOpen(), false);
    const closedHealth = db.healthCheck();
    assert.equal(closedHealth.status, 'disconnected');
  });

  it('handles zero migration files and initializes schema_migrations table', () => {
    const db = connectDatabase(':memory:');
    try {
      const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-waste-empty-mig-'));
      try {
        assert.deepEqual(runMigrations(db.client, emptyDir), []);
        const status = getMigrationStatus(db.client, emptyDir);
        assert.deepEqual(status.applied, []);
        assert.deepEqual(status.pending, []);
      } finally {
        fs.rmSync(emptyDir, { recursive: true, force: true });
      }
    } finally {
      db.close();
    }
  });

  it('applies SQL migrations in order and is idempotent on re-run', () => {
    const db = connectDatabase(':memory:');
    const migDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-waste-mig-'));
    try {
      fs.writeFileSync(
        path.join(migDir, '001_create_probe.sql'),
        'CREATE TABLE _probe (id INTEGER PRIMARY KEY, label TEXT NOT NULL);',
      );
      fs.writeFileSync(
        path.join(migDir, '002_seed_probe.sql'),
        "INSERT INTO _probe (label) VALUES ('foundation-check');",
      );

      const firstRun = runMigrations(db.client, migDir);
      assert.deepEqual(firstRun, ['001_create_probe.sql', '002_seed_probe.sql']);

      const row = db.client.prepare('SELECT label FROM _probe WHERE id = 1').get() as
        | { label: string }
        | undefined;
      assert.equal(row?.label, 'foundation-check');

      const secondRun = runMigrations(db.client, migDir);
      assert.deepEqual(secondRun, []);

      const status = getMigrationStatus(db.client, migDir);
      assert.equal(status.applied.length, 2);
      assert.deepEqual(status.pending, []);
    } finally {
      fs.rmSync(migDir, { recursive: true, force: true });
      db.close();
    }
  });

  it('rolls back a failing migration without recording it as applied', () => {
    const db = connectDatabase(':memory:');
    const migDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-waste-fail-mig-'));
    try {
      fs.writeFileSync(
        path.join(migDir, '001_broken.sql'),
        'CREATE TABLE _partial (id INTEGER PRIMARY KEY); INVALID SQL;',
      );

      assert.throws(() => runMigrations(db.client, migDir), /001_broken\.sql/);

      const status = getMigrationStatus(db.client, migDir);
      assert.deepEqual(status.applied, []);
      assert.deepEqual(status.pending, ['001_broken.sql']);

      const table = db.client
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='_partial'")
        .get();
      assert.equal(table, undefined);
    } finally {
      fs.rmSync(migDir, { recursive: true, force: true });
      db.close();
    }
  });
});
