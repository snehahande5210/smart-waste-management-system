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
import { createOpsModule } from '../../src/modules/ops/routes.js';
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
      createOpsModule({
        db: database.client,
        logger,
        authenticate: authModule.authenticate,
        authorize: authModule.authorize,
      }).routes,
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

describe('Module 4: municipal ops report & notifications feed', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it('aggregates all module snapshots for admin/operator only and records module events', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    const adminToken = await login(env.baseUrl, ADMIN_EMAIL, ADMIN_PASS);
    const adminHeaders = {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    };

    // Generate cross-module events: complaint submitted + recycling pending batch notification.
    const submitted = await json<{ data: { complaint: { ticketNo: string } } }>(
      await fetch(`${env.baseUrl}/complaints`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'Illegal Dumping',
          location: 'Ops Report Corner',
          zone: 'Zone C',
          summary: 'Debris pile verified for ops aggregation test.',
        }),
      }),
    );
    assert.ok(submitted.data.complaint.ticketNo);

    const batchRes = await fetch(`${env.baseUrl}/recycling`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ material: 'Plastic', facility: 'Ops MRF Partner', weightKg: 33 }),
    });
    assert.equal(batchRes.status, 201);

    const reportRes = await fetch(`${env.baseUrl}/ops/report`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(reportRes.status, 200);
    const reportBody = await json<{
      data: {
        report: {
          generatedAt: string;
          bins: { total: number; openAlerts: number; avgFillPercent: number };
          complaints: { total: number; highSeverityOpen: number };
          collections: { households: number; activeWorkers: number };
          dispatch: { total: number; stopsCompleted: number };
          recycling: { totalBatches: number; totalWeightKg: number; pendingWeighIn: number };
          notificationsUnread: number;
          trends: {
            complaintsCreatedPerDay: Array<{ date: string; count: number }>;
            pickupsCompletedPerDay: Array<{ date: string; count: number }>;
          };
        };
      };
    }>(reportRes);

    const report = reportBody.data.report;
    assert.ok(report.bins.total >= 4);
    assert.ok(report.complaints.total >= 5);
    assert.ok(report.collections.households >= 1);
    assert.ok(report.dispatch.total >= 3);
    assert.ok(report.recycling.totalBatches >= 5);
    assert.ok(report.recycling.pendingWeighIn >= 1);
    assert.ok(report.notificationsUnread >= 2);
    assert.equal(report.trends.complaintsCreatedPerDay.length, 7);
    assert.equal(report.trends.pickupsCompletedPerDay.length, 7);
    assert.ok(
      report.trends.complaintsCreatedPerDay.some(
        (point) => point.count > 0,
      ),
    );

    const workerUser = await json<{ data: { user: { id: number } } }>(
      await fetch(`${env.baseUrl}/users`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          email: 'opsworker@ward4.local',
          password: 'Worker@2026!',
          fullName: 'Ops Worker',
          role: 'worker',
          zone: 'Zone A',
        }),
      }),
    );
    assert.ok(workerUser.data.user.id > 0);
    const workerToken = await login(env.baseUrl, 'opsworker@ward4.local', 'Worker@2026!');

    const workerForbidden = await fetch(`${env.baseUrl}/ops/report`, {
      headers: { Authorization: `Bearer ${workerToken}` },
    });
    assert.equal(workerForbidden.status, 403);

    const anonymousForbidden = await fetch(`${env.baseUrl}/ops/report`);
    assert.equal(anonymousForbidden.status, 401);

    const notificationsRes = await fetch(`${env.baseUrl}/notifications`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(notificationsRes.status, 200);
    const notificationsBody = await json<{
      data: {
        notifications: Array<{ id: number; type: string; module: string }>;
        unreadCount: number;
      };
    }>(notificationsRes);
    assert.ok(notificationsBody.data.notifications.some((n) => n.type === 'COMPLAINT_SUBMITTED'));
    assert.ok(
      notificationsBody.data.notifications.some((n) => n.type === 'BATCH_PENDING_WEIGH_IN'),
    );
    const firstUnread = notificationsBody.data.notifications[0];
    assert.ok(firstUnread);

    const markReadRes = await fetch(`${env.baseUrl}/notifications/${firstUnread.id}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(markReadRes.status, 200);

    const readAllRes = await fetch(`${env.baseUrl}/notifications/read-all`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(readAllRes.status, 200);
    const readAllBody = await json<{ data: { updated: number } }>(readAllRes);
    assert.ok(readAllBody.data.updated >= 1);

    const afterRead = await fetch(`${env.baseUrl}/notifications/unread-count`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(
      (await json<{ data: { unreadCount: number } }>(afterRead)).data.unreadCount,
      0,
    );
  });

  it('scopes notifications by audience and notifies the owning citizen on resolution', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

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
          email: 'opscit@ward4.local',
          password: 'Citizen@2026!',
          fullName: 'Ops Citizen',
        }),
      }),
    );

    const citizenList = await fetch(`${env.baseUrl}/notifications`, {
      headers: { Authorization: `Bearer ${cit.data.token}` },
    });
    assert.equal(citizenList.status, 200);
    const citizenBody = await json<{
      data: { notifications: Array<{ audience: string }>; unreadCount: number };
    }>(citizenList);
    assert.equal(citizenBody.data.notifications.length, 0);
    assert.equal(citizenBody.data.unreadCount, 0);

    const created = await json<{ data: { complaint: { id: number; ticketNo: string } } }>(
      await fetch(`${env.baseUrl}/complaints`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cit.data.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          category: 'Missed Pickup',
          location: 'Citizen Notification Lane',
          zone: 'Zone B',
          summary: 'Pickup missed on this street for notification test.',
          reporterContact: 'opscit@ward4.local',
        }),
      }),
    );

    const resolveRes = await fetch(`${env.baseUrl}/complaints/${created.data.complaint.id}/triage`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ status: 'Resolved', resolutionNote: 'Cleared and verified.' }),
    });
    assert.equal(resolveRes.status, 200);

    const citizenAfter = await fetch(`${env.baseUrl}/notifications?unread=true`, {
      headers: { Authorization: `Bearer ${cit.data.token}` },
    });
    const citizenAfterBody = await json<{
      data: { notifications: Array<{ type: string }>; unreadCount: number };
    }>(citizenAfter);
    assert.equal(citizenAfterBody.data.unreadCount, 1);
    assert.ok(
      citizenAfterBody.data.notifications.some((n) => n.type === 'COMPLAINT_RESOLVED'),
    );

    const staffList = await fetch(`${env.baseUrl}/notifications`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const staffBody = await json<{
      data: { notifications: Array<{ audience: string }> };
    }>(staffList);
    assert.ok(
      staffBody.data.notifications.every(
        (n) => n.audience === 'staff' || n.audience === 'all',
      ),
    );
  });
});
