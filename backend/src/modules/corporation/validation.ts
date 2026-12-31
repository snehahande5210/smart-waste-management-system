import { BadRequestError } from '../../common/errors.js';
import type { PickupStatus } from '../collections/types.js';
import type { UpdateCorporationInput } from './types.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_PATTERN = /^[+]?[0-9\s()-]{7,20}$/;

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
  const num = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(num) || num <= 0) {
    throw new BadRequestError(`Invalid ${label}: expected a positive integer`);
  }
  return num;
}

export function parseUpdateCorporationInput(body: unknown): UpdateCorporationInput {
  const obj = assertRecord(body);
  const contactPhone = parseRequiredString(obj, 'contactPhone', 7, 20);
  if (!PHONE_PATTERN.test(contactPhone)) {
    throw new BadRequestError('contactPhone must be a valid phone number');
  }
  const contactEmail = parseRequiredString(obj, 'contactEmail', 5, 160).toLowerCase();
  if (!EMAIL_PATTERN.test(contactEmail)) {
    throw new BadRequestError('contactEmail must be a valid email address');
  }

  return {
    corporationName: parseRequiredString(obj, 'corporationName', 3, 140),
    authorityHeadName: parseRequiredString(obj, 'authorityHeadName', 2, 100),
    authorityHeadTitle: parseRequiredString(obj, 'authorityHeadTitle', 2, 100),
    contactPhone,
    contactEmail,
    headquartersAddress: parseRequiredString(obj, 'headquartersAddress', 4, 220),
  };
}

export function parseAssignWardInput(body: unknown): { wardId: number } {
  const obj = assertRecord(body);
  if (typeof obj.wardId !== 'number' || !Number.isInteger(obj.wardId) || obj.wardId <= 0) {
    throw new BadRequestError('wardId must be a positive integer');
  }
  return { wardId: obj.wardId };
}

export function parseLinkWorkerInput(body: unknown): { workerId: number } {
  const obj = assertRecord(body);
  if (typeof obj.workerId !== 'number' || !Number.isInteger(obj.workerId) || obj.workerId <= 0) {
    throw new BadRequestError('workerId must be a positive integer');
  }
  return { workerId: obj.workerId };
}

export function parseAssignTaskInput(body: unknown): { pickupId: number; workerId: number } {
  const obj = assertRecord(body);
  if (typeof obj.pickupId !== 'number' || !Number.isInteger(obj.pickupId) || obj.pickupId <= 0) {
    throw new BadRequestError('pickupId must be a positive integer');
  }
  if (typeof obj.workerId !== 'number' || !Number.isInteger(obj.workerId) || obj.workerId <= 0) {
    throw new BadRequestError('workerId must be a positive integer');
  }
  return { pickupId: obj.pickupId, workerId: obj.workerId };
}

export function parseTaskStatusInput(body: unknown): { status: Extract<PickupStatus, 'accepted' | 'completed' | 'cancelled'> } {
  const obj = assertRecord(body);
  const raw = obj.status;
  if (raw !== 'accepted' && raw !== 'completed' && raw !== 'cancelled') {
    throw new BadRequestError('status must be one of [accepted, completed, cancelled]');
  }
  return { status: raw };
}
