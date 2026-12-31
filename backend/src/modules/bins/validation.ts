import { BadRequestError } from '../../common/errors.js';
import {
  ALERT_STATUSES,
  BIN_STATUSES,
  BIN_STREAMS,
  type BinAlertStatus,
  type BinStatus,
  type BinStream,
  type CreateBinInput,
  type IngestTelemetryInput,
  type ListBinsQuery,
  type UpdateBinInput,
} from './types.js';

const BIN_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{2,31}$/;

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

function parseOptionalCoord(
  raw: unknown,
  key: string,
  min: number,
  max: number,
): number | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < min || raw > max) {
    throw new BadRequestError(`${key} must be a valid number between ${min} and ${max}`);
  }
  return Number(raw.toFixed(6));
}

function parseStream(raw: unknown): BinStream {
  if (typeof raw !== 'string' || !(BIN_STREAMS as readonly string[]).includes(raw)) {
    throw new BadRequestError(`stream must be one of [${BIN_STREAMS.join(', ')}]`);
  }
  return raw as BinStream;
}

function parseStatus(raw: unknown): BinStatus {
  if (typeof raw !== 'string' || !(BIN_STATUSES as readonly string[]).includes(raw)) {
    throw new BadRequestError(`status must be one of [${BIN_STATUSES.join(', ')}]`);
  }
  return raw as BinStatus;
}

export function parseAlertStatus(raw: unknown): BinAlertStatus {
  if (typeof raw !== 'string' || !(ALERT_STATUSES as readonly string[]).includes(raw)) {
    throw new BadRequestError(`status must be one of [${ALERT_STATUSES.join(', ')}]`);
  }
  return raw as BinAlertStatus;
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

export function parseListBinsQuery(query: Record<string, unknown>): ListBinsQuery {
  const search =
    typeof query.search === 'string' && query.search.trim().length > 0
      ? query.search.trim().slice(0, 80)
      : undefined;

  const status =
    typeof query.status === 'string' && query.status.trim() !== '' && query.status !== 'All'
      ? parseStatus(query.status.trim())
      : undefined;

  const zone =
    typeof query.zone === 'string' && query.zone.trim() !== '' && query.zone !== 'All'
      ? query.zone.trim().slice(0, 40)
      : undefined;

  const stream =
    typeof query.stream === 'string' && query.stream.trim() !== '' && query.stream !== 'All'
      ? parseStream(query.stream.trim())
      : undefined;

  return { search, status, zone, stream };
}

export function parseCreateBinInput(body: unknown): CreateBinInput {
  const obj = assertRecord(body);
  const binCode = parseRequiredString(obj, 'binCode', 3, 32).toUpperCase();
  if (!BIN_CODE_PATTERN.test(binCode)) {
    throw new BadRequestError(
      'binCode may contain only letters, numbers, hyphens, and underscores (3-32 chars)',
    );
  }

  const location = parseRequiredString(obj, 'location', 3, 140);
  const zone = parseRequiredString(obj, 'zone', 2, 40);
  const stream = obj.stream === undefined ? 'Mixed' : parseStream(obj.stream);

  let capacityLiters = 240;
  if (obj.capacityLiters !== undefined) {
    if (
      typeof obj.capacityLiters !== 'number' ||
      !Number.isInteger(obj.capacityLiters) ||
      obj.capacityLiters < 20 ||
      obj.capacityLiters > 10_000
    ) {
      throw new BadRequestError('capacityLiters must be an integer between 20 and 10000');
    }
    capacityLiters = obj.capacityLiters;
  }

  const latitude = parseOptionalCoord(obj.latitude, 'latitude', -90, 90);
  const longitude = parseOptionalCoord(obj.longitude, 'longitude', -180, 180);

  return { binCode, location, zone, stream, capacityLiters, latitude, longitude };
}

export function parseUpdateBinInput(body: unknown): UpdateBinInput {
  const obj = assertRecord(body);
  const patch: UpdateBinInput = {};

  if ('location' in obj && obj.location !== undefined) {
    patch.location = parseRequiredString(obj, 'location', 3, 140);
  }
  if ('zone' in obj && obj.zone !== undefined) {
    patch.zone = parseRequiredString(obj, 'zone', 2, 40);
  }
  if ('stream' in obj && obj.stream !== undefined) {
    patch.stream = parseStream(obj.stream);
  }
  if ('capacityLiters' in obj && obj.capacityLiters !== undefined) {
    if (
      typeof obj.capacityLiters !== 'number' ||
      !Number.isInteger(obj.capacityLiters) ||
      obj.capacityLiters < 20 ||
      obj.capacityLiters > 10_000
    ) {
      throw new BadRequestError('capacityLiters must be an integer between 20 and 10000');
    }
    patch.capacityLiters = obj.capacityLiters;
  }
  if ('latitude' in obj) {
    patch.latitude = parseOptionalCoord(obj.latitude, 'latitude', -90, 90);
  }
  if ('longitude' in obj) {
    patch.longitude = parseOptionalCoord(obj.longitude, 'longitude', -180, 180);
  }
  if ('maintenanceMode' in obj && obj.maintenanceMode !== undefined) {
    if (typeof obj.maintenanceMode !== 'boolean') {
      throw new BadRequestError('maintenanceMode must be a boolean');
    }
    patch.maintenanceMode = obj.maintenanceMode;
  }

  if (Object.keys(patch).length === 0) {
    throw new BadRequestError('Provide at least one field to update');
  }

  return patch;
}

export function parseIngestTelemetryInput(body: unknown): IngestTelemetryInput {
  const obj = assertRecord(body);

  const fillPercent = obj.fillPercent;
  if (
    typeof fillPercent !== 'number' ||
    !Number.isFinite(fillPercent) ||
    fillPercent < 0 ||
    fillPercent > 100
  ) {
    throw new BadRequestError('fillPercent must be a number between 0 and 100');
  }

  const batteryPercent = obj.batteryPercent;
  if (
    typeof batteryPercent !== 'number' ||
    !Number.isFinite(batteryPercent) ||
    batteryPercent < 0 ||
    batteryPercent > 100
  ) {
    throw new BadRequestError('batteryPercent must be a number between 0 and 100');
  }

  let temperatureC: number | null = null;
  if (obj.temperatureC !== undefined && obj.temperatureC !== null) {
    if (
      typeof obj.temperatureC !== 'number' ||
      !Number.isFinite(obj.temperatureC) ||
      obj.temperatureC < -20 ||
      obj.temperatureC > 100
    ) {
      throw new BadRequestError('temperatureC must be a number between -20 and 100');
    }
    temperatureC = Number(obj.temperatureC.toFixed(1));
  }

  const online = obj.online === undefined ? true : Boolean(obj.online);

  return {
    fillPercent: Number(fillPercent.toFixed(1)),
    batteryPercent: Number(batteryPercent.toFixed(1)),
    temperatureC,
    online,
  };
}
