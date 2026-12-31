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
import { createCollectionsModule } from '../../src/modules/collections/routes.js';

const ADMIN_EMAIL = 'admin@ward4.local';
const ADMIN_PASS = 'Admin@Ward4!2026';

interface TestEnv {
  baseUrl: string;
  close(): Promise<void>;
}

async function setupServer(options?: { disableRateLimit?: boolean }): Promise<TestEnv> {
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
    disableRateLimit: options?.disableRateLimit ?? true,
  });
  const createdFirst = await authModule.authService.ensureBootstrapAdmin();
  const createdSecond = await authModule.authService.ensureBootstrapAdmin();
  assert.equal(createdFirst, true);
  assert.equal(createdSecond, false);

  const collectionsModule = createCollectionsModule({
    db: database.client,
    adminAccessKey: config.adminAccessKey,
    authService: authModule.authService,
  });

  const app = createApp({
    config,
    database,
    logger,
    moduleRoutes: [...authModule.routes, collectionsModule],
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

describe('Module 1: authentication, authorization & user management', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) {
        await fn();
      }
    }
  });

  it('registers citizens strictly as citizen, validates inputs, and supports login/profile/sessions', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    // Weak password rejected
    const weakRes = await fetch(`${env.baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'citizen@ward4.local',
        password: 'weak',
        fullName: 'Asha Patil',
      }),
    });
    assert.equal(weakRes.status, 400);

    // Register ignores attempted role escalation
    const regRes = await fetch(`${env.baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: '  Asha.Patil@Ward4.Local ',
        password: 'Citizen@2026!',
        fullName: 'Asha Patil',
        phone: '+91 98220 11223',
        zone: 'Zone A',
        role: 'admin',
      }),
    });
    assert.equal(regRes.status, 201);
    const regBody = (await regRes.json()) as {
      success: true;
      data: { token: string; user: Record<string, unknown> };
    };
    assert.equal(regBody.data.user.email, 'asha.patil@ward4.local');
    assert.equal(regBody.data.user.role, 'citizen');
    assert.equal('passwordHash' in regBody.data.user, false);
    assert.equal('password_hash' in regBody.data.user, false);

    // Duplicate email (different case) rejected
    const dupRes = await fetch(`${env.baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'asha.patil@ward4.local',
        password: 'Citizen@2026!',
        fullName: 'Duplicate Asha',
      }),
    });
    assert.equal(dupRes.status, 409);

    // Wrong password & unknown user both return 401
    const badPass = await fetch(`${env.baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'asha.patil@ward4.local', password: 'Wrong@Password1' }),
    });
    assert.equal(badPass.status, 401);

    const unknownUser = await fetch(`${env.baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody@ward4.local', password: 'Wrong@Password1' }),
    });
    assert.equal(unknownUser.status, 401);

    // Second login creates second session
    const login2Res = await fetch(`${env.baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ASHA.PATIL@ward4.local', password: 'Citizen@2026!' }),
    });
    assert.equal(login2Res.status, 200);
    const login2 = (await login2Res.json()) as { data: { token: string } };

    const token1 = regBody.data.token;
    const token2 = login2.data.token;

    // Profile update works (and cannot escalate role)
    const patchRes = await fetch(`${env.baseUrl}/auth/me`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token2}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Asha S. Patil', zone: 'Zone B', role: 'admin' }),
    });
    assert.equal(patchRes.status, 200);
    const patchBody = (await patchRes.json()) as {
      data: { user: { fullName: string; zone: string; role: string } };
    };
    assert.equal(patchBody.data.user.fullName, 'Asha S. Patil');
    assert.equal(patchBody.data.user.zone, 'Zone B');
    assert.equal(patchBody.data.user.role, 'citizen');

    // Sessions list shows 2 active sessions
    const sessionsRes = await fetch(`${env.baseUrl}/auth/sessions`, {
      headers: { Authorization: `Bearer ${token2}` },
    });
    assert.equal(sessionsRes.status, 200);
    const sessionsBody = (await sessionsRes.json()) as {
      data: { sessions: Array<{ id: number; isCurrent: boolean }> };
    };
    assert.equal(sessionsBody.data.sessions.length, 2);

    // Change password revokes the other session (token1) while keeping current (token2)
    const changeRes = await fetch(`${env.baseUrl}/auth/change-password`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token2}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentPassword: 'Citizen@2026!',
        newPassword: 'Citizen@New2026!',
      }),
    });
    assert.equal(changeRes.status, 200);
    const changeBody = (await changeRes.json()) as { data: { revokedOtherSessions: number } };
    assert.equal(changeBody.data.revokedOtherSessions, 1);

    // token1 is now invalid; token2 still works
    assert.equal(
      (await fetch(`${env.baseUrl}/auth/me`, { headers: { Authorization: `Bearer ${token1}` } })).status,
      401,
    );
    assert.equal(
      (await fetch(`${env.baseUrl}/auth/me`, { headers: { Authorization: `Bearer ${token2}` } })).status,
      200,
    );

    // Logout revokes token2
    await fetch(`${env.baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token2}` },
    });
    assert.equal(
      (await fetch(`${env.baseUrl}/auth/me`, { headers: { Authorization: `Bearer ${token2}` } })).status,
      401,
    );
  });

  it('enforces RBAC across /users and /collections, admin CRUD, and last-admin protections', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    // Unauthenticated rejected
    assert.equal((await fetch(`${env.baseUrl}/users`)).status, 401);

    // Bootstrap admin login
    const adminLogin = (await (
      await fetch(`${env.baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASS }),
      })
    ).json()) as { data: { token: string; user: { id: number; role: string } } };
    assert.equal(adminLogin.data.user.role, 'admin');
    const adminId = adminLogin.data.user.id;
    const adminHeaders = {
      Authorization: `Bearer ${adminLogin.data.token}`,
      'Content-Type': 'application/json',
    };

    // Admin cannot deactivate, demote, or delete themselves / last admin
    assert.equal(
      (
        await fetch(`${env.baseUrl}/users/${adminId}`, {
          method: 'PATCH',
          headers: adminHeaders,
          body: JSON.stringify({ status: 'suspended' }),
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await fetch(`${env.baseUrl}/users/${adminId}`, {
          method: 'PATCH',
          headers: adminHeaders,
          body: JSON.stringify({ role: 'operator' }),
        })
      ).status,
      409,
    );
    assert.equal(
      (await fetch(`${env.baseUrl}/users/${adminId}`, { method: 'DELETE', headers: adminHeaders }))
        .status,
      409,
    );

    // Admin creates operator, worker, and citizen users
    const opRes = await fetch(`${env.baseUrl}/users`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        email: 'operator@ward4.local',
        password: 'Operator@2026!',
        fullName: 'Ward Operator',
        role: 'operator',
        zone: 'All Zones',
      }),
    });
    assert.equal(opRes.status, 201);
    const opUser = ((await opRes.json()) as { data: { user: { id: number } } }).data.user;

    const wrkRes = await fetch(`${env.baseUrl}/users`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        email: 'worker@ward4.local',
        password: 'Worker@2026!',
        fullName: 'R. Deshmukh',
        role: 'worker',
        zone: 'Zone A',
      }),
    });
    assert.equal(wrkRes.status, 201);
    const wrkUser = ((await wrkRes.json()) as { data: { user: { id: number } } }).data.user;

    const opLogin = (await (
      await fetch(`${env.baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'operator@ward4.local', password: 'Operator@2026!' }),
      })
    ).json()) as { data: { token: string } };
    const wrkLogin = (await (
      await fetch(`${env.baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'worker@ward4.local', password: 'Worker@2026!' }),
      })
    ).json()) as { data: { token: string } };

    // RBAC on /users: operator and worker forbidden (403)
    assert.equal(
      (await fetch(`${env.baseUrl}/users`, { headers: { Authorization: `Bearer ${opLogin.data.token}` } }))
        .status,
      403,
    );
    assert.equal(
      (await fetch(`${env.baseUrl}/users`, { headers: { Authorization: `Bearer ${wrkLogin.data.token}` } }))
        .status,
      403,
    );

    // RBAC interop with /collections/households: admin & operator ALLOWED (200); worker FORBIDDEN (403)
    assert.equal(
      (
        await fetch(`${env.baseUrl}/collections/households`, {
          headers: { Authorization: `Bearer ${adminLogin.data.token}` },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await fetch(`${env.baseUrl}/collections/households`, {
          headers: { Authorization: `Bearer ${opLogin.data.token}` },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await fetch(`${env.baseUrl}/collections/households`, {
          headers: { Authorization: `Bearer ${wrkLogin.data.token}` },
        })
      ).status,
      403,
    );

    // Admin list users with search & summary
    const listRes = await fetch(`${env.baseUrl}/users?role=operator&search=Operator`, {
      headers: adminHeaders,
    });
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()) as {
      data: {
        users: Array<{ email: string }>;
        summary: { total: number; byRole: { admin: number; operator: number; worker: number } };
      };
    };
    assert.equal(listBody.data.users.length, 1);
    assert.equal(listBody.data.summary.total, 3);
    assert.equal(listBody.data.summary.byRole.admin, 1);
    assert.equal(listBody.data.summary.byRole.operator, 1);
    assert.equal(listBody.data.summary.byRole.worker, 1);

    // Suspending worker immediately revokes their session and blocks login
    const suspendRes = await fetch(`${env.baseUrl}/users/${wrkUser.id}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ status: 'suspended' }),
    });
    assert.equal(suspendRes.status, 200);
    assert.equal(
      (await fetch(`${env.baseUrl}/auth/me`, { headers: { Authorization: `Bearer ${wrkLogin.data.token}` } }))
        .status,
      401,
    );
    assert.equal(
      (
        await fetch(`${env.baseUrl}/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'worker@ward4.local', password: 'Worker@2026!' }),
        })
      ).status,
      403,
    );

    // Admin password reset revokes operator's active session
    const resetRes = await fetch(`${env.baseUrl}/users/${opUser.id}/reset-password`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ newPassword: 'Operator@Reset2026!' }),
    });
    assert.equal(resetRes.status, 200);
    assert.equal(
      (await fetch(`${env.baseUrl}/auth/me`, { headers: { Authorization: `Bearer ${opLogin.data.token}` } }))
        .status,
      401,
    );

    // Admin can delete non-self user
    assert.equal(
      (await fetch(`${env.baseUrl}/users/${wrkUser.id}`, { method: 'DELETE', headers: adminHeaders }))
        .status,
      200,
    );
  });

  it('rate-limits repeated login attempts with 429 and Retry-After', async () => {
    const env = await setupServer({ disableRateLimit: false });
    cleanups.push(() => env.close());

    let got429 = false;
    for (let i = 0; i < 32; i++) {
      const res = await fetch(`${env.baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'missing@ward4.local', password: 'Wrong@Password1' }),
      });
      if (res.status === 429) {
        assert.ok(res.headers.get('retry-after'));
        got429 = true;
        break;
      }
    }
    assert.equal(got429, true);
  });
});
