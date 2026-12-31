import { BadRequestError } from '../../common/errors.js';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_CHANNELS,
  COMPLAINT_SEVERITIES,
  COMPLAINT_STATUSES,
  type ComplaintCategory,
  type ComplaintChannel,
  type ComplaintSeverity,
  type ComplaintStatus,
  type CreateComplaintInput,
  type ListComplaintsQuery,
  type TriageComplaintInput,
} from './types.js';

const TICKET_PATTERN = /^CMP-[A-Z0-9-]{3,24}$/;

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

function parseCategory(raw: unknown): ComplaintCategory {
  if (typeof raw !== 'string' || !(COMPLAINT_CATEGORIES as readonly string[]).includes(raw)) {
    throw new BadRequestError(`category must be one of [${COMPLAINT_CATEGORIES.join(', ')}]`);
  }
  return raw as ComplaintCategory;
}

function parseSeverity(raw: unknown): ComplaintSeverity {
  if (typeof raw !== 'string' || !(COMPLAINT_SEVERITIES as readonly string[]).includes(raw)) {
    throw new BadRequestError(`severity must be one of [${COMPLAINT_SEVERITIES.join(', ')}]`);
  }
  return raw as ComplaintSeverity;
}

function parseStatus(raw: unknown): ComplaintStatus {
  if (typeof raw !== 'string' || !(COMPLAINT_STATUSES as readonly string[]).includes(raw)) {
    throw new BadRequestError(`status must be one of [${COMPLAINT_STATUSES.join(', ')}]`);
  }
  return raw as ComplaintStatus;
}

function parseChannel(raw: unknown): ComplaintChannel {
  if (typeof raw !== 'string' || !(COMPLAINT_CHANNELS as readonly string[]).includes(raw)) {
    throw new BadRequestError(`reportedVia must be one of [${COMPLAINT_CHANNELS.join(', ')}]`);
  }
  return raw as ComplaintChannel;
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

export function parseTicketNo(raw: string | undefined): string {
  const normalized = (raw ?? '').trim().toUpperCase();
  if (!TICKET_PATTERN.test(normalized)) {
    throw new BadRequestError('Invalid ticket number format (expected CMP-...)');
  }
  return normalized;
}

export function parseCreateComplaintInput(body: unknown): CreateComplaintInput {
  const obj = assertRecord(body);
  const category = parseCategory(obj.category);
  const severity =
    obj.severity === undefined || obj.severity === ''
      ? category === 'Overflowing Bin' || category === 'Illegal Dumping'
        ? 'High'
        : 'Medium'
      : parseSeverity(obj.severity);

  const location = parseRequiredString(obj, 'location', 3, 160);
  const zone = parseOptionalString(obj, 'zone', 40) ?? 'Zone A';
  const summary = parseRequiredString(obj, 'summary', 5, 500);
  const binCodeRaw = parseOptionalString(obj, 'binCode', 32);
  const binCode = binCodeRaw ? binCodeRaw.toUpperCase() : null;
  const reportedVia =
    obj.reportedVia === undefined || obj.reportedVia === ''
      ? 'Citizen Portal'
      : parseChannel(obj.reportedVia);
  const reporterContact = parseOptionalString(obj, 'reporterContact', 120);

  return {
    category,
    severity,
    location,
    zone,
    summary,
    binCode,
    reportedVia,
    reporterContact,
  };
}

export function parseListComplaintsQuery(query: Record<string, unknown>): ListComplaintsQuery {
  const search =
    typeof query.search === 'string' && query.search.trim().length > 0
      ? query.search.trim().slice(0, 80)
      : undefined;

  const status =
    typeof query.status === 'string' && query.status.trim() !== '' && query.status !== 'All'
      ? parseStatus(query.status.trim())
      : undefined;

  const severity =
    typeof query.severity === 'string' && query.severity.trim() !== '' && query.severity !== 'All'
      ? parseSeverity(query.severity.trim())
      : undefined;

  const category =
    typeof query.category === 'string' && query.category.trim() !== '' && query.category !== 'All'
      ? parseCategory(query.category.trim())
      : undefined;

  const zone =
    typeof query.zone === 'string' && query.zone.trim() !== '' && query.zone !== 'All'
      ? query.zone.trim().slice(0, 40)
      : undefined;

  const binId =
    typeof query.binId === 'string' && query.binId.trim() !== ''
      ? parsePositiveId(query.binId.trim(), 'binId')
      : undefined;

  return { search, status, severity, category, zone, binId };
}

export function parseTriageComplaintInput(body: unknown): TriageComplaintInput {
  const obj = assertRecord(body);
  const patch: TriageComplaintInput = {};

  if ('status' in obj && obj.status !== undefined) {
    patch.status = parseStatus(obj.status);
  }
  if ('severity' in obj && obj.severity !== undefined) {
    patch.severity = parseSeverity(obj.severity);
  }
  if ('resolutionNote' in obj) {
    patch.resolutionNote = parseOptionalString(obj, 'resolutionNote', 400);
  }

  if (Object.keys(patch).length === 0) {
    throw new BadRequestError('Provide status, severity, or resolutionNote to update');
  }
  return patch;
}

export function parseAssignStaffInput(body: unknown): { userId: number } {
  const obj = assertRecord(body);
  if (typeof obj.userId !== 'number' || !Number.isInteger(obj.userId) || obj.userId <= 0) {
    throw new BadRequestError('userId must be a positive integer');
  }
  return { userId: obj.userId };
}

export function parseAddNoteInput(body: unknown): { message: string } {
  const obj = assertRecord(body);
  return {
    message: parseRequiredString(obj, 'message', 2, 400),
  };
}
