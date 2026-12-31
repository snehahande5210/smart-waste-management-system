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

  const staffModule = createStaffModule({
    db: database.client,
    logger,
    authenticate: authModule.authenticate,
    authorize: authModule.authorize,
  });

  const app = createApp({
    config,
    database,
    logger,
    moduleRoutes: [...authModule.routes, staffModule],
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

describe('Municipal Staff & Supervisor Management', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) {
        await fn();
      }
    }
  });

  it('blocks unauthenticated (401), citizen, worker, and operator (403) access', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    assert.equal((await fetch(`${env.baseUrl}/staff-management/overview`)).status, 401);
    assert.equal((await fetch(`${env.baseUrl}/staff-management/supervisors`)).status, 401);
    assert.equal((await fetch(`${env.baseUrl}/staff-management/staff`)).status, 401);

    const adminToken = await login(env.baseUrl, ADMIN_EMAIL, ADMIN_PASS);
    const adminHeaders = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

    await fetch(`${env.baseUrl}/users`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        email: 'operator@ward4.local',
        password: 'Operator@2026!',
        fullName: 'Test Operator',
        role: 'operator',
      }),
    });
    await fetch(`${env.baseUrl}/users`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        email: 'worker@ward4.local',
        password: 'Worker@2026!',
        fullName: 'Test Worker',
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

    const opToken = await login(env.baseUrl, 'operator@ward4.local', 'Operator@2026!');
    const wrkToken = await login(env.baseUrl, 'worker@ward4.local', 'Worker@2026!');

    for (const token of [regCitizen.data.token, opToken, wrkToken]) {
      assert.equal(
        (await fetch(`${env.baseUrl}/staff-management/overview`, {
          headers: { Authorization: `Bearer ${token}` },
        })).status,
        403,
      );
      assert.equal(
        (await fetch(`${env.baseUrl}/staff-management/staff`, {
          headers: { Authorization: `Bearer ${token}` },
        })).status,
        403,
      );
      assert.equal(
        (await fetch(`${env.baseUrl}/staff-management/department`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            departmentName: 'Hacked',
            councilName: 'Hacked',
            contactPhone: '+91 90000 00000',
            contactEmail: 'bad@example.com',
            officeAddress: 'Nowhere',
          }),
        })).status,
        403,
      );
    }
  });

  it('supports full department, admin, supervisor, and staff CRUD with relational integrity', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    const adminToken = await login(env.baseUrl, ADMIN_EMAIL, ADMIN_PASS);
    const headers = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

    // Overview returns seeded department, 3 wards, summary counts
    const ovRes = await fetch(`${env.baseUrl}/staff-management/overview`, { headers });
    assert.equal(ovRes.status, 200);
    const ovBody = (await ovRes.json()) as {
      data: {
        department: { departmentName: string; councilName: string };
        wards: Array<{ id: number; wardCode: string; zoneLabel: string }>;
        summary: { totalAdmins: number; totalSupervisors: number; totalStaff: number };
      };
    };
    assert.equal(ovBody.data.wards.length, 3);
    assert.equal(ovBody.data.summary.totalAdmins, 1);
    assert.equal(ovBody.data.summary.totalSupervisors, 3);
    assert.equal(ovBody.data.summary.totalStaff, 6);

    const wardA = ovBody.data.wards[0]!;

    // Update department details
    const deptRes = await fetch(`${env.baseUrl}/staff-management/department`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        departmentName: 'Solid Waste & Sanitation Department',
        councilName: 'Sangamner Municipal Council',
        contactPhone: '+91 2425 225499',
        contactEmail: 'sanitation@sangamnermc.gov.in',
        officeAddress: 'Wing B, Municipal Bhavan, Sangamner',
      }),
    });
    assert.equal(deptRes.status, 200);
    assert.equal(
      ((await deptRes.json()) as { data: { department: { departmentName: string } } }).data.department.departmentName,
      'Solid Waste & Sanitation Department',
    );

    // Create + duplicate check + edit Admin record
    const newAdmRes = await fetch(`${env.baseUrl}/staff-management/admins`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        adminCode: 'ADM-W4-002',
        adminName: 'Meera Joshi',
        email: 'm.joshi@sangamnermc.gov.in',
        contactNumber: '+91 98220 11111',
        roleTitle: 'Deputy Sanitation Admin',
        responsibilities: 'Oversees Zone B & C routing and staff attendance.',
        status: 'Active',
      }),
    });
    assert.equal(newAdmRes.status, 201);
    const newAdm = ((await newAdmRes.json()) as { data: { admin: { id: number } } }).data.admin;

    assert.equal(
      (await fetch(`${env.baseUrl}/staff-management/admins`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          adminCode: 'ADM-W4-002',
          adminName: 'Dup Admin',
          email: 'dup@sangamnermc.gov.in',
          roleTitle: 'Deputy',
          responsibilities: 'Duplicate test',
        }),
      })).status,
      409,
    );

    // Create Supervisor linked to wardA and newAdm
    const badWardSup = await fetch(`${env.baseUrl}/staff-management/supervisors`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        supervisorCode: 'SUP-W4-999',
        supervisorName: 'Invalid Ward Sup',
        contactNumber: '+91 98220 22222',
        wardId: 9999,
      }),
    });
    assert.equal(badWardSup.status, 400);

    const newSupRes = await fetch(`${env.baseUrl}/staff-management/supervisors`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        supervisorCode: 'SUP-W4-010',
        supervisorName: 'Ramesh Gaikwad',
        contactNumber: '+91 98220 22222',
        email: 'r.gaikwad@sangamnermc.gov.in',
        wardId: wardA.id,
        adminId: newAdm.id,
        status: 'Active',
      }),
    });
    assert.equal(newSupRes.status, 201);
    const newSup = ((await newSupRes.json()) as { data: { supervisor: { id: number; adminName: string } } }).data.supervisor;
    assert.equal(newSup.adminName, 'Meera Joshi');

    // Create Collection Staff linked to wardA and newSup
    const newStaffRes = await fetch(`${env.baseUrl}/staff-management/staff`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        staffCode: 'STF-W4-010',
        staffName: 'Ganesh More',
        contactNumber: '+91 98220 33333',
        wardId: wardA.id,
        supervisorId: newSup.id,
        assignedRole: 'Collection Worker',
        workStatus: 'Active',
      }),
    });
    assert.equal(newStaffRes.status, 201);
    const newStaff = ((await newStaffRes.json()) as {
      data: { staffMember: { id: number; supervisorName: string; workStatus: string } };
    }).data.staffMember;
    assert.equal(newStaff.supervisorName, 'Ramesh Gaikwad');
    assert.equal(newStaff.workStatus, 'Active');

    // Update staff status to Inactive
    const patchStaffRes = await fetch(`${env.baseUrl}/staff-management/staff/${newStaff.id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ workStatus: 'Inactive' }),
    });
    assert.equal(patchStaffRes.status, 200);
    assert.equal(
      ((await patchStaffRes.json()) as { data: { staffMember: { workStatus: string } } }).data.staffMember.workStatus,
      'Inactive',
    );

    // Filter staff by status=Inactive
    const filterRes = await fetch(`${env.baseUrl}/staff-management/staff?status=Inactive&search=Ganesh`, {
      headers,
    });
    assert.equal(filterRes.status, 200);
    assert.equal(((await filterRes.json()) as { data: { staff: unknown[] } }).data.staff.length, 1);

    // Deleting supervisor sets staff.supervisor_id to NULL cleanly (ON DELETE SET NULL)
    assert.equal(
      (await fetch(`${env.baseUrl}/staff-management/supervisors/${newSup.id}`, { method: 'DELETE', headers })).status,
      200,
    );
    const staffAfterDel = (await (
      await fetch(`${env.baseUrl}/staff-management/staff?search=STF-W4-010`, { headers })
    ).json()) as { data: { staff: Array<{ supervisorId: number | null }> } };
    assert.equal(staffAfterDel.data.staff[0]?.supervisorId, null);

    // Delete staff and admin cleanly
    assert.equal(
      (await fetch(`${env.baseUrl}/staff-management/staff/${newStaff.id}`, { method: 'DELETE', headers })).status,
      200,
    );
    assert.equal(
      (await fetch(`${env.baseUrl}/staff-management/admins/${newAdm.id}`, { method: 'DELETE', headers })).status,
      200,
    );
  });
});
