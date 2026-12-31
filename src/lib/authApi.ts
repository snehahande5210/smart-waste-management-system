import { API_BASE_URL, API_PREFIX } from './api.ts';
import type {
  ApiEnvelope,
  AuthSessionResponse,
  AuthSessionSummary,
  AuthUser,
  CreateUserPayload,
  PaginatedUsersResult,
  UpdateUserAdminPayload,
  UserRole,
  UserStatus,
} from '../types/waste.ts';

const AUTH_BASE = `${API_BASE_URL}${API_PREFIX}/auth`;
const USERS_BASE = `${API_BASE_URL}${API_PREFIX}/users`;
const AUTH_TOKEN_KEY = 'sw_auth_token';

export class AuthApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'AuthApiError';
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  base: string,
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    token?: string | null;
    signal?: AbortSignal;
  },
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options?.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      method: options?.method ?? 'GET',
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options?.signal,
    });
  } catch (err) {
    throw new AuthApiError(
      0,
      'NETWORK_ERROR',
      err instanceof Error ? err.message : 'Unable to reach backend server',
    );
  }

  let payload: ApiEnvelope<T> | null = null;
  try {
    payload = (await response.json()) as ApiEnvelope<T>;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload || !payload.success) {
    const code = payload && !payload.success ? payload.error.code : 'REQUEST_FAILED';
    const message =
      payload && !payload.success
        ? payload.error.message
        : `Request failed with HTTP ${response.status}`;
    throw new AuthApiError(response.status, code, message);
  }

  return payload.data;
}

// ---- Token storage helpers ----

export function getStoredAuthToken(): string | null {
  try {
    return (
      window.sessionStorage.getItem(AUTH_TOKEN_KEY) ??
      window.localStorage.getItem(AUTH_TOKEN_KEY)
    );
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string | null, rememberMe = false): void {
  try {
    window.sessionStorage.removeItem(AUTH_TOKEN_KEY);
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
    if (token) {
      if (rememberMe) {
        window.localStorage.setItem(AUTH_TOKEN_KEY, token);
      } else {
        window.sessionStorage.setItem(AUTH_TOKEN_KEY, token);
      }
    }
  } catch {
    // Ignore storage unavailability
  }
}

// ---- /api/v1/auth ----

export function registerCitizen(payload: {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  zone?: string;
}): Promise<AuthSessionResponse> {
  return requestJson(AUTH_BASE, '/register', { method: 'POST', body: payload });
}

export function loginUser(payload: {
  email: string;
  password: string;
}): Promise<AuthSessionResponse> {
  return requestJson(AUTH_BASE, '/login', { method: 'POST', body: payload });
}

export function logoutUser(token: string): Promise<{ authenticated: false }> {
  return requestJson(AUTH_BASE, '/logout', { method: 'POST', token });
}

export function logoutAllDevices(
  token: string,
): Promise<{ authenticated: false; revokedSessions: number }> {
  return requestJson(AUTH_BASE, '/logout-all', { method: 'POST', token });
}

export function fetchCurrentUser(
  token: string,
  signal?: AbortSignal,
): Promise<{
  user: AuthUser;
  session: { id: number; expiresAt: string; activeCount: number };
}> {
  return requestJson(AUTH_BASE, '/me', { token, signal });
}

export function updateOwnProfile(
  token: string,
  patch: { fullName?: string; phone?: string | null; zone?: string | null },
): Promise<{ user: AuthUser }> {
  return requestJson(AUTH_BASE, '/me', { method: 'PATCH', token, body: patch });
}

export function changeOwnPassword(
  token: string,
  payload: { currentPassword: string; newPassword: string },
): Promise<{ revokedOtherSessions: number }> {
  return requestJson(AUTH_BASE, '/change-password', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function fetchOwnSessions(
  token: string,
  signal?: AbortSignal,
): Promise<{ sessions: AuthSessionSummary[] }> {
  return requestJson(AUTH_BASE, '/sessions', { token, signal });
}

export function revokeOwnSession(
  token: string,
  sessionId: number,
): Promise<{ revoked: true; sessionId: number }> {
  return requestJson(AUTH_BASE, `/sessions/${sessionId}`, { method: 'DELETE', token });
}

// ---- /api/v1/users (Admin only) ----

export function fetchUsers(
  token: string,
  params: {
    search?: string;
    role?: UserRole | 'all';
    status?: UserStatus | 'all';
    page?: number;
    limit?: number;
  },
  signal?: AbortSignal,
): Promise<PaginatedUsersResult> {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.role && params.role !== 'all') qs.set('role', params.role);
  if (params.status && params.status !== 'all') qs.set('status', params.status);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestJson(USERS_BASE, suffix, { token, signal });
}

export function createUserByAdmin(
  token: string,
  payload: CreateUserPayload,
): Promise<{ user: AuthUser }> {
  return requestJson(USERS_BASE, '', { method: 'POST', token, body: payload });
}

export function updateUserByAdmin(
  token: string,
  userId: number,
  patch: UpdateUserAdminPayload,
): Promise<{ user: AuthUser }> {
  return requestJson(USERS_BASE, `/${userId}`, { method: 'PATCH', token, body: patch });
}

export function resetUserPasswordByAdmin(
  token: string,
  userId: number,
  newPassword: string,
): Promise<{ revokedSessions: number }> {
  return requestJson(USERS_BASE, `/${userId}/reset-password`, {
    method: 'POST',
    token,
    body: { newPassword },
  });
}

export function deleteUserByAdmin(
  token: string,
  userId: number,
): Promise<{ deleted: true; userId: number }> {
  return requestJson(USERS_BASE, `/${userId}`, { method: 'DELETE', token });
}
