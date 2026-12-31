import { createApp } from './src/app.js';
import { createLogger } from './src/common/logger.js';
import { loadConfig } from './src/config/env.js';
import { connectDatabase } from './src/database/client.js';
import { runMigrations } from './src/database/migrator.js';
import { createAuthModule } from './src/modules/auth/routes.js';
import { createBinsModule } from './src/modules/bins/routes.js';
import { createCollectionsModule } from './src/modules/collections/routes.js';
import { createComplaintsModule } from './src/modules/complaints/routes.js';
import { createDispatchModule } from './src/modules/dispatch/routes.js';
import { createNotificationsModule } from './src/modules/notifications/routes.js';
import { createRecyclingModule } from './src/modules/recycling/routes.js';
import type { Server } from 'node:http';

async function main() {
  const config = loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    BOOTSTRAP_ADMIN_EMAIL: 'admin@ward4.local',
    BOOTSTRAP_ADMIN_PASSWORD: 'Admin@Ward4!2026',
  });
  const logger = createLogger({ level: 'debug' });
  const database = connectDatabase(':memory:');
  runMigrations(database.client);

  const authModule = createAuthModule({
    db: database.client,
    logger,
    sessionTtlHours: 24,
    bootstrapAdminEmail: 'admin@ward4.local',
    bootstrapAdminPassword: 'Admin@Ward4!2026',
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
      createBinsModule({ db: database.client, logger, authService: authModule.authService, authenticate: authModule.authenticate, authorize: authModule.authorize, notify }),
      createComplaintsModule({ db: database.client, logger, authService: authModule.authService, authenticate: authModule.authenticate, authorize: authModule.authorize, disableRateLimit: true, notify }),
      createDispatchModule({ db: database.client, logger, authenticate: authModule.authenticate, authorize: authModule.authorize }),
      createRecyclingModule({ db: database.client, logger, authenticate: authModule.authenticate, authorize: authModule.authorize }),
      createCollectionsModule({ db: database.client, adminAccessKey: config.adminAccessKey, authService: authModule.authService }),
      notificationsModule.routes,
    ],
  });

  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  const j = { 'Content-Type': 'application/json' };

  const loginRes = await fetch(`${base}/auth/login`, { method: 'POST', headers: j, body: JSON.stringify({ email: 'admin@ward4.local', password: 'Admin@Ward4!2026' }) });
  const adminToken = ((await loginRes.json()) as { data: { token: string } }).data.token;
  const auth = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

  const userRes = await fetch(`${base}/users`, { method: 'POST', headers: auth, body: JSON.stringify({ email: 'w@w.local', password: 'Worker@2026!', fullName: 'W', role: 'worker', zone: 'Zone A' }) });
  const wLogin = await fetch(`${base}/auth/login`, { method: 'POST', headers: j, body: JSON.stringify({ email: 'w@w.local', password: 'Worker@2026!' }) });
  const workerToken = ((await wLogin.json()) as { data: { token: string } }).data.token;

  const bins = ((await (await fetch(`${base}/bins`)).json()) as { data: { bins: Array<{ id: number }> } }).data.bins;
  const adminSession = ((await (await fetch(`${base}/collections/admin/session`, { method: 'POST', headers: j, body: JSON.stringify({ accessKey: config.adminAccessKey }) })).json()) as { data: { token: string } }).data.token;
  const households = ((await (await fetch(`${base}/collections/households`, { headers: { Authorization: `Bearer ${adminSession}` } })).json()) as { data: { households: Array<{ id: number }> } }).data.households;

  const createdRes = await fetch(`${base}/dispatch`, { method: 'POST', headers: auth, body: JSON.stringify({ zone: 'Zone B', vehicleCode: 'MH-17-CV-9', driverName: 'Driver', binIds: [bins[0].id] }) });
  const created = ((await createdRes.json()) as { data: { route: { id: number; stops: Array<{ id: number }> } } });
  console.log('CREATE', createdRes.status, JSON.stringify(created.data.route.stops));

  const addRes = await fetch(`${base}/dispatch/${created.data.route.id}/stops`, { method: 'POST', headers: auth, body: JSON.stringify({ householdId: households[0].id }) });
  const added = ((await addRes.json()) as { data: { route: { stops: Array<{ id: number; status: string }> } } });
  console.log('ADDSTOP', addRes.status, JSON.stringify(added.data?.route?.stops ?? added));

  const startRes = await fetch(`${base}/dispatch/${created.data.route.id}/start`, { method: 'POST', headers: { Authorization: `Bearer ${workerToken}` } });
  console.log('START', startRes.status);

  const completeRes = await fetch(`${base}/dispatch/${created.data.route.id}/stops/${added.data.route.stops[0].id}/complete`, { method: 'POST', headers: { Authorization: `Bearer ${workerToken}` } });
  const completeBody = await completeRes.text();
  console.log('COMPLETE', completeRes.status, completeBody.slice(0, 800));

  server.close();
  database.close();
  process.exit(0);
}

void main();
