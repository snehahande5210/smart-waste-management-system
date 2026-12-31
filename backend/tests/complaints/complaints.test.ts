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
import { createComplaintsModule } from '../../src/modules/complaints/routes.js';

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

  const app = createApp({
    config,
    database,
    logger,
    moduleRoutes: [...authModule.routes, binsModule, complaintsModule],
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

describe('Module 3: complaints triage & citizen reporting portal', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) {
        await fn();
      }
    }
  });

  it('links seeded and submitted complaints to smart bins and enforces privacy on public tracking', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    // Summary exposes non-PII counts and recent tickets linked to Module 2 smart bins
    const sumRes = await fetch(`${env.baseUrl}/complaints/summary`);
    assert.equal(sumRes.status, 200);
    const sumBody = (await sumRes.json()) as {
      data: {
        summary: { total: number; open: number };
        recent: Array<{ ticketNo: string; binCode: string | null }>;
      };
    };
    assert.equal(sumBody.data.summary.total, 4);
    assert.equal(sumBody.data.summary.open, 1);
    const cmp4091 = sumBody.data.recent.find((r) => r.ticketNo === 'CMP-4091');
    assert.equal(cmp4091?.binCode, 'W4-BN-001');

    // Invalid smart bin code rejected
    const badBinRes = await fetch(`${env.baseUrl}/complaints`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'Overflowing Bin',
        location: 'Market',
        summary: 'Overflowing waste bags.',
        binCode: 'W4-DOES-NOT-EXIST',
      }),
    });
    assert.equal(badBinRes.status, 400);

    // Anonymous citizen submission succeeds and hides contact in public tracker
    const submitRes = await fetch(`${env.baseUrl}/complaints`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'Overflowing Bin',
        location: 'Main Market Gate',
        zone: 'Zone A',
        summary: 'Bags piled beside the bin after morning rush.',
        binCode: 'W4-BN-001',
        reportedVia: 'QR Scan',
        reporterContact: '+91 98220 99999',
      }),
    });
    assert.equal(submitRes.status, 201);
    const submitBody = (await submitRes.json()) as {
      data: { complaint: { id: number; ticketNo: string; binCode: string; status: string } };
    };
    assert.equal(submitBody.data.complaint.binCode, 'W4-BN-001');
    assert.equal(submitBody.data.complaint.status, 'Open');

    const trackRes = await fetch(`${env.baseUrl}/complaints/track/${submitBody.data.complaint.ticketNo}`);
    assert.equal(trackRes.status, 200);
    const trackBody = (await trackRes.json()) as {
      data: { ticket: Record<string, unknown> & { events: unknown[] } };
    };
    assert.equal('reporterContact' in trackBody.data.ticket, false);
    assert.equal(trackBody.data.ticket.events.length, 1);
  });

  it('enforces RBAC across triage, staff assignment, privacy of contact info, and terminal status rules', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    const adminToken = await login(env.baseUrl, ADMIN_EMAIL, ADMIN_PASS);
    const adminHeaders = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

    // Create worker + two citizens
    const wrkUser = ((
      await (
        await fetch(`${env.baseUrl}/users`, {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({
            email: 'worker@ward4.local',
            password: 'Worker@2026!',
            fullName: 'Field Worker',
            role: 'worker',
            zone: 'Zone A',
          }),
        })
      ).json()
    ) as { data: { user: { id: number } } }).data.user;
    const workerToken = await login(env.baseUrl, 'worker@ward4.local', 'Worker@2026!');

    const cit1 = (await (
      await fetch(`${env.baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'cit1@ward4.local',
          password: 'Citizen@2026!',
          fullName: 'Citizen One',
        }),
      })
    ).json()) as { data: { token: string } };
    const cit2 = (await (
      await fetch(`${env.baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'cit2@ward4.local',
          password: 'Citizen@2026!',
          fullName: 'Citizen Two',
        }),
      })
    ).json()) as { data: { token: string } };

    // Citizen 1 submits a ticket
    const created = (await (
      await fetch(`${env.baseUrl}/complaints`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cit1.data.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'Illegal Dumping',
          location: 'School Corner',
          zone: 'Zone B',
          summary: 'Mixed debris left near wall.',
          reporterContact: 'cit1@ward4.local',
        }),
      })
    ).json()) as { data: { complaint: { id: number; ticketNo: string } } };
    const complaintId = created.data.complaint.id;

    // Citizen 1 sees it in /my; Citizen 2 gets 403 on detail & staff list
    const myRes = await fetch(`${env.baseUrl}/complaints/my`, {
      headers: { Authorization: `Bearer ${cit1.data.token}` },
    });
    assert.equal(myRes.status, 200);
    assert.equal(((await myRes.json()) as { data: { complaints: unknown[] } }).data.complaints.length, 1);

    assert.equal(
      (await fetch(`${env.baseUrl}/complaints`, { headers: { Authorization: `Bearer ${cit1.data.token}` } }))
        .status,
      403,
    );
    assert.equal(
      (
        await fetch(`${env.baseUrl}/complaints/${complaintId}`, {
          headers: { Authorization: `Bearer ${cit2.data.token}` },
        })
      ).status,
      403,
    );

    // Worker sees queue WITHOUT reporterContact, and cannot assign/delete
    const wrkList = (await (
      await fetch(`${env.baseUrl}/complaints`, {
        headers: { Authorization: `Bearer ${workerToken}` },
      })
    ).json()) as { data: { complaints: Array<{ id: number; reporterContact: string | null }> } };
    const wrkItem = wrkList.data.complaints.find((c) => c.id === complaintId);
    assert.equal(wrkItem?.reporterContact, null);

    assert.equal(
      (
        await fetch(`${env.baseUrl}/complaints/${complaintId}/assign`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${workerToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: wrkUser.id }),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${env.baseUrl}/complaints/${complaintId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${workerToken}` },
        })
      ).status,
      403,
    );

    // Admin sees reporterContact and assigns worker (auto-moves Open -> Triaged)
    const adminList = (await (
      await fetch(`${env.baseUrl}/complaints`, { headers: adminHeaders })
    ).json()) as { data: { complaints: Array<{ id: number; reporterContact: string | null }> } };
    assert.equal(
      adminList.data.complaints.find((c) => c.id === complaintId)?.reporterContact,
      'cit1@ward4.local',
    );

    const assignRes = await fetch(`${env.baseUrl}/complaints/${complaintId}/assign`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ userId: wrkUser.id }),
    });
    assert.equal(assignRes.status, 200);
    const assigned = (await assignRes.json()) as {
      data: { complaint: { status: string; assignedToName: string } };
    };
    assert.equal(assigned.data.complaint.status, 'Triaged');
    assert.equal(assigned.data.complaint.assignedToName, 'Field Worker');

    // Worker adds note and resolves ticket
    const noteRes = await fetch(`${env.baseUrl}/complaints/${complaintId}/notes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${workerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Cleared debris with Ward 4 tipper.' }),
    });
    assert.equal(noteRes.status, 201);

    const resolveRes = await fetch(`${env.baseUrl}/complaints/${complaintId}/triage`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${workerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Resolved', resolutionNote: 'Area cleaned and verified.' }),
    });
    assert.equal(resolveRes.status, 200);

    // Cannot reopen a resolved complaint (409)
    const reopenRes = await fetch(`${env.baseUrl}/complaints/${complaintId}/triage`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ status: 'Open' }),
    });
    assert.equal(reopenRes.status, 409);

    // Admin can delete
    assert.equal(
      (await fetch(`${env.baseUrl}/complaints/${complaintId}`, { method: 'DELETE', headers: adminHeaders }))
        .status,
      200,
    );
  });
});
