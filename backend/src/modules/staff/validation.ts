import { BadRequestError } from '../../common/errors.js';
import {
  WORK_STATUSES,
  type CreateAdminInput,
  type CreateStaffInput,
  type CreateSupervisorInput,
  type ListFilterQuery,
  type UpdateAdminInput,
  type UpdateDepartmentInput,
  type UpdateStaffInput,
  type UpdateSupervisorInput,
  type WorkStatus,
} from './types.js';

const CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{2,31}$/;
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
  if (trimmed === '') {
    return null;
  }
  if (trimmed.length > maxLen) {
    throw new BadRequestError(`${key} must be ${maxLen} characters or fewer`);
  }
  return trimmed;
}

function parseCode(obj: Record<string, unknown>, key: string): string {
  const code = parseRequiredString(obj, key, 3, 32).toUpperCase();
  if (!CODE_PATTERN.test(code)) {
    throw new BadRequestError(
      `${key} may contain only letters, numbers, hyphens, and underscores (3-32 chars)`,
    );
  }
  return code;
}

function parseEmail(raw: unknown, key = 'email'): string {
  if (typeof raw !== 'string') {
    throw new BadRequestError(`${key} must be a string`);
  }
  const normalized = raw.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized) || normalized.length > 160) {
    throw new BadRequestError(`${key} must be a valid email address`);
  }
  return normalized;
}

function parseOptionalEmail(obj: Record<string, unknown>, key: string): string | null {
  const val = parseOptionalString(obj, key, 160);
  if (val === null) return null;
  const normalized = val.toLowerCase();
  if (!EMAIL_PATTERN.test(normalized)) {
    throw new BadRequestError(`${key} must be a valid email address`);
  }
  return normalized;
}

function parsePhone(raw: unknown, key = 'contactNumber'): string {
  if (typeof raw !== 'string') {
    throw new BadRequestError(`${key} must be a string`);
  }
  const trimmed = raw.trim();
  if (!PHONE_PATTERN.test(trimmed)) {
    throw new BadRequestError(`${key} must be a valid contact number (7-20 digits/symbols)`);
  }
  return trimmed;
}

function parseOptionalPhone(obj: Record<string, unknown>, key: string): string | null {
  const val = parseOptionalString(obj, key, 20);
  if (val === null) return null;
  if (!PHONE_PATTERN.test(val)) {
    throw new BadRequestError(`${key} must be a valid contact number (7-20 digits/symbols)`);
  }
  return val;
}

function parseWorkStatus(raw: unknown, key = 'status'): WorkStatus {
  if (typeof raw !== 'string' || !(WORK_STATUSES as readonly string[]).includes(raw)) {
    throw new BadRequestError(`${key} must be one of [${WORK_STATUSES.join(', ')}]`);
  }
  return raw as WorkStatus;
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

function parseBodyPositiveId(raw: unknown, key: string): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw <= 0) {
    throw new BadRequestError(`${key} must be a positive integer`);
  }
  return raw;
}

function parseBodyOptionalId(raw: unknown, key: string): number | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  return parseBodyPositiveId(raw, key);
}

export function parseUpdateDepartmentInput(body: unknown): UpdateDepartmentInput {
  const obj = assertRecord(body);
  return {
    departmentName: parseRequiredString(obj, 'departmentName', 3, 120),
    councilName: parseRequiredString(obj, 'councilName', 3, 120),
    contactPhone: parsePhone(obj.contactPhone, 'contactPhone'),
    contactEmail: parseEmail(obj.contactEmail, 'contactEmail'),
    officeAddress: parseRequiredString(obj, 'officeAddress', 4, 220),
  };
}

export function parseCreateAdminInput(body: unknown): CreateAdminInput {
  const obj = assertRecord(body);
  return {
    adminCode: parseCode(obj, 'adminCode'),
    adminName: parseRequiredString(obj, 'adminName', 2, 80),
    email: parseEmail(obj.email),
    contactNumber: parseOptionalPhone(obj, 'contactNumber'),
    roleTitle: parseRequiredString(obj, 'roleTitle', 2, 80),
    responsibilities: parseRequiredString(obj, 'responsibilities', 4, 300),
    status: obj.status === undefined ? 'Active' : parseWorkStatus(obj.status),
  };
}

export function parseUpdateAdminInput(body: unknown): UpdateAdminInput {
  const obj = assertRecord(body);
  const patch: UpdateAdminInput = {};

  if ('adminName' in obj && obj.adminName !== undefined) {
    patch.adminName = parseRequiredString(obj, 'adminName', 2, 80);
  }
  if ('email' in obj && obj.email !== undefined) {
    patch.email = parseEmail(obj.email);
  }
  if ('contactNumber' in obj) {
    patch.contactNumber = parseOptionalPhone(obj, 'contactNumber');
  }
  if ('roleTitle' in obj && obj.roleTitle !== undefined) {
    patch.roleTitle = parseRequiredString(obj, 'roleTitle', 2, 80);
  }
  if ('responsibilities' in obj && obj.responsibilities !== undefined) {
    patch.responsibilities = parseRequiredString(obj, 'responsibilities', 4, 300);
  }
  if ('status' in obj && obj.status !== undefined) {
    patch.status = parseWorkStatus(obj.status);
  }

  if (Object.keys(patch).length === 0) {
    throw new BadRequestError('Provide at least one admin field to update');
  }
  return patch;
}

export function parseCreateSupervisorInput(body: unknown): CreateSupervisorInput {
  const obj = assertRecord(body);
  return {
    supervisorCode: parseCode(obj, 'supervisorCode'),
    supervisorName: parseRequiredString(obj, 'supervisorName', 2, 80),
    contactNumber: parsePhone(obj.contactNumber, 'contactNumber'),
    email: parseOptionalEmail(obj, 'email'),
    wardId: parseBodyPositiveId(obj.wardId, 'wardId'),
    adminId: parseBodyOptionalId(obj.adminId, 'adminId'),
    status: obj.status === undefined ? 'Active' : parseWorkStatus(obj.status),
  };
}

export function parseUpdateSupervisorInput(body: unknown): UpdateSupervisorInput {
  const obj = assertRecord(body);
  const patch: UpdateSupervisorInput = {};

  if ('supervisorName' in obj && obj.supervisorName !== undefined) {
    patch.supervisorName = parseRequiredString(obj, 'supervisorName', 2, 80);
  }
  if ('contactNumber' in obj && obj.contactNumber !== undefined) {
    patch.contactNumber = parsePhone(obj.contactNumber, 'contactNumber');
  }
  if ('email' in obj) {
    patch.email = parseOptionalEmail(obj, 'email');
  }
  if ('wardId' in obj && obj.wardId !== undefined) {
    patch.wardId = parseBodyPositiveId(obj.wardId, 'wardId');
  }
  if ('adminId' in obj) {
    patch.adminId = parseBodyOptionalId(obj.adminId, 'adminId');
  }
  if ('status' in obj && obj.status !== undefined) {
    patch.status = parseWorkStatus(obj.status);
  }

  if (Object.keys(patch).length === 0) {
    throw new BadRequestError('Provide at least one supervisor field to update');
  }
  return patch;
}

export function parseCreateStaffInput(body: unknown): CreateStaffInput {
  const obj = assertRecord(body);
  return {
    staffCode: parseCode(obj, 'staffCode'),
    staffName: parseRequiredString(obj, 'staffName', 2, 80),
    contactNumber: parsePhone(obj.contactNumber, 'contactNumber'),
    wardId: parseBodyPositiveId(obj.wardId, 'wardId'),
    supervisorId: parseBodyOptionalId(obj.supervisorId, 'supervisorId'),
    assignedRole:
      obj.assignedRole === undefined || obj.assignedRole === ''
        ? 'Collection Worker'
        : parseRequiredString(obj, 'assignedRole', 2, 60),
    workStatus:
      obj.workStatus === undefined ? 'Active' : parseWorkStatus(obj.workStatus, 'workStatus'),
  };
}

export function parseUpdateStaffInput(body: unknown): UpdateStaffInput {
  const obj = assertRecord(body);
  const patch: UpdateStaffInput = {};

  if ('staffName' in obj && obj.staffName !== undefined) {
    patch.staffName = parseRequiredString(obj, 'staffName', 2, 80);
  }
  if ('contactNumber' in obj && obj.contactNumber !== undefined) {
    patch.contactNumber = parsePhone(obj.contactNumber, 'contactNumber');
  }
  if ('wardId' in obj && obj.wardId !== undefined) {
    patch.wardId = parseBodyPositiveId(obj.wardId, 'wardId');
  }
  if ('supervisorId' in obj) {
    patch.supervisorId = parseBodyOptionalId(obj.supervisorId, 'supervisorId');
  }
  if ('assignedRole' in obj && obj.assignedRole !== undefined) {
    patch.assignedRole = parseRequiredString(obj, 'assignedRole', 2, 60);
  }
  if ('workStatus' in obj && obj.workStatus !== undefined) {
    patch.workStatus = parseWorkStatus(obj.workStatus, 'workStatus');
  }

  if (Object.keys(patch).length === 0) {
    throw new BadRequestError('Provide at least one staff field to update');
  }
  return patch;
}

export function parseListFilterQuery(query: Record<string, unknown>): ListFilterQuery {
  const search =
    typeof query.search === 'string' && query.search.trim().length > 0
      ? query.search.trim().slice(0, 80)
      : undefined;

  const wardId =
    typeof query.wardId === 'string' && query.wardId.trim() !== '' && query.wardId !== 'all'
      ? parsePositiveId(query.wardId.trim(), 'wardId')
      : undefined;

  const status =
    typeof query.status === 'string' && query.status.trim() !== '' && query.status !== 'all'
      ? parseWorkStatus(query.status.trim())
      : undefined;

  return { search, wardId, status };
}
