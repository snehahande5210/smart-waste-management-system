import { BadRequestError } from '../../common/errors.js';
import {
  USER_ROLES,
  USER_STATUSES,
  type AdminCreateUserInput,
  type AdminUpdateUserInput,
  type ChangePasswordInput,
  type ListUsersQuery,
  type LoginInput,
  type RegisterInput,
  type UpdateProfileInput,
  type UserRole,
  type UserStatus,
} from './types.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_PATTERN = /^[+]?[0-9\s()-]{7,20}$/;

function assertRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new BadRequestError('Request body must be a JSON object');
  }
  return value as Record<string, unknown>;
}

function parseEmail(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new BadRequestError('email must be a string');
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 5 || normalized.length > 160 || !EMAIL_PATTERN.test(normalized)) {
    throw new BadRequestError('Please provide a valid email address');
  }
  return normalized;
}

function parseStrongPassword(raw: unknown, field = 'password'): string {
  if (typeof raw !== 'string') {
    throw new BadRequestError(`${field} must be a string`);
  }
  if (raw.length < 8 || raw.length > 128) {
    throw new BadRequestError(`${field} must be between 8 and 128 characters`);
  }
  if (!/[a-z]/.test(raw) || !/[A-Z]/.test(raw) || !/\d/.test(raw) || !/[^A-Za-z0-9]/.test(raw)) {
    throw new BadRequestError(
      `${field} must include uppercase, lowercase, number, and special character`,
    );
  }
  return raw;
}

function parseFullName(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new BadRequestError('fullName must be a string');
  }
  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > 80) {
    throw new BadRequestError('fullName must be between 2 and 80 characters');
  }
  return trimmed;
}

function parseOptionalPhone(raw: unknown): string | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new BadRequestError('phone must be a string');
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    return null;
  }
  if (!PHONE_PATTERN.test(trimmed)) {
    throw new BadRequestError('phone must be a valid phone number (7-20 digits/symbols)');
  }
  return trimmed;
}

function parseOptionalZone(raw: unknown): string | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new BadRequestError('zone must be a string');
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    return null;
  }
  if (trimmed.length < 2 || trimmed.length > 40) {
    throw new BadRequestError('zone must be between 2 and 40 characters');
  }
  return trimmed;
}

function parseRole(raw: unknown): UserRole {
  if (typeof raw !== 'string' || !(USER_ROLES as readonly string[]).includes(raw)) {
    throw new BadRequestError(`role must be one of [${USER_ROLES.join(', ')}]`);
  }
  return raw as UserRole;
}

function parseStatus(raw: unknown): UserStatus {
  if (typeof raw !== 'string' || !(USER_STATUSES as readonly string[]).includes(raw)) {
    throw new BadRequestError(`status must be one of [${USER_STATUSES.join(', ')}]`);
  }
  return raw as UserStatus;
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

export function parseRegisterInput(body: unknown): RegisterInput {
  const obj = assertRecord(body);
  return {
    email: parseEmail(obj.email),
    password: parseStrongPassword(obj.password, 'password'),
    fullName: parseFullName(obj.fullName),
    phone: parseOptionalPhone(obj.phone),
    zone: parseOptionalZone(obj.zone),
  };
}

export function parseLoginInput(body: unknown): LoginInput {
  const obj = assertRecord(body);
  if (typeof obj.password !== 'string' || obj.password.length === 0 || obj.password.length > 128) {
    throw new BadRequestError('password is required');
  }
  return {
    email: parseEmail(obj.email),
    password: obj.password,
  };
}

export function parseUpdateProfileInput(body: unknown): UpdateProfileInput {
  const obj = assertRecord(body);
  const patch: UpdateProfileInput = {};

  if ('fullName' in obj && obj.fullName !== undefined) {
    patch.fullName = parseFullName(obj.fullName);
  }
  if ('phone' in obj) {
    patch.phone = parseOptionalPhone(obj.phone);
  }
  if ('zone' in obj) {
    patch.zone = parseOptionalZone(obj.zone);
  }

  if (Object.keys(patch).length === 0) {
    throw new BadRequestError('Provide at least one field to update (fullName, phone, zone)');
  }
  return patch;
}

export function parseChangePasswordInput(body: unknown): ChangePasswordInput {
  const obj = assertRecord(body);
  if (typeof obj.currentPassword !== 'string' || obj.currentPassword.length === 0) {
    throw new BadRequestError('currentPassword is required');
  }
  const newPassword = parseStrongPassword(obj.newPassword, 'newPassword');
  if (obj.currentPassword === newPassword) {
    throw new BadRequestError('newPassword must be different from currentPassword');
  }
  return {
    currentPassword: obj.currentPassword,
    newPassword,
  };
}

export function parseAdminCreateUserInput(body: unknown): AdminCreateUserInput {
  const obj = assertRecord(body);
  return {
    email: parseEmail(obj.email),
    password: parseStrongPassword(obj.password, 'password'),
    fullName: parseFullName(obj.fullName),
    phone: parseOptionalPhone(obj.phone),
    role: obj.role === undefined ? 'citizen' : parseRole(obj.role),
    zone: parseOptionalZone(obj.zone),
    status: obj.status === undefined ? 'active' : parseStatus(obj.status),
  };
}

export function parseAdminUpdateUserInput(body: unknown): AdminUpdateUserInput {
  const obj = assertRecord(body);
  const patch: AdminUpdateUserInput = {};

  if ('fullName' in obj && obj.fullName !== undefined) {
    patch.fullName = parseFullName(obj.fullName);
  }
  if ('phone' in obj) {
    patch.phone = parseOptionalPhone(obj.phone);
  }
  if ('zone' in obj) {
    patch.zone = parseOptionalZone(obj.zone);
  }
  if ('role' in obj && obj.role !== undefined) {
    patch.role = parseRole(obj.role);
  }
  if ('status' in obj && obj.status !== undefined) {
    patch.status = parseStatus(obj.status);
  }

  if (Object.keys(patch).length === 0) {
    throw new BadRequestError('Provide at least one field to update');
  }
  return patch;
}

export function parseAdminResetPasswordInput(body: unknown): { newPassword: string } {
  const obj = assertRecord(body);
  return {
    newPassword: parseStrongPassword(obj.newPassword, 'newPassword'),
  };
}

export function parseListUsersQuery(query: Record<string, unknown>): ListUsersQuery {
  let page = 1;
  if (typeof query.page === 'string' && query.page.trim() !== '') {
    if (!/^\d+$/.test(query.page.trim())) {
      throw new BadRequestError('page must be a positive integer');
    }
    page = Math.max(1, Number.parseInt(query.page.trim(), 10));
  }

  let limit = 20;
  if (typeof query.limit === 'string' && query.limit.trim() !== '') {
    if (!/^\d+$/.test(query.limit.trim())) {
      throw new BadRequestError('limit must be an integer between 1 and 100');
    }
    limit = Math.min(100, Math.max(1, Number.parseInt(query.limit.trim(), 10)));
  }

  const search =
    typeof query.search === 'string' && query.search.trim().length > 0
      ? query.search.trim().slice(0, 80)
      : undefined;

  const role =
    typeof query.role === 'string' && query.role.trim() !== '' && query.role !== 'all'
      ? parseRole(query.role.trim())
      : undefined;

  const status =
    typeof query.status === 'string' && query.status.trim() !== '' && query.status !== 'all'
      ? parseStatus(query.status.trim())
      : undefined;

  return { search, role, status, page, limit };
}
