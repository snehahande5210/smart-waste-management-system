import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { connectDatabase } from '../../src/database/client.js';
import { runMigrations } from '../../src/database/migrator.js';
import { createCollectionsModule } from '../../src/modules/collections/routes.js';

interface TestEnv {
  baseUrl: string;
  close(): Promise<void>;
}

async function setupServer(adminAccessKey = 'test-admin-secret'): Promise<TestEnv> {
  const config = loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    ADMIN_ACCESS_KEY: adminAccessKey,
  });
  const database = connectDatabase(':memory:');
  runMigrations(database.client);

  const app = createApp({
    config,
    database,
    moduleRoutes: [
      createCollectionsModule({
        db: database.client,
        adminAccessKey,
      }),
    ],
  });

  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const address = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${address.port}/api/v1/collections`,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      database.close();
    },
  };
}

describe('QR home-to-home waste collection module', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) {
        await fn();
      }
    }
  });

  it('protects admin endpoints and enforces unique QR tokens per household', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    // Unauthenticated access must be rejected
    assert.equal((await fetch(`${env.baseUrl}/households`)).status, 401);
    assert.equal((await fetch(`${env.baseUrl}/pickups`)).status, 401);
    assert.equal((await fetch(`${env.baseUrl}/workers`)).status, 401);

    // Wrong key rejected
    const badLogin = await fetch(`${env.baseUrl}/admin/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessKey: 'wrong-key' }),
    });
    assert.equal(badLogin.status, 401);

    // Valid login succeeds
    const loginRes = await fetch(`${env.baseUrl}/admin/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessKey: 'test-admin-secret' }),
    });
    assert.equal(loginRes.status, 201);
    const loginBody = (await loginRes.json()) as {
      success: true;
      data: { token: string; expiresAt: string };
    };
    const authHeaders = {
      Authorization: `Bearer ${loginBody.data.token}`,
      'Content-Type': 'application/json',
    };

    // Seeded households have unique QR tokens
    const listRes = await fetch(`${env.baseUrl}/households`, { headers: authHeaders });
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()) as {
      success: true;
      data: { households: Array<{ householdCode: string; binCode: string; qrToken: string }> };
    };
    assert.ok(listBody.data.households.length >= 6);
    const qrTokens = new Set(listBody.data.households.map((h) => h.qrToken));
    assert.equal(qrTokens.size, listBody.data.households.length);

    // Register a new household
    const createRes = await fetch(`${env.baseUrl}/households`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        householdCode: 'HH-W4-999',
        binCode: 'W4-HB-999',
        residentName: 'Kulkarni House',
        address: '99 Test Lane, Ward 4',
        zone: 'Zone A',
        wasteStream: 'Wet & Dry',
      }),
    });
    assert.equal(createRes.status, 201);

    // Duplicate household code rejected
    const dupRes = await fetch(`${env.baseUrl}/households`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        householdCode: 'HH-W4-999',
        binCode: 'W4-HB-888',
        residentName: 'Duplicate House',
        address: '100 Test Lane, Ward 4',
        zone: 'Zone A',
        wasteStream: 'Dry',
      }),
    });
    assert.equal(dupRes.status, 409);
  });

  it('runs the full QR scan -> pickup -> consent GPS -> assign worker -> complete workflow', async () => {
    const env = await setupServer();
    cleanups.push(() => env.close());

    // Admin login
    const loginBody = (await (
      await fetch(`${env.baseUrl}/admin/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessKey: 'test-admin-secret' }),
      })
    ).json()) as { data: { token: string } };
    const adminHeaders = {
      Authorization: `Bearer ${loginBody.data.token}`,
      'Content-Type': 'application/json',
    };

    const householdsBody = (await (
      await fetch(`${env.baseUrl}/households`, { headers: adminHeaders })
    ).json()) as {
      data: { households: Array<{ householdCode: string; binCode: string; qrToken: string }> };
    };
    const household = householdsBody.data.households[0];
    assert.ok(household);

    const workersBody = (await (
      await fetch(`${env.baseUrl}/workers`, { headers: adminHeaders })
    ).json()) as { data: { workers: Array<{ id: number; fullName: string }> } };
    const worker = workersBody.data.workers[0];
    assert.ok(worker);

    // 1. Citizen scans QR code (public, returns only household card & status summary)
    const qrRes = await fetch(`${env.baseUrl}/qr/${household.qrToken}`);
    assert.equal(qrRes.status, 200);
    const qrBody = (await qrRes.json()) as {
      success: true;
      data: {
        household: { householdCode: string; binCode: string };
        hasActivePickup: boolean;
      };
    };
    assert.equal(qrBody.data.household.householdCode, household.householdCode);
    assert.equal(qrBody.data.hasActivePickup, false);
    assert.equal('latestLocation' in qrBody.data, false);

    // 2. Citizen creates a pickup request
    const pickupRes = await fetch(`${env.baseUrl}/qr/${household.qrToken}/pickup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wasteType: 'Wet & Dry', notes: 'Outside main gate' }),
    });
    assert.equal(pickupRes.status, 201);
    const pickupBody = (await pickupRes.json()) as {
      success: true;
      data: {
        pickup: { id: number; status: string; locationSharingActive: boolean };
        trackingToken: string;
      };
    };
    const pickupId = pickupBody.data.pickup.id;
    const trackingToken = pickupBody.data.trackingToken;
    assert.equal(pickupBody.data.pickup.status, 'pending');
    assert.equal(pickupBody.data.pickup.locationSharingActive, false);

    // Duplicate active pickup request rejected
    const dupPickup = await fetch(`${env.baseUrl}/qr/${household.qrToken}/pickup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wasteType: 'Dry' }),
    });
    assert.equal(dupPickup.status, 409);

    // 3. Location update rejected without consent
    const noConsentRes = await fetch(`${env.baseUrl}/pickups/${pickupId}/location`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tracking-Token': trackingToken,
      },
      body: JSON.stringify({
        consentGranted: false,
        latitude: 19.5771,
        longitude: 74.2079,
      }),
    });
    assert.equal(noConsentRes.status, 400);

    // Location update rejected with wrong tracking token
    const badTokenRes = await fetch(`${env.baseUrl}/pickups/${pickupId}/location`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tracking-Token': '0123456789abcdef0123456789abcdef',
      },
      body: JSON.stringify({
        consentGranted: true,
        latitude: 19.5771,
        longitude: 74.2079,
      }),
    });
    assert.equal(badTokenRes.status, 403);

    // 4. Citizen grants consent and sends live GPS updates
    const loc1 = await fetch(`${env.baseUrl}/pickups/${pickupId}/location`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tracking-Token': trackingToken,
      },
      body: JSON.stringify({
        consentGranted: true,
        latitude: 19.5771,
        longitude: 74.2079,
        accuracyMeters: 12.4,
      }),
    });
    assert.equal(loc1.status, 200);

    const loc2 = await fetch(`${env.baseUrl}/pickups/${pickupId}/location`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tracking-Token': trackingToken,
      },
      body: JSON.stringify({
        consentGranted: true,
        latitude: 19.5778,
        longitude: 74.2085,
        accuracyMeters: 8.2,
      }),
    });
    assert.equal(loc2.status, 200);

    // Admin sees latest location and trail
    const detailBody = (await (
      await fetch(`${env.baseUrl}/pickups/${pickupId}`, { headers: adminHeaders })
    ).json()) as {
      data: {
        pickup: {
          locationSharingActive: boolean;
          latestLocation: { latitude: number; longitude: number };
          locationHistory: Array<{ latitude: number; longitude: number }>;
        };
      };
    };
    assert.equal(detailBody.data.pickup.locationSharingActive, true);
    assert.equal(detailBody.data.pickup.latestLocation.latitude, 19.5778);
    assert.equal(detailBody.data.pickup.locationHistory.length, 2);

    // Citizen can stop sharing
    const stopRes = await fetch(`${env.baseUrl}/pickups/${pickupId}/location/stop`, {
      method: 'POST',
      headers: { 'X-Tracking-Token': trackingToken },
    });
    assert.equal(stopRes.status, 200);
    const stopBody = (await stopRes.json()) as {
      data: { pickup: { locationSharingActive: boolean } };
    };
    assert.equal(stopBody.data.pickup.locationSharingActive, false);

    // Resume sharing before completion
    await fetch(`${env.baseUrl}/pickups/${pickupId}/location`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tracking-Token': trackingToken,
      },
      body: JSON.stringify({
        consentGranted: true,
        latitude: 19.578,
        longitude: 74.2088,
      }),
    });

    // 5. Admin assigns worker -> status moves pending -> accepted
    const assignRes = await fetch(`${env.baseUrl}/pickups/${pickupId}/assign`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ workerId: worker.id }),
    });
    assert.equal(assignRes.status, 200);
    const assignBody = (await assignRes.json()) as {
      data: { pickup: { status: string; assignedWorkerName: string } };
    };
    assert.equal(assignBody.data.pickup.status, 'accepted');
    assert.equal(assignBody.data.pickup.assignedWorkerName, worker.fullName);

    // 6. Admin marks pickup completed -> location sharing stops automatically
    const completeRes = await fetch(`${env.baseUrl}/pickups/${pickupId}/status`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ status: 'completed' }),
    });
    assert.equal(completeRes.status, 200);
    const completeBody = (await completeRes.json()) as {
      data: { pickup: { status: string; locationSharingActive: boolean; completedAt: string } };
    };
    assert.equal(completeBody.data.pickup.status, 'completed');
    assert.equal(completeBody.data.pickup.locationSharingActive, false);
    assert.ok(completeBody.data.pickup.completedAt);

    // Further location updates are blocked after completion
    const postCompleteLoc = await fetch(`${env.baseUrl}/pickups/${pickupId}/location`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tracking-Token': trackingToken,
      },
      body: JSON.stringify({
        consentGranted: true,
        latitude: 19.579,
        longitude: 74.209,
      }),
    });
    assert.equal(postCompleteLoc.status, 409);
  });

  it('fails closed when ADMIN_ACCESS_KEY is empty', async () => {
    const env = await setupServer('');
    cleanups.push(() => env.close());

    const res = await fetch(`${env.baseUrl}/admin/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessKey: 'anything' }),
    });
    assert.equal(res.status, 503);
  });
});
