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
import { createCorporationModule } from '../../src/modules/corporation/routes.js';
import { createRecyclingModule } from '../../src/modules/recycling/routes.js';
import { createStaffModule } from '../../src/modules/staff/routes.js';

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
  const complaintsModule = createComplaintsModule({
    db: database.client,
    logger,
    authService: authModule.authService,
    authenticate: authModule.authenticate,
    authorize: authModule.authorize,
    disableRateLimit: true,
  });
  const recyclingModule = createRecyclingModule({
    db: database.client,
    logger,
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
  const corpModule = createCorporationModule({
    db: database.client,
    logger,
    authenticate: authModule.authenticate,
    authorize: authModule.authorize,
  });
  await corpModule.seedInitialHierarchyAccounts();

  const app = createApp({
    config,
    database,
    logger,
    moduleRoutes: [
      ...authModule.routes,
      binsModule,
      complaintsModule,
      recyclingModule,
      collectionsModule,
      staffModule,
      corpModule.routes,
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
  return ((await res.json()) as { data: { token: string } }).data.token;
}

describe('Municipal Corporation Management Module (5-tier hierarchy)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) {
        await fn();
      }
    }
  });

  it('exposes public 5-tier authority summary and enforces role isolation across all dashboards', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    // Public non-PII authority summary
    const authRes = await fetch(`${env.baseUrl}/corporation/authority`);
    assert.equal(authRes.status, 200);
    const authBody = (await authRes.json()) as {
      data: {
        corporation: { corporationName: string; authorityHeadTitle: string };
        hierarchy: Array<{ level: number; label: string }>;
      };
    };
    assert.equal(authBody.data.corporation.corporationName, 'Sangamner Municipal Corporation');
    assert.equal(authBody.data.hierarchy.length, 5);
    assert.deepEqual(
      authBody.data.hierarchy.map((h) => h.label),
      ['Municipal Corporation', 'Municipal Admin', 'Ward Officer', 'Collection Staff', 'Citizen'],
    );

    // Unauthenticated rejected
    assert.equal((await fetch(`${env.baseUrl}/corporation/dashboard`)).status, 401);
    assert.equal((await fetch(`${env.baseUrl}/corporation/assignments`)).status, 401);

    const adminToken = await login(env.baseUrl, ADMIN_EMAIL, ADMIN_PASS);
    const officerToken = await login(env.baseUrl, 'officer.zonea@ward4.local', 'Officer@Ward4!2026');
    const workerToken = await login(env.baseUrl, 'staff.rdeshmukh@ward4.local', 'Staff@Ward4!2026');
    const citizenReg = (await (
      await fetch(`${env.baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'resident@ward4.local',
          password: 'Resident@2026!',
          fullName: 'Ward Resident',
        }),
      })
    ).json()) as { data: { token: string } };
    const citizenToken = citizenReg.data.token;

    // Admin sees all 3 wards in dashboard
    const adminDash = (await (
      await fetch(`${env.baseUrl}/corporation/dashboard`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json()) as { data: { dashboard: { displayRole: string; wardSnapshots: unknown[] } } };
    assert.equal(adminDash.data.dashboard.displayRole, 'Municipal Admin');
    assert.equal(adminDash.data.dashboard.wardSnapshots.length, 3);

    // Ward Officer sees ONLY their assigned ward (Zone A)
    const officerDash = (await (
      await fetch(`${env.baseUrl}/corporation/dashboard`, {
        headers: { Authorization: `Bearer ${officerToken}` },
      })
    ).json()) as {
      data: {
        dashboard: {
          displayRole: string;
          assignedWard: { wardId: number; zoneLabel: string };
          wardSnapshots: Array<{ zoneLabel: string }>;
        };
      };
    };
    assert.equal(officerDash.data.dashboard.displayRole, 'Ward Officer');
    assert.equal(officerDash.data.dashboard.assignedWard.zoneLabel, 'Zone A');
    assert.equal(officerDash.data.dashboard.wardSnapshots.length, 1);

    // Assignable staff lookup is available to admins and scoped to the officer's ward.
    const officerWorkers = (await (
      await fetch(`${env.baseUrl}/corporation/assignable-workers`, {
        headers: { Authorization: `Bearer ${officerToken}` },
      })
    ).json()) as { data: { workers: Array<{ zone: string }> } };
    assert.ok(officerWorkers.data.workers.length > 0);
    assert.ok(officerWorkers.data.workers.every((worker) => worker.zone === 'Zone A'));
    const adminWorkers = (await (
      await fetch(`${env.baseUrl}/corporation/assignable-workers`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json()) as { data: { workers: Array<{ zone: string }> } };
    assert.ok(adminWorkers.data.workers.some((worker) => worker.zone !== 'Zone A'));

    // Ward Officer CANNOT access Zone B (wardId != assigned)
    const assignDir = (await (
      await fetch(`${env.baseUrl}/corporation/assignments`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json()) as { data: { wards: Array<{ id: number; zoneLabel: string }>; workers: Array<{ id: number; workerCode: string }> } };
    const wardB = assignDir.data.wards.find((w) => w.zoneLabel === 'Zone B')!;
    assert.equal(
      (
        await fetch(`${env.baseUrl}/corporation/ward-operations?wardId=${wardB.id}`, {
          headers: { Authorization: `Bearer ${officerToken}` },
        })
      ).status,
      403,
    );

    // Collection Staff cannot view ward operations or assignments
    assert.equal(
      (await fetch(`${env.baseUrl}/corporation/ward-operations`, {
        headers: { Authorization: `Bearer ${workerToken}` },
      })).status,
      403,
    );
    assert.equal(
      (await fetch(`${env.baseUrl}/corporation/assignments`, {
        headers: { Authorization: `Bearer ${workerToken}` },
      })).status,
      403,
    );
    assert.equal(
      (await fetch(`${env.baseUrl}/corporation/assignable-workers`, {
        headers: { Authorization: `Bearer ${workerToken}` },
      })).status,
      403,
    );

    // Citizen cannot view my-tasks or assign tasks
    assert.equal(
      (await fetch(`${env.baseUrl}/corporation/my-tasks`, {
        headers: { Authorization: `Bearer ${citizenToken}` },
      })).status,
      403,
    );
    assert.equal(
      (await fetch(`${env.baseUrl}/corporation/authority`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${citizenToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          corporationName: 'Fake',
          authorityHeadName: 'Fake',
          authorityHeadTitle: 'Fake',
          contactPhone: '+91 90000 00000',
          contactEmail: 'fake@example.com',
          headquartersAddress: 'Fake',
        }),
      })).status,
      403,
    );
  });

  it('enforces full pickup assignment and collection completion workflow with live GPS auto-stop', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    const adminToken = await login(env.baseUrl, ADMIN_EMAIL, ADMIN_PASS);
    const officerToken = await login(env.baseUrl, 'officer.zonea@ward4.local', 'Officer@Ward4!2026');
    const workerToken = await login(env.baseUrl, 'staff.rdeshmukh@ward4.local', 'Staff@Ward4!2026');
    const adminHeaders = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

    // Get a Zone A and Zone C household QR token
    const householdsBody = (await (
      await fetch(`${env.baseUrl}/collections/households`, { headers: adminHeaders })
    ).json()) as { data: { households: Array<{ zone: string; qrToken: string }> } };
    const hhA = householdsBody.data.households.find((h) => h.zone === 'Zone A')!;
    const hhC = householdsBody.data.households.find((h) => h.zone === 'Zone C')!;

    // Citizen submits pickup request in Zone A + shares live GPS
    const pARes = (await (
      await fetch(`${env.baseUrl}/collections/qr/${hhA.qrToken}/pickup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wasteType: 'Wet & Dry' }),
      })
    ).json()) as { data: { pickup: { id: number }; trackingToken: string } };
    await fetch(`${env.baseUrl}/collections/pickups/${pARes.data.pickup.id}/location`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tracking-Token': pARes.data.trackingToken,
      },
      body: JSON.stringify({ consentGranted: true, latitude: 19.5775, longitude: 74.2081 }),
    });

    // Citizen submits pickup request in Zone C
    const pCRes = (await (
      await fetch(`${env.baseUrl}/collections/qr/${hhC.qrToken}/pickup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wasteType: 'Dry' }),
      })
    ).json()) as { data: { pickup: { id: number } } };

    // Get WRK-W4-01 (linked to staff.rdeshmukh@ward4.local)
    const dirBody = (await (
      await fetch(`${env.baseUrl}/corporation/assignments`, { headers: adminHeaders })
    ).json()) as { data: { workers: Array<{ id: number; workerCode: string }> } };
    const wrk1 = dirBody.data.workers.find((w) => w.workerCode === 'WRK-W4-01')!;

    // Ward Officer (Zone A) CANNOT assign Zone C pickup (403)
    assert.equal(
      (
        await fetch(`${env.baseUrl}/corporation/assign-task`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${officerToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ pickupId: pCRes.data.pickup.id, workerId: wrk1.id }),
        })
      ).status,
      403,
    );

    // Municipal Admin assigns Zone A pickup to WRK-W4-01
    const assignRes = await fetch(`${env.baseUrl}/corporation/assign-task`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ pickupId: pARes.data.pickup.id, workerId: wrk1.id }),
    });
    assert.equal(assignRes.status, 200);

    // Worker sees ONLY Zone A assigned task
    const myTasks = (await (
      await fetch(`${env.baseUrl}/corporation/my-tasks`, {
        headers: { Authorization: `Bearer ${workerToken}` },
      })
    ).json()) as { data: { tasks: Array<{ id: number; status: string }> } };
    assert.equal(myTasks.data.tasks.length, 1);
    assert.equal(myTasks.data.tasks[0]?.id, pARes.data.pickup.id);

    // Worker CANNOT update unassigned Zone C task (403)
    assert.equal(
      (
        await fetch(`${env.baseUrl}/corporation/my-tasks/${pCRes.data.pickup.id}/status`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${workerToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'completed' }),
        })
      ).status,
      403,
    );

    // Worker marks their assigned Zone A task completed -> GPS auto-stops
    const completeRes = await fetch(
      `${env.baseUrl}/corporation/my-tasks/${pARes.data.pickup.id}/status`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${workerToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' }),
      },
    );
    assert.equal(completeRes.status, 200);
    const completeBody = (await completeRes.json()) as {
      data: { task: { status: string; locationSharingActive: boolean } };
    };
    assert.equal(completeBody.data.task.status, 'completed');
    assert.equal(completeBody.data.task.locationSharingActive, false);
  });
});
