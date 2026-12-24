import { BadRequestError } from '../../common/errors.js';
import {
  HOUSEHOLD_WASTE_STREAMS,
  PICKUP_STATUSES,
  PICKUP_WASTE_TYPES,
  type CreateHouseholdInput,
  type CreatePickupInput,
  type HouseholdWasteStream,
  type PickupStatus,
  type PickupWasteType,
  type UpdateLocationInput,
} from './types.js';

const CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{2,31}$/;
const QR_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

function assertRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new BadRequestError('Request body must be a JSON object');
  }
  return value as Record<string, unknown>;
}

function parseRequiredString(
  obj: Record<string, unknown>,
  key: string,
  minLen: number,
  maxLen: number,
): string {
  const raw = obj[key];
  if (typeof raw !== 'string') {
    throw new BadRequestError(`${key} must be a string`);
  }
  const trimmed = raw.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    throw new BadRequestError(`${key} must be between ${minLen} and ${maxLen} characters`);
  }
  return trimmed;
}

export function parsePositiveId(raw: string | undefined, label = 'id'): number {
  if (!raw || !/^\d+$/.test(raw)) {
    throw new BadRequestError(`Invalid ${label}: expected a positive integer`);
  }
  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new BadRequestError(`Invalid ${label}: expected a positive integer`);
  }
  return value;
}

export function parseQrToken(raw: string | undefined): string {
  if (!raw || !QR_TOKEN_PATTERN.test(raw.trim())) {
    throw new BadRequestError('Invalid QR token format');
  }
  return raw.trim();
}

export function parseAdminLoginInput(body: unknown): { accessKey: string } {
  const obj = assertRecord(body);
  return {
    accessKey: parseRequiredString(obj, 'accessKey', 1, 200),
  };
}

export function parseCreateHouseholdInput(body: unknown): CreateHouseholdInput {
  const obj = assertRecord(body);

  const householdCode = parseRequiredString(obj, 'householdCode', 3, 32).toUpperCase();
  if (!CODE_PATTERN.test(householdCode)) {
    throw new BadRequestError(
      'householdCode may contain only letters, numbers, hyphens, and underscores (3-32 chars)',
    );
  }

  const binCode = parseRequiredString(obj, 'binCode', 3, 32).toUpperCase();
  if (!CODE_PATTERN.test(binCode)) {
    throw new BadRequestError(
      'binCode may contain only letters, numbers, hyphens, and underscores (3-32 chars)',
    );
  }

  const residentName = parseRequiredString(obj, 'residentName', 2, 80);
  const address = parseRequiredString(obj, 'address', 4, 180);
  const zone = parseRequiredString(obj, 'zone', 2, 40);

  const rawStream = obj.wasteStream;
  const wasteStream: HouseholdWasteStream =
    rawStream === undefined || rawStream === ''
      ? 'Wet & Dry'
      : typeof rawStream === 'string' &&
          (HOUSEHOLD_WASTE_STREAMS as readonly string[]).includes(rawStream)
        ? (rawStream as HouseholdWasteStream)
        : (() => {
            throw new BadRequestError(
              `wasteStream must be one of [${HOUSEHOLD_WASTE_STREAMS.join(', ')}]`,
            );
          })();

  return { householdCode, binCode, residentName, address, zone, wasteStream };
}

export function parseCreatePickupInput(body: unknown): CreatePickupInput {
  const obj = body === undefined ? {} : assertRecord(body);

  const rawType = obj.wasteType;
  const wasteType: PickupWasteType =
    rawType === undefined || rawType === ''
      ? 'Wet & Dry'
      : typeof rawType === 'string' && (PICKUP_WASTE_TYPES as readonly string[]).includes(rawType)
        ? (rawType as PickupWasteType)
        : (() => {
            throw new BadRequestError(
              `wasteType must be one of [${PICKUP_WASTE_TYPES.join(', ')}]`,
            );
          })();

  let notes: string | null = null;
  if (obj.notes !== undefined && obj.notes !== null) {
    if (typeof obj.notes !== 'string') {
      throw new BadRequestError('notes must be a string');
    }
    const trimmed = obj.notes.trim();
    if (trimmed.length > 300) {
      throw new BadRequestError('notes must be 300 characters or fewer');
    }
    notes = trimmed.length > 0 ? trimmed : null;
  }

  return { wasteType, notes };
}

export function parseUpdateLocationInput(body: unknown): UpdateLocationInput {
  const obj = assertRecord(body);

  if (obj.consentGranted !== true) {
    throw new BadRequestError(
      'Explicit location consent (consentGranted: true) is required before sharing GPS coordinates',
    );
  }

  const lat = obj.latitude;
  const lng = obj.longitude;
  if (typeof lat !== 'number' || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new BadRequestError('latitude must be a valid number between -90 and 90');
  }
  if (typeof lng !== 'number' || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new BadRequestError('longitude must be a valid number between -180 and 180');
  }

  let accuracyMeters: number | null = null;
  if (obj.accuracyMeters !== undefined && obj.accuracyMeters !== null) {
    if (
      typeof obj.accuracyMeters !== 'number' ||
      !Number.isFinite(obj.accuracyMeters) ||
      obj.accuracyMeters < 0 ||
      obj.accuracyMeters > 100_000
    ) {
      throw new BadRequestError('accuracyMeters must be a non-negative number');
    }
    accuracyMeters = Number(obj.accuracyMeters.toFixed(1));
  }

  return {
    consentGranted: true,
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
    accuracyMeters,
  };
}

export function parseAssignWorkerInput(body: unknown): { workerId: number } {
  const obj = assertRecord(body);
  const workerId = obj.workerId;
  if (typeof workerId !== 'number' || !Number.isInteger(workerId) || workerId <= 0) {
    throw new BadRequestError('workerId must be a positive integer');
  }
  return { workerId };
}

export function parsePickupStatus(raw: unknown): PickupStatus {
  if (typeof raw !== 'string' || !(PICKUP_STATUSES as readonly string[]).includes(raw)) {
    throw new BadRequestError(`status must be one of [${PICKUP_STATUSES.join(', ')}]`);
  }
  return raw as PickupStatus;
}

export function parseStatusUpdateInput(body: unknown): { status: PickupStatus } {
  const obj = assertRecord(body);
  return { status: parsePickupStatus(obj.status) };
}
