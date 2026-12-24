import assert from 'node:assert/strict';
import { Router } from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { createApp, type CreateAppOptions } from '../../src/app.js';
import { AppError } from '../../src/common/errors.js';
import { sendSuccess } from '../../src/common/response.js';
import { loadConfig } from '../../src/config/env.js';
import { connectDatabase } from '../../src/database/client.js';

interface TestServer {
  baseUrl: string;
  close(): Promise<void>;
}

async function startTestServer(options: CreateAppOptions): Promise<TestServer> {
  const app = createApp(options);
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const address = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

describe('application foundation', () => {
  const cleanupTasks: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    while (cleanupTasks.length > 0) {
      const task = cleanupTasks.pop();
      if (task) {
        await task();
      }
    }
  });

  it('responds with health status and request id on GET /health', async () => {
    const config = loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' });
    const database = connectDatabase(':memory:');
    cleanupTasks.push(() => database.close());

    const server = await startTestServer({ config, database });
    cleanupTasks.push(() => server.close());

    const res = await fetch(`${server.baseUrl}/health`, {
      headers: { 'x-request-id': 'req-health-1' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-request-id'), 'req-health-1');
    assert.equal(res.headers.get('x-powered-by'), null);

    const body = (await res.json()) as {
      success: boolean;
      data: { status: string; environment: string; database: { status: string; engine: string } };
    };
    assert.equal(body.success, true);
    assert.equal(body.data.status, 'ok');
    assert.equal(body.data.environment, 'test');
    assert.equal(body.data.database.status, 'connected');
    assert.equal(body.data.database.engine, 'sqlite');
  });

  it('reports readiness on GET /health/ready and returns 503 when database is closed', async () => {
    const config = loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' });
    const database = connectDatabase(':memory:');

    const server = await startTestServer({ config, database });
    cleanupTasks.push(() => server.close());

    const readyRes = await fetch(`${server.baseUrl}/health/ready`);
    assert.equal(readyRes.status, 200);
    const readyBody = (await readyRes.json()) as { success: boolean; data: { status: string } };
    assert.equal(readyBody.success, true);
    assert.equal(readyBody.data.status, 'ready');

    database.close();

    const notReadyRes = await fetch(`${server.baseUrl}/health/ready`);
    assert.equal(notReadyRes.status, 503);
    const notReadyBody = (await notReadyRes.json()) as {
      success: boolean;
      error: { code: string; message: string };
      requestId?: string;
    };
    assert.equal(notReadyBody.success, false);
    assert.equal(notReadyBody.error.code, 'SERVICE_UNAVAILABLE');
    assert.ok(notReadyBody.requestId);
  });

  it('returns common error format for unknown routes', async () => {
    const config = loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' });
    const database = connectDatabase(':memory:');
    cleanupTasks.push(() => database.close());

    const server = await startTestServer({ config, database });
    cleanupTasks.push(() => server.close());

    const res = await fetch(`${server.baseUrl}/api/v1/does-not-exist`);
    assert.equal(res.status, 404);

    const body = (await res.json()) as {
      success: boolean;
      error: { code: string; message: string };
      requestId?: string;
    };
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'NOT_FOUND');
    assert.match(body.error.message, /GET \/api\/v1\/does-not-exist/);
    assert.ok(body.requestId);
  });

  it('handles malformed JSON request bodies with 400 INVALID_JSON', async () => {
    const config = loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' });
    const database = connectDatabase(':memory:');
    cleanupTasks.push(() => database.close());

    const server = await startTestServer({ config, database });
    cleanupTasks.push(() => server.close());

    const res = await fetch(`${server.baseUrl}/api/v1/any`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"broken":',
    });
    assert.equal(res.status, 400);

    const body = (await res.json()) as {
      success: boolean;
      error: { code: string };
    };
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'INVALID_JSON');
  });

  it('supports modular route registration and centralized error handling', async () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      LOG_LEVEL: 'silent',
      DATABASE_PATH: ':memory:',
      CORS_ORIGINS: 'http://localhost:3000',
    });
    const database = connectDatabase(':memory:');
    cleanupTasks.push(() => database.close());

    const probeRouter = Router();
    probeRouter.get('/ok', (_req, res) => sendSuccess(res, { probe: true }));
    probeRouter.get('/app-error', () => {
      throw new AppError({
        statusCode: 409,
        code: 'CONFLICT',
        message: 'Conflict detected',
      });
    });
    probeRouter.get('/boom', () => {
      throw new Error('sensitive internal details');
    });

    const server = await startTestServer({
      config,
      database,
      moduleRoutes: [{ basePath: '/_probe', router: probeRouter }],
    });
    cleanupTasks.push(() => server.close());

    const okRes = await fetch(`${server.baseUrl}/api/v1/_probe/ok`, {
      headers: { Origin: 'http://localhost:3000' },
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('access-control-allow-origin'), 'http://localhost:3000');
    assert.deepEqual(await okRes.json(), { success: true, data: { probe: true } });

    const preflightRes = await fetch(`${server.baseUrl}/api/v1/_probe/ok`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:3000' },
    });
    assert.equal(preflightRes.status, 204);

    const appErrRes = await fetch(`${server.baseUrl}/api/v1/_probe/app-error`);
    assert.equal(appErrRes.status, 409);
    const appErrBody = (await appErrRes.json()) as {
      success: boolean;
      error: { code: string; message: string };
    };
    assert.equal(appErrBody.success, false);
    assert.equal(appErrBody.error.code, 'CONFLICT');
    assert.equal(appErrBody.error.message, 'Conflict detected');

    const boomRes = await fetch(`${server.baseUrl}/api/v1/_probe/boom`);
    assert.equal(boomRes.status, 500);
    const boomBody = (await boomRes.json()) as {
      success: boolean;
      error: { code: string; message: string };
    };
    assert.equal(boomBody.success, false);
    assert.equal(boomBody.error.code, 'INTERNAL_SERVER_ERROR');
    assert.equal(boomBody.error.message, 'Internal server error');
  });
});
