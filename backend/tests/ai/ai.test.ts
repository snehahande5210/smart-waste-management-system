import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/common/logger.js';
import { loadConfig } from '../../src/config/env.js';
import { connectDatabase } from '../../src/database/client.js';
import { runMigrations } from '../../src/database/migrator.js';
import { createAiModule } from '../../src/modules/ai/routes.js';
import { createAiService } from '../../src/modules/ai/service.js';
import { createAuthModule } from '../../src/modules/auth/routes.js';
import { createOpsModule } from '../../src/modules/ops/routes.js';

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
    GEMINI_API_KEY: '',
    AI_MODEL: 'gemini-2.0-flash',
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

  const opsModule = createOpsModule({
    db: database.client,
    logger,
    authenticate: authModule.authenticate,
    authorize: authModule.authorize,
  });

  const aiModule = createAiModule({
    service: createAiService({
      apiKey: config.geminiApiKey,
      model: config.aiModel,
      logger,
      opsService: opsModule.service,
    }),
    disableRateLimit: true,
    authenticate: authModule.authenticate,
    authorize: authModule.authorize,
  });

  const app = createApp({
    config,
    database,
    logger,
    moduleRoutes: [...authModule.routes, opsModule.routes, aiModule],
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

describe('Module 4: Gemini AI insights integration', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it('reports capability status publicly and fails closed without an API key', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    const statusRes = await fetch(`${env.baseUrl}/ai/status`);
    assert.equal(statusRes.status, 200);
    const statusBody = (await statusRes.json()) as {
      data: { ai: { configured: boolean; model: string } };
    };
    assert.equal(statusBody.data.ai.configured, false);
    assert.equal(statusBody.data.ai.model, 'gemini-2.0-flash');

    const anonymousRes = await fetch(`${env.baseUrl}/ai/insights`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(anonymousRes.status, 401);

    const adminToken = await login(env.baseUrl, ADMIN_EMAIL, ADMIN_PASS);
    const disabledRes = await fetch(`${env.baseUrl}/ai/insights`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ focus: 'overflow risk' }),
    });
    assert.equal(disabledRes.status, 503);
    const disabledBody = (await disabledRes.json()) as {
      success: false;
      error: { code: string };
    };
    assert.equal(disabledBody.error.code, 'SERVICE_UNAVAILABLE');

    const cit = (await (
      await fetch(`${env.baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'aicit@ward4.local',
          password: 'Citizen@2026!',
          fullName: 'AI Citizen',
        }),
      })
    ).json()) as { data: { token: string } };

    const citizenRes = await fetch(`${env.baseUrl}/ai/insights`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cit.data.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(citizenRes.status, 403);
  });
});
