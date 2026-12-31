import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { KpiCard } from '../components/KpiCard.tsx';
import { StatusBadge, type BadgeTone } from '../components/StatusBadge.tsx';
import {
  AuthApiError,
  changeOwnPassword,
  createUserByAdmin,
  deleteUserByAdmin,
  fetchOwnSessions,
  fetchUsers,
  loginUser,
  logoutAllDevices,
  logoutUser,
  registerCitizen,
  resetUserPasswordByAdmin,
  revokeOwnSession,
  updateOwnProfile,
  updateUserByAdmin,
} from '../lib/authApi.ts';
import type {
  AuthSessionSummary,
  AuthUser,
  PaginatedUsersResult,
  UserRole,
  UserStatus,
} from '../types/waste.ts';

interface AuthUsersViewProps {
  authToken: string | null;
  currentUser: AuthUser | null;
  onAuthenticated: (token: string, user: AuthUser, rememberMe: boolean) => void;
  onUserUpdated: (user: AuthUser) => void;
  onSignedOut: () => void;
}

const ROLE_TONE: Record<UserRole, BadgeTone> = {
  admin: 'danger',
  operator: 'info',
  worker: 'warn',
  citizen: 'success',
};

const STATUS_TONE: Record<UserStatus, BadgeTone> = {
  active: 'success',
  inactive: 'neutral',
  suspended: 'danger',
};

const USER_ROLES: UserRole[] = ['admin', 'operator', 'worker', 'citizen'];
const USER_STATUSES: UserStatus[] = ['active', 'inactive', 'suspended'];

export function AuthUsersView({
  authToken,
  currentUser,
  onAuthenticated,
  onUserUpdated,
  onSignedOut,
}: AuthUsersViewProps) {
  // ---- Signed-out forms ----
  const [authMode, setAuthMode] = useState<'login' | 'admin-login' | 'register'>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regZone, setRegZone] = useState('Zone A');
  const [regPassword, setRegPassword] = useState('');

  // ---- Signed-in tabs ----
  const [tab, setTab] = useState<'profile' | 'users'>('profile');

  // Profile & security state
  const [profileName, setProfileName] = useState(currentUser?.fullName ?? '');
  const [profilePhone, setProfilePhone] = useState(currentUser?.phone ?? '');
  const [profileZone, setProfileZone] = useState(currentUser?.zone ?? '');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  const [sessions, setSessions] = useState<AuthSessionSummary[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);

  // Admin User Management state
  const [usersResult, setUsersResult] = useState<PaginatedUsersResult | null>(null);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersErr, setUsersErr] = useState<string | null>(null);
  const [usersMsg, setUsersMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | UserStatus>('all');
  const [page, setPage] = useState(1);

  const [showCreateUser, setShowCreateUser] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);
  const [cuName, setCuName] = useState('');
  const [cuEmail, setCuEmail] = useState('');
  const [cuPhone, setCuPhone] = useState('');
  const [cuZone, setCuZone] = useState('Zone A');
  const [cuRole, setCuRole] = useState<UserRole>('worker');
  const [cuStatus, setCuStatus] = useState<UserStatus>('active');
  const [cuPassword, setCuPassword] = useState('');

  const [resetTarget, setResetTarget] = useState<AuthUser | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const [busyUserId, setBusyUserId] = useState<number | null>(null);

  useEffect(() => {
    if (currentUser) {
      setProfileName(currentUser.fullName);
      setProfilePhone(currentUser.phone ?? '');
      setProfileZone(currentUser.zone ?? '');
    }
  }, [currentUser]);

  const loadSessions = useCallback(
    async (signal?: AbortSignal) => {
      if (!authToken) return;
      setSessionsLoading(true);
      try {
        const res = await fetchOwnSessions(authToken, signal);
        if (!signal?.aborted) {
          setSessions(res.sessions);
        }
      } catch (err) {
        if (!signal?.aborted && err instanceof AuthApiError && err.status === 401) {
          onSignedOut();
        }
      } finally {
        if (!signal?.aborted) {
          setSessionsLoading(false);
        }
      }
    },
    [authToken, onSignedOut],
  );

  const loadUsers = useCallback(
    async (signal?: AbortSignal) => {
      if (!authToken || currentUser?.role !== 'admin') return;
      setUsersLoading(true);
      setUsersErr(null);
      try {
        const res = await fetchUsers(
          authToken,
          { search, role: roleFilter, status: statusFilter, page, limit: 10 },
          signal,
        );
        if (!signal?.aborted) {
          setUsersResult(res);
        }
      } catch (err) {
        if (signal?.aborted) return;
        if (err instanceof AuthApiError && err.status === 401) {
          onSignedOut();
          return;
        }
        setUsersErr(err instanceof Error ? err.message : 'Unable to load users.');
      } finally {
        if (!signal?.aborted) {
          setUsersLoading(false);
        }
      }
    },
    [authToken, currentUser?.role, search, roleFilter, statusFilter, page, onSignedOut],
  );

  useEffect(() => {
    if (!authToken) return;
    const controller = new AbortController();
    void loadSessions(controller.signal);
    return () => controller.abort();
  }, [authToken, loadSessions]);

  useEffect(() => {
    if (!authToken || currentUser?.role !== 'admin' || tab !== 'users') return;
    const controller = new AbortController();
    void loadUsers(controller.signal);
    return () => controller.abort();
  }, [authToken, currentUser?.role, tab, loadUsers]);

  // ---- Handlers: Auth ----

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await loginUser({
        email: loginEmail.trim(),
        password: loginPassword,
      });
      if (authMode === 'admin-login' && res.user.role !== 'admin') {
        void logoutUser(res.token).catch(() => undefined);
        setAuthError(
          `Access denied: "${res.user.email}" has role "${res.user.role}", not Municipal Admin.`,
        );
        return;
      }
      setLoginPassword('');
      onAuthenticated(res.token, res.user, rememberMe);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRegister = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await registerCitizen({
        fullName: regName.trim(),
        email: regEmail.trim(),
        phone: regPhone.trim() || undefined,
        zone: regZone.trim() || undefined,
        password: regPassword,
      });
      setRegPassword('');
      onAuthenticated(res.token, res.user, false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleProfileSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authToken) return;
    setProfileBusy(true);
    setProfileMsg(null);
    setProfileErr(null);
    try {
      const { user } = await updateOwnProfile(authToken, {
        fullName: profileName.trim(),
        phone: profilePhone.trim() || null,
        zone: profileZone.trim() || null,
      });
      onUserUpdated(user);
      setProfileMsg('Profile saved to database.');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setProfileBusy(false);
    }
  };

  const handleChangePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authToken) return;
    setPwBusy(true);
    setPwMsg(null);
    setPwErr(null);
    try {
      const res = await changeOwnPassword(authToken, { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg(
        `Password updated. ${res.revokedOtherSessions} other active session${res.revokedOtherSessions === 1 ? '' : 's'} signed out.`,
      );
      void loadSessions();
    } catch (err) {
      setPwErr(err instanceof Error ? err.message : 'Could not change password.');
    } finally {
      setPwBusy(false);
    }
  };

  const handleRevokeSession = async (sessionId: number, isCurrent: boolean) => {
    if (!authToken) return;
    try {
      await revokeOwnSession(authToken, sessionId);
      if (isCurrent) {
        onSignedOut();
      } else {
        void loadSessions();
      }
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Unable to revoke session.');
    }
  };

  const handleLogoutAll = async () => {
    if (!authToken) return;
    try {
      await logoutAllDevices(authToken);
    } finally {
      onSignedOut();
    }
  };

  // ---- Handlers: Admin Users ----

  const handleCreateUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authToken) return;
    setCreatingUser(true);
    setUsersErr(null);
    setUsersMsg(null);
    try {
      const { user } = await createUserByAdmin(authToken, {
        fullName: cuName.trim(),
        email: cuEmail.trim(),
        phone: cuPhone.trim() || undefined,
        zone: cuZone.trim() || undefined,
        role: cuRole,
        status: cuStatus,
        password: cuPassword,
      });
      setUsersMsg(`Created ${user.role} account for ${user.email}.`);
      setCuName('');
      setCuEmail('');
      setCuPhone('');
      setCuPassword('');
      setShowCreateUser(false);
      void loadUsers();
    } catch (err) {
      setUsersErr(err instanceof Error ? err.message : 'Could not create user.');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleAdminPatchUser = async (
    userId: number,
    patch: { role?: UserRole; status?: UserStatus },
  ) => {
    if (!authToken) return;
    setBusyUserId(userId);
    setUsersErr(null);
    setUsersMsg(null);
    try {
      const { user } = await updateUserByAdmin(authToken, userId, patch);
      setUsersMsg(`Updated ${user.fullName} (${user.role} · ${user.status}).`);
      void loadUsers();
    } catch (err) {
      setUsersErr(err instanceof Error ? err.message : 'Could not update user.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmResetPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authToken || !resetTarget) return;
    setResetBusy(true);
    setUsersErr(null);
    setUsersMsg(null);
    try {
      const res = await resetUserPasswordByAdmin(authToken, resetTarget.id, resetPassword);
      setUsersMsg(
        `Reset password for ${resetTarget.email} and revoked ${res.revokedSessions} active session${res.revokedSessions === 1 ? '' : 's'}.`,
      );
      setResetTarget(null);
      setResetPassword('');
    } catch (err) {
      setUsersErr(err instanceof Error ? err.message : 'Could not reset password.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleDeleteUser = async (user: AuthUser) => {
    if (!authToken) return;
    if (!window.confirm(`Delete user "${user.fullName}" (${user.email})? This cannot be undone.`)) {
      return;
    }
    setBusyUserId(user.id);
    setUsersErr(null);
    setUsersMsg(null);
    try {
      await deleteUserByAdmin(authToken, user.id);
      setUsersMsg(`Deleted account ${user.email}.`);
      void loadUsers();
    } catch (err) {
      setUsersErr(err instanceof Error ? err.message : 'Could not delete user.');
    } finally {
      setBusyUserId(null);
    }
  };

  // ---- Signed Out View ----
  if (!authToken || !currentUser) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs lg:col-span-7">
            <div className="flex rounded-xl border border-border bg-surface-muted/60 p-1">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError(null);
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                  authMode === 'login'
                    ? 'bg-surface text-on-surface shadow-xs'
                    : 'text-muted hover:text-on-surface'
                }`}
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('admin-login');
                  setAuthError(null);
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                  authMode === 'admin-login'
                    ? 'bg-surface text-on-surface shadow-xs'
                    : 'text-muted hover:text-on-surface'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Municipal Admin</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                  authMode === 'register'
                    ? 'bg-surface text-on-surface shadow-xs'
                    : 'text-muted hover:text-on-surface'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Register Citizen</span>
              </button>
            </div>

            {authError && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            {authMode === 'login' || authMode === 'admin-login' ? (
              <form onSubmit={handleLogin} className="mt-5 space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-on-surface">
                    {authMode === 'admin-login'
                      ? 'Municipal Admin Portal Login'
                      : 'Sign in to Ward 4 Operations'}
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    {authMode === 'admin-login'
                      ? 'Restricted to Municipal Admin accounts managing wards, users, bins, complaints, and tasks.'
                      : 'Sign in as Ward Officer, Collection Staff, or Citizen. Sessions are stored hashed in SQLite.'}
                  </p>
                </div>

                <label className="block space-y-1.5 text-xs font-medium text-on-surface">
                  <span>Email Address</span>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="admin@ward4.local"
                    autoComplete="email"
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                  />
                </label>

                <label className="block space-y-1.5 text-xs font-medium text-on-surface">
                  <span>Password</span>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      className="w-full rounded-lg border border-border bg-surface py-2 pr-10 pl-3 text-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted hover:text-on-surface"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </label>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-border accent-primary"
                  />
                  <span>Keep me signed in on this device</span>
                </label>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover disabled:opacity-60"
                >
                  <LogIn className="h-4 w-4" />
                  <span>{authBusy ? 'Signing in...' : 'Sign In'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="mt-5 space-y-3.5">
                <div>
                  <h2 className="text-base font-semibold text-on-surface">
                    Create a Citizen Account
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Self-registration creates a <strong>citizen</strong> role account. Staff roles are assigned by an administrator.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs font-medium text-on-surface">
                    <span>Full Name</span>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Asha Patil"
                      className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium text-on-surface">
                    <span>Phone (optional)</span>
                    <input
                      type="tel"
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="+91 98220 00000"
                      className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs font-medium text-on-surface">
                    <span>Email Address</span>
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoComplete="email"
                      className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium text-on-surface">
                    <span>Ward Zone</span>
                    <input
                      type="text"
                      value={regZone}
                      onChange={(e) => setRegZone(e.target.value)}
                      placeholder="Zone A"
                      className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </label>
                </div>

                <label className="block space-y-1 text-xs font-medium text-on-surface">
                  <span>Password</span>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Min 8 chars, upper, lower, number, symbol"
                      autoComplete="new-password"
                      className="w-full rounded-lg border border-border bg-surface py-2 pr-10 pl-3 text-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted hover:text-on-surface"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover disabled:opacity-60"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>{authBusy ? 'Creating Account...' : 'Create Citizen Account'}</span>
                </button>
              </form>
            )}
          </div>

          <aside className="space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xs lg:col-span-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-soft text-primary">
              <Shield className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-semibold text-on-surface">
              Municipal Corporation Hierarchy &amp; RBAC
            </h3>
            <ul className="space-y-2.5 text-xs text-muted">
              <li className="flex items-start gap-2">
                <StatusBadge label="admin" tone="danger" />
                <span><strong>Municipal Admin:</strong> Manage all wards, users, smart bins, complaints, collection requests, and reports.</span>
              </li>
              <li className="flex items-start gap-2">
                <StatusBadge label="operator" tone="info" />
                <span><strong>Ward Officer:</strong> Manage only assigned ward operations, bins, complaints, and pickups.</span>
              </li>
              <li className="flex items-start gap-2">
                <StatusBadge label="worker" tone="warn" />
                <span><strong>Collection Staff:</strong> View assigned pickup requests and update collection status.</span>
              </li>
              <li className="flex items-start gap-2">
                <StatusBadge label="citizen" tone="success" />
                <span><strong>Citizen:</strong> Submit QR pickup requests with live GPS and track request status.</span>
              </li>
            </ul>

            <div className="rounded-xl border border-border/80 bg-surface-muted/50 p-3.5 text-[11px] text-muted">
              <p className="font-semibold text-on-surface">Local dev bootstrap admin</p>
              <p className="mt-1 font-mono">admin@ward4.local</p>
              <p className="font-mono">Admin@Ward4!2026</p>
              <p className="mt-1.5">
                Set via <code className="font-mono">BOOTSTRAP_ADMIN_EMAIL</code> /{' '}
                <code className="font-mono">BOOTSTRAP_ADMIN_PASSWORD</code> in{' '}
                <code className="font-mono">backend/.env</code> (required in production).
              </p>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // ---- Signed In View ----
  const isAdmin = currentUser.role === 'admin';

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-surface p-5 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-sm font-bold text-on-primary">
            {currentUser.fullName.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-on-surface">{currentUser.fullName}</h2>
              <StatusBadge label={currentUser.role} tone={ROLE_TONE[currentUser.role]} />
              <StatusBadge label={currentUser.status} tone={STATUS_TONE[currentUser.status]} />
            </div>
            <p className="mt-0.5 font-mono text-xs text-muted">{currentUser.email}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'profile'
                ? 'border-primary bg-primary text-on-primary'
                : 'border-border bg-surface text-muted hover:bg-surface-muted hover:text-on-surface'
            }`}
          >
            My Profile &amp; Security
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === 'users'
                  ? 'border-primary bg-primary text-on-primary'
                  : 'border-border bg-surface text-muted hover:bg-surface-muted hover:text-on-surface'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>User Management</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSignedOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted hover:bg-danger-soft hover:text-danger"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </section>

      {tab === 'profile' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Edit Profile */}
          <form
            onSubmit={handleProfileSave}
            className="space-y-4 rounded-xl border border-border bg-surface p-5 shadow-xs"
          >
            <h3 className="text-sm font-semibold text-on-surface">Profile Details</h3>

            <label className="block space-y-1 text-xs font-medium text-on-surface">
              <span>Full Name</span>
              <input
                type="text"
                required
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium text-on-surface">
                <span>Phone</span>
                <input
                  type="tel"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  placeholder="+91 98220 00000"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium text-on-surface">
                <span>Zone</span>
                <input
                  type="text"
                  value={profileZone}
                  onChange={(e) => setProfileZone(e.target.value)}
                  placeholder="Zone A"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
            </div>

            {profileMsg && (
              <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
                <CheckCircle2 className="h-4 w-4" />
                {profileMsg}
              </p>
            )}
            {profileErr && (
              <p className="rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger">
                {profileErr}
              </p>
            )}

            <button
              type="submit"
              disabled={profileBusy}
              className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60"
            >
              {profileBusy ? 'Saving...' : 'Save Profile'}
            </button>
          </form>

          {/* Change Password */}
          <form
            onSubmit={handleChangePassword}
            className="space-y-4 rounded-xl border border-border bg-surface p-5 shadow-xs"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-on-surface">
              <KeyRound className="h-4 w-4 text-primary" />
              <span>Change Password</span>
            </h3>
            <p className="text-xs text-muted">
              Updating your password automatically signs out all other active devices.
            </p>

            <label className="block space-y-1 text-xs font-medium text-on-surface">
              <span>Current Password</span>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>

            <label className="block space-y-1 text-xs font-medium text-on-surface">
              <span>New Password</span>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 chars, upper, lower, number, symbol"
                autoComplete="new-password"
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>

            {pwMsg && (
              <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
                <CheckCircle2 className="h-4 w-4" />
                {pwMsg}
              </p>
            )}
            {pwErr && (
              <p className="rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger">
                {pwErr}
              </p>
            )}

            <button
              type="submit"
              disabled={pwBusy}
              className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60"
            >
              {pwBusy ? 'Updating...' : 'Update Password'}
            </button>
          </form>

          {/* Active Sessions */}
          <section className="rounded-xl border border-border bg-surface p-5 shadow-xs lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-on-surface">
                  Active Sessions ({sessions.length})
                </h3>
                <p className="text-xs text-muted">
                  SHA-256 hashed tokens stored in SQLite (`auth_sessions`).
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void loadSessions()}
                  disabled={sessionsLoading}
                  className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-on-surface hover:bg-surface-muted"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${sessionsLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogoutAll()}
                  className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger hover:bg-danger hover:text-white"
                >
                  Sign Out All Devices
                </button>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border text-muted">
                  <tr>
                    <th className="pb-2 pr-4">Device / Browser</th>
                    <th className="pb-2 pr-4">IP Address</th>
                    <th className="pb-2 pr-4">Signed In</th>
                    <th className="pb-2 pr-4">Expires</th>
                    <th className="pb-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {sessions.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 pr-4">
                        <div className="flex items-center gap-2">
                          <span className="max-w-xs truncate text-on-surface">
                            {s.userAgent || 'Unknown client'}
                          </span>
                          {s.isCurrent && <StatusBadge label="Current" tone="success" />}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-muted">
                        {s.ipAddress || '—'}
                      </td>
                      <td className="py-2.5 pr-4 text-muted">
                        {new Date(s.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-4 text-muted">
                        {new Date(s.expiresAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleRevokeSession(s.id, s.isCurrent)}
                          className="font-semibold text-danger hover:underline"
                        >
                          Revoke
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {tab === 'users' && isAdmin && (
        <div className="space-y-5">
          {usersResult && (
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard
                label="Total Users"
                value={String(usersResult.summary.total)}
                detail={`${usersResult.summary.active} active accounts`}
                icon={Users}
                tone="primary"
              />
              <KpiCard
                label="Admins & Operators"
                value={String(
                  usersResult.summary.byRole.admin + usersResult.summary.byRole.operator,
                )}
                detail={`${usersResult.summary.byRole.admin} admin · ${usersResult.summary.byRole.operator} operator`}
                icon={Shield}
                tone="info"
              />
              <KpiCard
                label="Collection Workers"
                value={String(usersResult.summary.byRole.worker)}
                detail="Field collection accounts"
                icon={UserCheck}
                tone="warn"
              />
              <KpiCard
                label="Registered Citizens"
                value={String(usersResult.summary.byRole.citizen)}
                detail={`${usersResult.summary.suspended} suspended total`}
                icon={UserPlus}
                tone={usersResult.summary.suspended > 0 ? 'danger' : 'primary'}
              />
            </section>
          )}

          <section className="space-y-4 rounded-xl border border-border bg-surface p-5 shadow-xs">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search name, email, zone..."
                    className="w-full rounded-lg border border-border bg-surface py-1.5 pr-3 pl-9 text-xs text-on-surface focus:border-primary focus:outline-none"
                  />
                </div>

                <select
                  value={roleFilter}
                  onChange={(e) => {
                    setRoleFilter(e.target.value as 'all' | UserRole);
                    setPage(1);
                  }}
                  className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="all">All Roles</option>
                  {USER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as 'all' | UserStatus);
                    setPage(1);
                  }}
                  className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="all">All Statuses</option>
                  {USER_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadUsers()}
                  disabled={usersLoading}
                  className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs text-on-surface hover:bg-surface-muted"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${usersLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateUser((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary hover:bg-primary-hover"
                >
                  {showCreateUser ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  <span>{showCreateUser ? 'Cancel' : 'Create User'}</span>
                </button>
              </div>
            </div>

            {showCreateUser && (
              <form
                onSubmit={handleCreateUser}
                className="space-y-3 rounded-xl border border-primary/25 bg-primary-soft/30 p-4"
              >
                <h3 className="text-xs font-semibold text-on-surface">
                  Create Staff or Citizen Account
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <input
                    type="text"
                    required
                    value={cuName}
                    onChange={(e) => setCuName(e.target.value)}
                    placeholder="Full Name"
                    className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                  />
                  <input
                    type="email"
                    required
                    value={cuEmail}
                    onChange={(e) => setCuEmail(e.target.value)}
                    placeholder="Email Address"
                    className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={cuPassword}
                    onChange={(e) => setCuPassword(e.target.value)}
                    placeholder="Temp Password (strong)"
                    className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                  />
                  <input
                    type="tel"
                    value={cuPhone}
                    onChange={(e) => setCuPhone(e.target.value)}
                    placeholder="Phone (optional)"
                    className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                  />
                  <input
                    type="text"
                    value={cuZone}
                    onChange={(e) => setCuZone(e.target.value)}
                    placeholder="Zone (e.g. Zone A)"
                    className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <select
                      value={cuRole}
                      onChange={(e) => setCuRole(e.target.value as UserRole)}
                      className="flex-1 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                    >
                      {USER_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <select
                      value={cuStatus}
                      onChange={(e) => setCuStatus(e.target.value as UserStatus)}
                      className="flex-1 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                    >
                      {USER_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={creatingUser}
                    className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60"
                  >
                    {creatingUser ? 'Creating...' : 'Save Account'}
                  </button>
                </div>
              </form>
            )}

            {usersMsg && (
              <p className="flex items-center gap-1.5 rounded-lg border border-primary/25 bg-primary-soft px-3.5 py-2 text-xs font-medium text-primary">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{usersMsg}</span>
              </p>
            )}
            {usersErr && (
              <p className="rounded-lg border border-danger/25 bg-danger-soft px-3.5 py-2 text-xs font-medium text-danger">
                {usersErr}
              </p>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-surface-muted/60 text-muted">
                  <tr>
                    <th className="px-3 py-2.5">User</th>
                    <th className="px-3 py-2.5">Zone</th>
                    <th className="px-3 py-2.5">Role</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Last Login</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {(usersResult?.users ?? []).map((u) => {
                    const isSelf = u.id === currentUser.id;
                    return (
                      <tr key={u.id} className="hover:bg-surface-muted/30">
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-on-surface">{u.fullName}</span>
                            {isSelf && <StatusBadge label="You" tone="info" />}
                          </div>
                          <p className="font-mono text-[11px] text-muted">{u.email}</p>
                        </td>
                        <td className="px-3 py-3 text-muted">{u.zone || '—'}</td>
                        <td className="px-3 py-3">
                          <select
                            value={u.role}
                            disabled={busyUserId === u.id}
                            onChange={(e) =>
                              void handleAdminPatchUser(u.id, {
                                role: e.target.value as UserRole,
                              })
                            }
                            className="rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-on-surface focus:border-primary focus:outline-none disabled:opacity-60"
                          >
                            {USER_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-3">
                          <select
                            value={u.status}
                            disabled={busyUserId === u.id}
                            onChange={(e) =>
                              void handleAdminPatchUser(u.id, {
                                status: e.target.value as UserStatus,
                              })
                            }
                            className="rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-on-surface focus:border-primary focus:outline-none disabled:opacity-60"
                          >
                            {USER_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-3 text-muted">
                          {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never'}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(u);
                                setResetPassword('');
                              }}
                              className="rounded-md border border-border px-2 py-1 text-[11px] font-medium text-on-surface hover:bg-surface-muted"
                              title="Reset password"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isSelf || busyUserId === u.id}
                              onClick={() => void handleDeleteUser(u)}
                              className="rounded-md border border-border px-2 py-1 text-[11px] text-muted hover:bg-danger-soft hover:text-danger disabled:opacity-40"
                              title="Delete user"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {usersResult && usersResult.users.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-8 text-center text-muted">
                        No users match your current filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {usersResult && usersResult.pagination.totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-border/70 pt-3 text-xs text-muted">
                <span>
                  Page {usersResult.pagination.page} of {usersResult.pagination.totalPages} (
                  {usersResult.pagination.total} users)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-md border border-border px-3 py-1 hover:bg-surface-muted disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= usersResult.pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-md border border-border px-3 py-1 hover:bg-surface-muted disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setResetTarget(null)}
        >
          <form
            onSubmit={handleConfirmResetPassword}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xl"
          >
            <div>
              <h3 className="text-base font-semibold text-on-surface">Reset Password</h3>
              <p className="mt-1 text-xs text-muted">
                Set a new password for <strong>{resetTarget.fullName}</strong> ({resetTarget.email}). All active sessions for this user will be revoked.
              </p>
            </div>
            <input
              type="password"
              required
              minLength={8}
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="New strong password"
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-on-surface hover:bg-surface-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetBusy}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60"
              >
                {resetBusy ? 'Resetting...' : 'Reset Password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
