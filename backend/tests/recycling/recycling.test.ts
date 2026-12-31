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
import { createRecyclingModule } from '../../src/modules/recycling/routes.js';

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

  const app = createApp({
    config,
    database,
    logger,
    moduleRoutes: [
      ...authModule.routes,
      createBinsModule({
        db: database.client,
        logger,
        authService: authModule.authService,
        authenticate: authModule.authenticate,
        authorize: authModule.authorize,
      }),
      createRecyclingModule({
        db: database.client,
        logger,
        authenticate: authModule.authenticate,
        authorize: authModule.authorize,
      }),
    ],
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

async function json<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

describe('Module 4: recycling handoff batches', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it('exposes seeded diversion data publicly and enforces lifecycle RBAC', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    const listRes = await fetch(`${env.baseUrl}/recycling`);
    assert.equal(listRes.status, 200);
    const listBody = await json<{
      data: {
        batches: Array<{ batchCode: string; status: string; material: string; weightKg: number }>;
        summary: { totalBatches: number; totalWeightKg: number; pendingWeighIn: number };
      };
    }>(listRes);
    assert.ok(listBody.data.summary.totalBatches >= 4);
    assert.ok(listBody.data.summary.totalWeightKg > 0);
    assert.ok(listBody.data.batches.some((b) => b.batchCode === 'MRF-2026-116' && b.status === 'Pending Weigh-in'));

    const summaryRes = await fetch(`${env.baseUrl}/recycling/summary`);
    assert.equal(summaryRes.status, 200);
    const summaryBody = await json<{
      data: { summary: { byMaterialKg: Record<string, number>; verifiedWeightKg: number } };
    }>(summaryRes);
    assert.ok((summaryBody.data.summary.byMaterialKg.Plastic ?? 0) > 0);
    assert.ok(summaryBody.data.summary.verifiedWeightKg > 0);

    const adminToken = await login(env.baseUrl, ADMIN_EMAIL, ADMIN_PASS);
    const adminHeaders = {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    };

    const cit = await json<{ data: { token: string } }>(
      await fetch(`${env.baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'reccit@ward4.local',
          password: 'Citizen@2026!',
          fullName: 'Recycling Citizen',
        }),
      }),
    );

    const citizenForbidden = await fetch(`${env.baseUrl}/recycling`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cit.data.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ material: 'Plastic', facility: 'Sangamner MRF Unit 2', weightKg: 10 }),
    });
    assert.equal(citizenForbidden.status, 403);

    const badMaterialRes = await fetch(`${env.baseUrl}/recycling`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ material: 'Radioactive', facility: 'Facility', weightKg: 10 }),
    });
    assert.equal(badMaterialRes.status, 400);

    const badWeightRes = await fetch(`${env.baseUrl}/recycling`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ material: 'Metal', facility: 'Facility', weightKg: -5 }),
    });
    assert.equal(badWeightRes.status, 400);
  });

  it('runs handoff -> verify weigh-in -> process lifecycle with terminal status protection', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    const adminToken = await login(env.baseUrl, ADMIN_EMAIL, ADMIN_PASS);
    const adminHeaders = {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    };

    const workerRes = await json<{ data: { user: { id: number } } }>(
      await fetch(`${env.baseUrl}/users`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          email: 'recworker@ward4.local',
          password: 'Worker@2026!',
          fullName: 'Recycling Worker',
          role: 'worker',
          zone: 'Zone C',
        }),
      }),
    );
    assert.ok(workerRes.data.user.id > 0);
    const workerToken = await login(env.baseUrl, 'recworker@ward4.local', 'Worker@2026!');

    const createdRes = await fetch(`${env.baseUrl}/recycling`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        material: 'E-Waste',
        facility: 'Authorized E-Waste Partner',
        weightKg: 75.5,
        notes: 'Mixed bulbs and small appliances.',
      }),
    });
    assert.equal(createdRes.status, 201);
    const created = await json<{
      data: { batch: { id: number; batchCode: string; status: string; weightKg: number; notes: string | null } };
    }>(createdRes);
    const batchId = created.data.batch.id;
    assert.equal(created.data.batch.status, 'Pending Weigh-in');
    assert.ok(created.data.batch.batchCode.startsWith('MRF-'));
    assert.equal(created.data.batch.notes, 'Mixed bulbs and small appliances.');

    const updatedRes = await fetch(`${env.baseUrl}/recycling/${batchId}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ facility: 'Updated E-Waste Partner', weightKg: 80 }),
    });
    assert.equal(updatedRes.status, 200);
    const updated = await json<{
      data: { batch: { facility: string; weightKg: number; status: string } };
    }>(updatedRes);
    assert.equal(updated.data.batch.facility, 'Updated E-Waste Partner');
    assert.equal(updated.data.batch.weightKg, 80);

    const workerVerifyRes = await fetch(`${env.baseUrl}/recycling/${batchId}/verify`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${workerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(workerVerifyRes.status, 403);

    const verifyRes = await fetch(`${env.baseUrl}/recycling/${batchId}/verify`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ weightKg: 78.25 }),
    });
    assert.equal(verifyRes.status, 200);
    const verified = await json<{
      data: { batch: { status: string; weightKg: number; verifiedByName: string | null; verifiedAt: string | null } };
    }>(verifyRes);
    assert.equal(verified.data.batch.status, 'Verified');
    assert.equal(verified.data.batch.weightKg, 78.25);
    assert.equal(verified.data.batch.verifiedByName, 'Ward 4 Administrator');
    assert.ok(verified.data.batch.verifiedAt);

    const verifyAgainRes = await fetch(`${env.baseUrl}/recycling/${batchId}/verify`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ weightKg: 60 }),
    });
    assert.equal(verifyAgainRes.status, 409);

    const editVerifiedRes = await fetch(`${env.baseUrl}/recycling/${batchId}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ facility: 'Late Edit Facility' }),
    });
    assert.equal(editVerifiedRes.status, 409);

    const processRes = await fetch(`${env.baseUrl}/recycling/${batchId}/process`, {
      method: 'PATCH',
      headers: adminHeaders,
    });
    assert.equal(processRes.status, 200);
    const processed = await json<{
      data: { batch: { status: string; processedAt: string | null } };
    }>(processRes);
    assert.equal(processed.data.batch.status, 'Processed');
    assert.ok(processed.data.batch.processedAt);

    const processAgainRes = await fetch(`${env.baseUrl}/recycling/${batchId}/process`, {
      method: 'PATCH',
      headers: adminHeaders,
    });
    assert.equal(processAgainRes.status, 409);

    const deleteRes = await fetch(`${env.baseUrl}/recycling/${batchId}`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    assert.equal(deleteRes.status, 200);

    const detailRes = await fetch(`${env.baseUrl}/recycling/${batchId}`);
    assert.equal(detailRes.status, 404);
  });
});
