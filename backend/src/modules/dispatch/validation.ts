import { BadRequestError } from '../../common/errors.js';
import {
  DISPATCH_ROUTE_STATUSES,
  type DispatchRouteStatus,
  type AddStopInput,
  type CreateRouteInput,
  type ListRoutesQuery,
  type UpdateRouteInput,
} from './types.js';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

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
): string | undefined {
  const raw = obj[key];
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (typeof raw !== 'string') {
    throw new BadRequestError(`${key} must be a string`);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  if (trimmed.length > maxLen) {
    throw new BadRequestError(`${key} must be ${maxLen} characters or fewer`);
  }
  return trimmed;
}

function parseIdArray(raw: unknown, key: string): number[] {
  if (raw === undefined || raw === null) {
    return [];
  }
  if (!Array.isArray(raw) || raw.length > 50) {
    throw new BadRequestError(`${key} must be an array of at most 50 ids`);
  }
  return raw.map((value) => {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
      throw new BadRequestError(`${key} entries must be positive integers`);
    }
    return value;
  });
}

function parseWorkerId(obj: Record<string, unknown>): number | null {
  const raw = obj.workerId;
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw <= 0) {
    throw new BadRequestError('workerId must be a positive integer');
  }
  return raw;
}

function parseScheduledDate(obj: Record<string, unknown>): string {
  const raw = obj.scheduledDate;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return new Date().toISOString().slice(0, 10);
  }
  if (typeof raw !== 'string' || !DATE_PATTERN.test(raw.trim())) {
    throw new BadRequestError('scheduledDate must be an ISO date (YYYY-MM-DD)');
  }
  const trimmed = raw.trim();
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestError('scheduledDate is not a valid calendar date');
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

export function parseListRoutesQuery(query: Record<string, unknown>): ListRoutesQuery {
  const search =
    typeof query.search === 'string' && query.search.trim().length > 0
      ? query.search.trim().slice(0, 80)
      : undefined;
  const status =
    typeof query.status === 'string' &&
    query.status.trim() !== '' &&
    query.status.trim() !== 'All' &&
    (DISPATCH_ROUTE_STATUSES as readonly string[]).includes(query.status.trim())
      ? (query.status.trim() as DispatchRouteStatus)
      : undefined;
  const zone =
    typeof query.zone === 'string' && query.zone.trim() !== '' && query.zone.trim() !== 'All'
      ? query.zone.trim().slice(0, 40)
      : undefined;
  return { search, status, zone };
}

export function parseCreateRouteInput(body: unknown): CreateRouteInput {
  const obj = assertRecord(body);
  const routeCodeRaw = parseOptionalString(obj, 'routeCode', 40);
  const zone = parseRequiredString(obj, 'zone', 2, 40);
  const vehicleCode = parseRequiredString(obj, 'vehicleCode', 3, 40);
  const driverName = parseRequiredString(obj, 'driverName', 2, 80);
  const binIds = parseIdArray(obj.binIds, 'binIds');
  const householdIds = parseIdArray(obj.householdIds, 'householdIds');

  if (binIds.length + householdIds.length > 50) {
    throw new BadRequestError('A route cannot exceed 50 initial stops');
  }

  return {
    routeCode: routeCodeRaw ? routeCodeRaw.toUpperCase() : null,
    zone,
    vehicleCode: vehicleCode.toUpperCase(),
    driverName,
    workerId: parseWorkerId(obj),
    scheduledDate: parseScheduledDate(obj),
    binIds,
    householdIds,
  };
}

export function parseUpdateRouteInput(body: unknown): UpdateRouteInput {
  const obj = assertRecord(body);
  const patch: UpdateRouteInput = {};
  const zone = parseOptionalString(obj, 'zone', 40);
  if (zone) patch.zone = zone;
  const vehicleCode = parseOptionalString(obj, 'vehicleCode', 40);
  if (vehicleCode) patch.vehicleCode = vehicleCode.toUpperCase();
  const driverName = parseOptionalString(obj, 'driverName', 80);
  if (driverName) patch.driverName = driverName;
  if ('workerId' in obj) {
    patch.workerId = parseWorkerId(obj);
  }
  const scheduledDate = parseOptionalString(obj, 'scheduledDate', 10);
  if (scheduledDate) {
    if (!DATE_PATTERN.test(scheduledDate)) {
      throw new BadRequestError('scheduledDate must be an ISO date (YYYY-MM-DD)');
    }
    patch.scheduledDate = scheduledDate;
  }
  if (Object.keys(patch).length === 0) {
    throw new BadRequestError('Provide zone, vehicleCode, driverName, workerId, or scheduledDate to update');
  }
  return patch;
}

export function parseAddStopInput(body: unknown): AddStopInput {
  const obj = assertRecord(body);
  const binId = obj.binId;
  const householdId = obj.householdId;

  const hasBin = binId !== undefined && binId !== null;
  const hasHousehold = householdId !== undefined && householdId !== null;

  if (hasBin === hasHousehold) {
    throw new BadRequestError('Provide exactly one of binId or householdId');
  }

  const parsedBin = hasBin ? binId : null;
  const parsedHousehold = hasHousehold ? householdId : null;

  for (const value of [parsedBin, parsedHousehold]) {
    if (value !== null && (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0)) {
      throw new BadRequestError('binId and householdId must be positive integers');
    }
  }

  return { binId: parsedBin as number | null, householdId: parsedHousehold as number | null };
}
