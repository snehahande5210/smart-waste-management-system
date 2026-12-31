export const USER_ROLES = ['admin', 'operator', 'worker', 'citizen'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ['active', 'inactive', 'suspended'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export interface PublicUser {
  id: number;
  email: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  zone: string | null;
  status: UserStatus;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionSummary {
  id: number;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface AuthResult {
  token: string;
  expiresAt: string;
  user: PublicUser;
}

export interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
  phone: string | null;
  zone: string | null;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface UpdateProfileInput {
  fullName?: string;
  phone?: string | null;
  zone?: string | null;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export interface AdminCreateUserInput {
  email: string;
  password: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  zone: string | null;
  status: UserStatus;
}

export interface AdminUpdateUserInput {
  fullName?: string;
  phone?: string | null;
  zone?: string | null;
  role?: UserRole;
  status?: UserStatus;
}

export interface ListUsersQuery {
  search?: string;
  role?: UserRole;
  status?: UserStatus;
  page: number;
  limit: number;
}

export interface UsersSummary {
  total: number;
  active: number;
  inactive: number;
  suspended: number;
  byRole: Record<UserRole, number>;
}

export interface PaginatedUsersResult {
  users: PublicUser[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  summary: UsersSummary;
}

export interface AuthenticatedContext {
  user: PublicUser;
  sessionId: number;
  expiresAt: string;
}
