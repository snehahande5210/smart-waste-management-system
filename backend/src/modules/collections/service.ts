import crypto from 'node:crypto';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
} from '../../common/errors.js';
import type { CollectionsRepository } from './repository.js';
import { mapCitizenPickup } from './repository.js';
import type {
  AdminPickupDetail,
  AdminPickupRecord,
  AdminSessionResult,
  CitizenPickupSummary,
  CreateHouseholdInput,
  CreatePickupInput,
  HouseholdRecord,
  PickupStatus,
  PublicHouseholdCard,
  UpdateLocationInput,
  WorkerRecord,
} from './types.js';

const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}

export function createCollectionsService(options: {
  repository: CollectionsRepository;
  adminAccessKey: string;
}) {
  const { repository, adminAccessKey } = options;

  function assertTrackingToken(expectedHash: string, providedToken: string | undefined): void {
    if (!providedToken || providedToken.trim().length < 16) {
      throw new UnauthorizedError('Valid X-Tracking-Token header is required');
    }
    const providedHash = hashToken(providedToken.trim());
    if (!safeEqualStrings(expectedHash, providedHash)) {
      throw new ForbiddenError('Invalid tracking token for this pickup request');
    }
  }

  return {
    createAdminSession(accessKey: string): AdminSessionResult {
      if (!adminAccessKey) {
        throw new ServiceUnavailableError(
          'ADMIN_ACCESS_KEY is not configured on the server',
        );
      }

      if (!safeEqualStrings(accessKey, adminAccessKey)) {
        throw new UnauthorizedError('Invalid admin access key');
      }

      const now = new Date();
      repository.pruneExpiredAdminSessions(now.toISOString());

      const token = crypto.randomBytes(24).toString('hex');
      const expiresAt = new Date(now.getTime() + ADMIN_SESSION_TTL_MS).toISOString();
      repository.createAdminSession(hashToken(token), expiresAt);

      return { token, expiresAt };
    },

    verifyAdminToken(token: string | undefined): { expiresAt: string } {
      if (!token || token.trim().length < 16) {
        throw new UnauthorizedError('Admin authentication required');
      }
      const session = repository.findActiveAdminSession(
        hashToken(token.trim()),
        new Date().toISOString(),
      );
      if (!session) {
        throw new UnauthorizedError('Admin session is invalid or expired');
      }
      return { expiresAt: session.expiresAt };
    },

    revokeAdminToken(token: string | undefined): void {
      if (token && token.trim().length >= 16) {
        repository.deleteAdminSession(hashToken(token.trim()));
      }
    },

    getHouseholdByQr(qrToken: string): {
      household: PublicHouseholdCard;
      hasActivePickup: boolean;
      activePickupStatus: PickupStatus | null;
      activePickupCode: string | null;
    } {
      const household = repository.findHouseholdByQrToken(qrToken);
      if (!household) {
        throw new NotFoundError('Household QR code was not found');
      }

      const activePickup = repository.findActivePickupByHouseholdId(household.id);

      return {
        household: {
          householdCode: household.householdCode,
          binCode: household.binCode,
          residentName: household.residentName,
          address: household.address,
          zone: household.zone,
          wasteStream: household.wasteStream,
        },
        hasActivePickup: activePickup !== null,
        activePickupStatus: activePickup?.status ?? null,
        activePickupCode: activePickup?.request_code ?? null,
      };
    },

    createPickupFromQr(
      qrToken: string,
      input: CreatePickupInput,
    ): { pickup: CitizenPickupSummary; trackingToken: string } {
      const household = repository.findHouseholdByQrToken(qrToken);
      if (!household) {
        throw new NotFoundError('Household QR code was not found');
      }

      const existingActive = repository.findActivePickupByHouseholdId(household.id);
      if (existingActive) {
        throw new ConflictError(
          `An active pickup request (${existingActive.request_code}) already exists for this household`,
          {
            requestCode: existingActive.request_code,
            status: existingActive.status,
          },
        );
      }

      const trackingToken = crypto.randomBytes(24).toString('hex');
      const requestCode = `PKP-${Date.now().toString(36).toUpperCase().slice(-5)}-${crypto
        .randomBytes(2)
        .toString('hex')
        .toUpperCase()}`;

      const row = repository.createPickupRequest({
        householdId: household.id,
        requestCode,
        wasteType: input.wasteType,
        notes: input.notes,
        trackingTokenHash: hashToken(trackingToken),
      });

      return {
        pickup: mapCitizenPickup(row),
        trackingToken,
      };
    },

    getCitizenPickupStatus(pickupId: number, trackingToken: string | undefined): CitizenPickupSummary {
      const row = repository.findPickupRawById(pickupId);
      if (!row) {
        throw new NotFoundError('Pickup request not found');
      }
      assertTrackingToken(row.tracking_token_hash, trackingToken);
      return mapCitizenPickup(row);
    },

    updateCitizenLocation(
      pickupId: number,
      trackingToken: string | undefined,
      input: UpdateLocationInput,
    ): CitizenPickupSummary {
      const row = repository.findPickupRawById(pickupId);
      if (!row) {
        throw new NotFoundError('Pickup request not found');
      }
      assertTrackingToken(row.tracking_token_hash, trackingToken);

      if (row.status === 'completed' || row.status === 'cancelled') {
        throw new ConflictError(
          `Location sharing is closed because this pickup request is ${row.status}`,
        );
      }

      const updated = repository.recordPickupLocation({
        pickupId,
        latitude: input.latitude,
        longitude: input.longitude,
        accuracyMeters: input.accuracyMeters,
        recordedAt: new Date().toISOString(),
      });

      return mapCitizenPickup(updated);
    },

    stopCitizenLocation(pickupId: number, trackingToken: string | undefined): CitizenPickupSummary {
      const row = repository.findPickupRawById(pickupId);
      if (!row) {
        throw new NotFoundError('Pickup request not found');
      }
      assertTrackingToken(row.tracking_token_hash, trackingToken);

      const updated = repository.stopPickupLocation(pickupId, new Date().toISOString());
      return mapCitizenPickup(updated);
    },

    listHouseholds(): HouseholdRecord[] {
      return repository.listHouseholds();
    },

    createHousehold(input: CreateHouseholdInput): HouseholdRecord {
      const qrToken = crypto.randomBytes(16).toString('hex');
      try {
        return repository.createHousehold(input, qrToken);
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          throw new ConflictError('A household with this Household ID or Bin ID already exists');
        }
        throw err;
      }
    },

    listWorkers(): WorkerRecord[] {
      return repository.listWorkers();
    },

    listPickups(statusFilter?: PickupStatus): AdminPickupRecord[] {
      return repository.listPickups(statusFilter);
    },

    getAdminPickupDetail(pickupId: number): AdminPickupDetail {
      const pickup = repository.getAdminPickupById(pickupId);
      if (!pickup) {
        throw new NotFoundError('Pickup request not found');
      }
      const locationHistory = repository.getPickupLocationHistory(pickupId, 50);
      return { ...pickup, locationHistory };
    },

    assignWorker(pickupId: number, workerId: number): AdminPickupRecord {
      const existing = repository.findPickupRawById(pickupId);
      if (!existing) {
        throw new NotFoundError('Pickup request not found');
      }
      if (existing.status === 'completed' || existing.status === 'cancelled') {
        throw new ConflictError(`Cannot assign a worker to a ${existing.status} pickup request`);
      }

      const worker = repository.findWorkerById(workerId);
      if (!worker) {
        throw new BadRequestError('Selected worker was not found or is inactive');
      }

      return repository.assignWorker(pickupId, workerId, new Date().toISOString());
    },

    updatePickupStatus(pickupId: number, nextStatus: PickupStatus): AdminPickupRecord {
      const existing = repository.findPickupRawById(pickupId);
      if (!existing) {
        throw new NotFoundError('Pickup request not found');
      }

      if (existing.status === 'completed' && nextStatus !== 'completed') {
        throw new ConflictError('Completed pickup requests cannot be reopened');
      }
      if (existing.status === 'cancelled' && nextStatus !== 'cancelled') {
        throw new ConflictError('Cancelled pickup requests cannot be reopened');
      }

      return repository.updatePickupStatus(pickupId, nextStatus, new Date().toISOString());
    },
  };
}

export type CollectionsService = ReturnType<typeof createCollectionsService>;
