import { BadRequestError } from '../../common/errors.js';
import {
  RECYCLING_BATCH_STATUSES,
  RECYCLING_MATERIALS,
  type CreateBatchInput,
  type ListBatchesQuery,
  type RecyclingBatchStatus,
  type RecyclingMaterial,
  type UpdateBatchInput,
  type VerifyBatchInput,
} from './types.js';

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

function parseOptionalString(
  obj: Record<string, unknown>,
  key: string,
  maxLen: number,
): string | null {
  const raw = obj[key];
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new BadRequestError(`${key} must be a string`);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > maxLen) {
    throw new BadRequestError(`${key} must be ${maxLen} characters or fewer`);
  }
  return trimmed;
}

function parseWeightKg(raw: unknown, { required }: { required: boolean }): number {
  if (raw === undefined || raw === null) {
    if (required) {
      throw new BadRequestError('weightKg must be a positive number');
    }
    return Number.NaN;
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0 || raw > 100_000) {
    throw new BadRequestError('weightKg must be a positive number up to 100000 kg');
  }
  return Math.round(raw * 100) / 100;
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

export function parseMaterial(raw: unknown): RecyclingMaterial {
  if (typeof raw !== 'string' || !(RECYCLING_MATERIALS as readonly string[]).includes(raw)) {
    throw new BadRequestError(`material must be one of [${RECYCLING_MATERIALS.join(', ')}]`);
  }
  return raw as RecyclingMaterial;
}

export function parseListBatchesQuery(query: Record<string, unknown>): ListBatchesQuery {
  const search =
    typeof query.search === 'string' && query.search.trim().length > 0
      ? query.search.trim().slice(0, 80)
      : undefined;
  const status =
    typeof query.status === 'string' &&
    query.status.trim() !== '' &&
    query.status.trim() !== 'All' &&
    (RECYCLING_BATCH_STATUSES as readonly string[]).includes(query.status.trim())
      ? (query.status.trim() as RecyclingBatchStatus)
      : undefined;
  const material =
    typeof query.material === 'string' &&
    query.material.trim() !== '' &&
    query.material.trim() !== 'All' &&
    (RECYCLING_MATERIALS as readonly string[]).includes(query.material.trim())
      ? parseMaterial(query.material.trim())
      : undefined;
  return { search, status, material };
}

export function parseCreateBatchInput(body: unknown): CreateBatchInput {
  const obj = assertRecord(body);
  const material = parseMaterial(obj.material);
  const facility = parseRequiredString(obj, 'facility', 3, 120);
  const weightKg = parseWeightKg(obj.weightKg, { required: true });
  const notes = parseOptionalString(obj, 'notes', 400);
  return { material, facility, weightKg, notes };
}

export function parseUpdateBatchInput(body: unknown): UpdateBatchInput {
  const obj = assertRecord(body);
  const patch: UpdateBatchInput = {};
  const facility = parseOptionalString(obj, 'facility', 120);
  if (facility) patch.facility = facility;
  if ('weightKg' in obj) {
    patch.weightKg = parseWeightKg(obj.weightKg, { required: true });
  }
  if ('notes' in obj) {
    patch.notes = parseOptionalString(obj, 'notes', 400);
  }
  if (Object.keys(patch).length === 0) {
    throw new BadRequestError('Provide facility, weightKg, or notes to update');
  }
  return patch;
}

export function parseVerifyBatchInput(body: unknown): VerifyBatchInput {
  const obj = assertRecord(body);
  if (obj.weightKg === undefined || obj.weightKg === null) {
    return { weightKg: null };
  }
  return { weightKg: parseWeightKg(obj.weightKg, { required: true }) };
}
