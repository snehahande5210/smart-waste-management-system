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
import { createCollectionsModule } from '../../src/modules/collections/routes.js';
import { createComplaintsModule } from '../../src/modules/complaints/routes.js';
import { createDispatchModule } from '../../src/modules/dispatch/routes.js';
import { createNotificationsModule } from '../../src/modules/notifications/routes.js';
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

  const notificationsModule = createNotificationsModule({
    db: database.client,
    logger,
    authenticate: authModule.authenticate,
  });
  const notify = notificationsModule.service.record.bind(notificationsModule.service);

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
        notify,
      }),
      createComplaintsModule({
        db: database.client,
        logger,
        authService: authModule.authService,
        authenticate: authModule.authenticate,
        authorize: authModule.authorize,
        disableRateLimit: true,
        notify,
      }),
      createDispatchModule({
        db: database.client,
        logger,
        authenticate: authModule.authenticate,
        authorize: authModule.authorize,
      }),
      createRecyclingModule({
        db: database.client,
        logger,
        authenticate: authModule.authenticate,
        authorize: authModule.authorize,
      }),
      createCollectionsModule({
        db: database.client,
        adminAccessKey: config.adminAccessKey,
        authService: authModule.authService,
      }),
      notificationsModule.routes,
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

describe('Module 4: collection dispatch routes', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it('exposes seeded routes publicly and enforces RBAC on dispatch mutations', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    const listRes = await fetch(`${env.baseUrl}/dispatch`);
    assert.equal(listRes.status, 200);
    const listBody = await json<{
      data: { routes: Array<{ routeCode: string; status: string }>; summary: { total: number } };
    }>(listRes);
    assert.ok(listBody.data.summary.total >= 3);
    assert.ok(
      listBody.data.routes.some((r) => r.routeCode === 'RT-W4-MORNING-A' && r.status === 'En Route'),
    );

    const summaryRes = await fetch(`${env.baseUrl}/dispatch/summary`);
    assert.equal(summaryRes.status, 200);
    assert.ok((await json<{ data: { summary: { stopsTotal: number } } }>(summaryRes)).data.summary.stopsTotal >= 5);

    const adminToken = await login(env.baseUrl, ADMIN_EMAIL, ADMIN_PASS);

    const unauthorized = await fetch(`${env.baseUrl}/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ zone: 'Zone A', vehicleCode: 'MH-17-CV-9001', driverName: 'Test Driver' }),
    });
    assert.equal(unauthorized.status, 401);

    const cit = await json<{ data: { token: string } }>(
      await fetch(`${env.baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'dispatchcit@ward4.local',
          password: 'Citizen@2026!',
          fullName: 'Dispatch Citizen',
        }),
      }),
    );
    const citizenForbidden = await fetch(`${env.baseUrl}/dispatch`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cit.data.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ zone: 'Zone A', vehicleCode: 'MH-17-CV-9001', driverName: 'Test Driver' }),
    });
    assert.equal(citizenForbidden.status, 403);
  });

  it('runs create route -> add stop -> start -> stop completion -> auto-complete lifecycle', async () => {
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
          email: 'dispatchworker@ward4.local',
          password: 'Worker@2026!',
          fullName: 'Dispatch Worker',
          role: 'worker',
          zone: 'Zone A',
        }),
      }),
    );
    assert.ok(workerRes.data.user.id > 0);
    const workerToken = await login(env.baseUrl, 'dispatchworker@ward4.local', 'Worker@2026!');

    const binsBody = await json<{ data: { bins: Array<{ id: number; binCode: string }> } }>(
      await fetch(`${env.baseUrl}/bins`),
    );
    const firstBin = binsBody.data.bins[0];
    assert.ok(firstBin);
    const binId = firstBin.id;

    const adminSession = await json<{ data: { token: string } }>(
      await fetch(`${env.baseUrl}/collections/admin/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessKey: 'ward4-admin' }),
      }),
    );
    const householdsBody = await json<{ data: { households: Array<{ id: number }> } }>(
      await fetch(`${env.baseUrl}/collections/households`, {
        headers: { Authorization: `Bearer ${adminSession.data.token}` },
      }),
    );

    const createdRes = await fetch(`${env.baseUrl}/dispatch`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        routeCode: 'RT-W4-TEST-01',
        zone: 'Zone B',
        vehicleCode: 'MH-17-CV-9002',
        driverName: 'E2E Driver',
        scheduledDate: new Date().toISOString().slice(0, 10),
        binIds: [binId],
      }),
    });
    assert.equal(createdRes.status, 201);
    const created = await json<{
      data: { route: { id: number; routeCode: string; status: string; stopsCount: number; stops: unknown[] } };
    }>(createdRes);
    const routeId = created.data.route.id;
    assert.equal(created.data.route.status, 'Scheduled');
    assert.equal(created.data.route.stopsCount, 1);

    const firstHousehold = householdsBody.data.households[0];
    assert.ok(firstHousehold);
    const addStopRes = await fetch(`${env.baseUrl}/dispatch/${routeId}/stops`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ householdId: firstHousehold.id }),
    });
    assert.equal(addStopRes.status, 201);
    const withStop = await json<{
      data: { route: { stopsCount: number; stops: Array<{ id: number; status: string; stopType: string }> } };
    }>(addStopRes);
    assert.equal(withStop.data.route.stopsCount, 2);
    const pendingStops = withStop.data.route.stops.filter((s) => s.status === 'Pending');
    assert.equal(pendingStops.length, 2);

    const badStopRes = await fetch(`${env.baseUrl}/dispatch/${routeId}/stops`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({}),
    });
    assert.equal(badStopRes.status, 400);

    const startRes = await fetch(`${env.baseUrl}/dispatch/${routeId}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${workerToken}` },
    });
    assert.equal(startRes.status, 200);
    assert.equal(
      (await json<{ data: { route: { status: string } } }>(startRes)).data.route.status,
      'En Route',
    );

    const restartRes = await fetch(`${env.baseUrl}/dispatch/${routeId}/start`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert.equal(restartRes.status, 409);

    const firstPendingStop = pendingStops[0];
    const secondPendingStop = pendingStops[1];
    assert.ok(firstPendingStop);
    assert.ok(secondPendingStop);

    const completeBinStopRes = await fetch(
      `${env.baseUrl}/dispatch/${routeId}/stops/${firstPendingStop.id}/complete`,
      { method: 'POST', headers: { Authorization: `Bearer ${workerToken}` } },
    );
    assert.equal(completeBinStopRes.status, 200);
    const afterFirst = await json<{
      data: { route: { completedStops: number; status: string } };
    }>(completeBinStopRes);
    assert.equal(afterFirst.data.route.completedStops, 1);
    assert.equal(afterFirst.data.route.status, 'En Route');

    const skipHouseholdStopRes = await fetch(
      `${env.baseUrl}/dispatch/${routeId}/stops/${secondPendingStop.id}/skip`,
      { method: 'POST', headers: adminHeaders },
    );
    assert.equal(skipHouseholdStopRes.status, 200);
    const afterSkip = await json<{ data: { route: { status: string; completedAt: string | null } } }>(
      skipHouseholdStopRes,
    );
    assert.equal(afterSkip.data.route.status, 'Completed');
    assert.ok(afterSkip.data.route.completedAt);

    const completeAgainRes = await fetch(`${env.baseUrl}/dispatch/${routeId}/complete`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert.equal(completeAgainRes.status, 409);

    const notificationsRes = await fetch(`${env.baseUrl}/notifications`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const notificationsBody = await json<{
      data: { notifications: Array<{ type: string }>; unreadCount: number };
    }>(notificationsRes);
    assert.ok(notificationsBody.data.notifications.some((n) => n.type === 'ROUTE_COMPLETED'));
    assert.ok(notificationsBody.data.unreadCount >= 1);

    const deleteRes = await fetch(`${env.baseUrl}/dispatch/${routeId}`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    assert.equal(deleteRes.status, 200);

    const detailAfterDelete = await fetch(`${env.baseUrl}/dispatch/${routeId}`);
    assert.equal(detailAfterDelete.status, 404);
  });
});
