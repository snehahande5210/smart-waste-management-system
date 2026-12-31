import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/common/logger.js';
import { loadConfig } from '../../src/config/env.js';
import { connectDatabase } from '../../src/database/client.js';
import { runMigrations } from '../../src/database/migrator.js';
import { createAuthModule } from '../../src/modules/auth/routes.js';
import { createBinsModule } from '../../src/modules/bins/routes.js';

const ADMIN_EMAIL = 'admin@ward4.local';
const ADMIN_PASS = 'Admin@Ward4!2026';

interface TestEnv {
  baseUrl: string;
  close(): Promise<void>;
}

async function setupServer(): Promise<TestEnv> {
  const config = loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    BOOTSTRAP_ADMIN_EMAIL: ADMIN_EMAIL,
    BOOTSTRAP_ADMIN_PASSWORD: ADMIN_PASS,
  });
  const logger = createLogger({ level: 'silent' });
  const database = connectDatabase(':memory:');
  runMigrations(database.client);

  const authModule = createAuthModule({
    db: database.client,
    logger,
    sessionTtlHours: 24,
    bootstrapAdminEmail: ADMIN_EMAIL,
    bootstrapAdminPassword: ADMIN_PASS,
    disableRateLimit: true,
  });
  await authModule.authService.ensureBootstrapAdmin();

  const binsModule = createBinsModule({
    db: database.client,
    logger,
    authService: authModule.authService,
    authenticate: authModule.authenticate,
    authorize: authModule.authorize,
  });

  const app = createApp({
    config,
    database,
    logger,
    moduleRoutes: [...authModule.routes, binsModule],
  });

  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const address = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${address.port}/api/v1`,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      database.close();
    },
  };
}

async function login(baseUrl: string, email: string, password: string): Promise<string> {
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { data: { token: string } };
  return body.data.token;
}

describe('Module 2: IoT smart bins & telemetry', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) {
        await fn();
      }
    }
  });

  it('lists seeded bins publicly without exposing sensor keys, and enforces RBAC on mutations', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    const listRes = await fetch(`${env.baseUrl}/bins`);
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()) as {
      data: {
        bins: Array<Record<string, unknown>>;
        summary: { total: number; critical: number; openAlerts: number };
      };
    };
    assert.equal(listBody.data.bins.length, 6);
    assert.equal(listBody.data.summary.total, 6);
    assert.ok(listBody.data.summary.critical >= 1);
    assert.ok(listBody.data.summary.openAlerts >= 1);
    assert.equal('sensor_key_hash' in (listBody.data.bins[0] ?? {}), false);
    assert.equal('sensorKeyHash' in (listBody.data.bins[0] ?? {}), false);

    // Unauthenticated mutations fail with 401
    assert.equal(
      (
        await fetch(`${env.baseUrl}/bins`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ binCode: 'W4-BN-999', location: 'Test Spot', zone: 'Zone A' }),
        })
      ).status,
      401,
    );

    const adminToken = await login(env.baseUrl, ADMIN_EMAIL, ADMIN_PASS);
    const adminHeaders = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

    // Create worker and citizen accounts
    await fetch(`${env.baseUrl}/users`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        email: 'worker@ward4.local',
        password: 'Worker@2026!',
        fullName: 'Field Worker',
        role: 'worker',
      }),
    });
    const regCitizen = (await (
      await fetch(`${env.baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'citizen@ward4.local',
          password: 'Citizen@2026!',
          fullName: 'Test Citizen',
        }),
      })
    ).json()) as { data: { token: string } };

    const workerToken = await login(env.baseUrl, 'worker@ward4.local', 'Worker@2026!');
    const citizenToken = regCitizen.data.token;

    // Citizen cannot create bins or record telemetry
    assert.equal(
      (
        await fetch(`${env.baseUrl}/bins`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${citizenToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ binCode: 'W4-BN-777', location: 'Park', zone: 'Zone A' }),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${env.baseUrl}/bins/1/telemetry`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${citizenToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ fillPercent: 50, batteryPercent: 80 }),
        })
      ).status,
      403,
    );

    // Worker cannot create or delete bins
    assert.equal(
      (
        await fetch(`${env.baseUrl}/bins`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${workerToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ binCode: 'W4-BN-778', location: 'Park', zone: 'Zone A' }),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${env.baseUrl}/bins/1`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${workerToken}` },
        })
      ).status,
      403,
    );

    // Worker CAN mark a bin emptied
    const emptyRes = await fetch(`${env.baseUrl}/bins/1/empty`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${workerToken}` },
    });
    assert.equal(emptyRes.status, 200);
    const emptyBody = (await emptyRes.json()) as {
      data: { bin: { fillPercent: number; status: string; lastEmptiedAt: string } };
    };
    assert.equal(emptyBody.data.bin.fillPercent, 0);
    assert.equal(emptyBody.data.bin.status, 'Normal');
    assert.ok(emptyBody.data.bin.lastEmptiedAt);
  });

  it('ingests IoT telemetry via X-Sensor-Key, generates/deduplicates/resolves alerts, and rotates keys', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    const adminToken = await login(env.baseUrl, ADMIN_EMAIL, ADMIN_PASS);
    const adminHeaders = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

    // Register a new smart bin
    const createRes = await fetch(`${env.baseUrl}/bins`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        binCode: 'W4-BN-200',
        location: 'College Road Gate',
        zone: 'Zone A',
        stream: 'Recyclable',
        capacityLiters: 240,
      }),
    });
    assert.equal(createRes.status, 201);
    const createBody = (await createRes.json()) as {
      data: { bin: { id: number; binCode: string }; sensorKey: string };
    };
    const binId = createBody.data.bin.id;
    const oldKey = createBody.data.sensorKey;
    assert.ok(oldKey.startsWith('swb_'));

    // Duplicate bin code rejected (409)
    assert.equal(
      (
        await fetch(`${env.baseUrl}/bins`, {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({
            binCode: 'W4-BN-200',
            location: 'Dup',
            zone: 'Zone A',
          }),
        })
      ).status,
      409,
    );

    // Wrong sensor key rejected (403)
    assert.equal(
      (
        await fetch(`${env.baseUrl}/bins/${binId}/telemetry`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Sensor-Key': 'swb_invalid_key_123456' },
          body: JSON.stringify({ fillPercent: 90, batteryPercent: 18, temperatureC: 48 }),
        })
      ).status,
      403,
    );

    // Valid sensor reading triggers Critical + LOW_BATTERY + HIGH_TEMP alerts
    const t1 = await fetch(`${env.baseUrl}/bins/${binId}/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sensor-Key': oldKey },
      body: JSON.stringify({ fillPercent: 91, batteryPercent: 18, temperatureC: 47 }),
    });
    assert.equal(t1.status, 201);
    const t1Body = (await t1.json()) as {
      data: { bin: { status: string; alerts: Array<{ id: number; alertType: string; status: string }> } };
    };
    assert.equal(t1Body.data.bin.status, 'Critical');
    const types = new Set(t1Body.data.bin.alerts.map((a) => a.alertType));
    assert.ok(types.has('OVERFLOW_CRITICAL'));
    assert.ok(types.has('LOW_BATTERY'));
    assert.ok(types.has('HIGH_TEMP'));
    assert.equal(t1Body.data.bin.alerts.length, 3);

    // Repeated critical reading deduplicates alerts (still 3 open alerts)
    const t2 = await fetch(`${env.baseUrl}/bins/${binId}/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sensor-Key': oldKey },
      body: JSON.stringify({ fillPercent: 95, batteryPercent: 16, temperatureC: 48 }),
    });
    assert.equal(t2.status, 201);
    const t2Body = (await t2.json()) as {
      data: { bin: { telemetryHistory: unknown[]; alerts: Array<{ id: number; status: string }> } };
    };
    assert.equal(t2Body.data.bin.telemetryHistory.length, 2);
    assert.equal(t2Body.data.bin.alerts.filter((a) => a.status === 'open').length, 3);

    // Acknowledge an alert
    const firstAlertId = t2Body.data.bin.alerts[0]!.id;
    const ackRes = await fetch(`${env.baseUrl}/bins/alerts/${firstAlertId}/acknowledge`, {
      method: 'PATCH',
      headers: adminHeaders,
    });
    assert.equal(ackRes.status, 200);
    assert.equal(((await ackRes.json()) as { data: { alert: { status: string } } }).data.alert.status, 'acknowledged');

    // Marking emptied resolves overflow alert & resets fill to 0
    const emptiedRes = await fetch(`${env.baseUrl}/bins/${binId}/empty`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert.equal(emptiedRes.status, 200);
    const emptiedBody = (await emptiedRes.json()) as {
      data: { bin: { fillPercent: number; status: string; alerts: Array<{ alertType: string; status: string }> } };
    };
    assert.equal(emptiedBody.data.bin.fillPercent, 0);
    assert.equal(emptiedBody.data.bin.status, 'Normal');
    const overflowAlert = emptiedBody.data.bin.alerts.find((a) => a.alertType === 'OVERFLOW_CRITICAL');
    assert.equal(overflowAlert?.status, 'resolved');

    // Maintenance mode preserves status across telemetry readings
    await fetch(`${env.baseUrl}/bins/${binId}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ maintenanceMode: true }),
    });
    const tMaint = (await (
      await fetch(`${env.baseUrl}/bins/${binId}/telemetry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Sensor-Key': oldKey },
        body: JSON.stringify({ fillPercent: 90, batteryPercent: 80, temperatureC: 30 }),
      })
    ).json()) as { data: { bin: { status: string } } };
    assert.equal(tMaint.data.bin.status, 'Maintenance');

    // Rotate sensor key invalidates old key & accepts new key
    const rotRes = await fetch(`${env.baseUrl}/bins/${binId}/rotate-key`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert.equal(rotRes.status, 200);
    const newKey = ((await rotRes.json()) as { data: { sensorKey: string } }).data.sensorKey;
    assert.notEqual(newKey, oldKey);

    assert.equal(
      (
        await fetch(`${env.baseUrl}/bins/${binId}/telemetry`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Sensor-Key': oldKey },
          body: JSON.stringify({ fillPercent: 20, batteryPercent: 85 }),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${env.baseUrl}/bins/${binId}/telemetry`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Sensor-Key': newKey },
          body: JSON.stringify({ fillPercent: 20, batteryPercent: 85 }),
        })
      ).status,
      201,
    );

    // Delete bin succeeds for admin
    assert.equal(
      (await fetch(`${env.baseUrl}/bins/${binId}`, { method: 'DELETE', headers: adminHeaders }))
        .status,
      200,
    );
  });
});
