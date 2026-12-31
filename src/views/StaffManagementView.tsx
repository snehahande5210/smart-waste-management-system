import {
  Building2,
  CheckCircle2,
  Edit3,
  Eye,
  Lock,
  Mail,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { KpiCard } from '../components/KpiCard.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { ApiRequestError } from '../lib/request.ts';
import {
  createMunicipalAdmin,
  createMunicipalStaff,
  createMunicipalSupervisor,
  deleteMunicipalAdmin,
  deleteMunicipalStaff,
  deleteMunicipalSupervisor,
  fetchMunicipalAdmins,
  fetchMunicipalOverview,
  fetchMunicipalStaff,
  fetchMunicipalSupervisors,
  updateMunicipalAdmin,
  updateMunicipalDepartment,
  updateMunicipalStaff,
  updateMunicipalSupervisor,
} from '../lib/staffApi.ts';
import type {
  AuthUser,
  MunicipalAdminRecord,
  MunicipalDepartmentRecord,
  MunicipalOverviewSummary,
  MunicipalStaffRecord,
  MunicipalSupervisorRecord,
  MunicipalWardRecord,
  WorkStatus,
} from '../types/waste.ts';

interface StaffManagementViewProps {
  authToken: string | null;
  currentUser: AuthUser | null;
  onGoToAuth: () => void;
}

type ManagementTab = 'staff' | 'supervisors' | 'admins' | 'wards';

const STAFF_ROLES = [
  'Collection Worker',
  'Tipper Driver',
  'Segregation Helper',
  'Loader',
  'Sweeper',
  'Depot Attendant',
];

export function StaffManagementView({
  authToken,
  currentUser,
  onGoToAuth,
}: StaffManagementViewProps) {
  const isAdmin = Boolean(authToken && currentUser?.role === 'admin');

  const [tab, setTab] = useState<ManagementTab>('staff');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [department, setDepartment] = useState<MunicipalDepartmentRecord | null>(null);
  const [wards, setWards] = useState<MunicipalWardRecord[]>([]);
  const [summary, setSummary] = useState<MunicipalOverviewSummary | null>(null);
  const [admins, setAdmins] = useState<MunicipalAdminRecord[]>([]);
  const [supervisors, setSupervisors] = useState<MunicipalSupervisorRecord[]>([]);
  const [staff, setStaff] = useState<MunicipalStaffRecord[]>([]);

  // Filters
  const [search, setSearch] = useState('');
  const [wardFilter, setWardFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | WorkStatus>('all');

  // Department edit state
  const [editingDept, setEditingDept] = useState(false);
  const [deptName, setDeptName] = useState('');
  const [councilName, setCouncilName] = useState('');
  const [deptPhone, setDeptPhone] = useState('');
  const [deptEmail, setDeptEmail] = useState('');
  const [deptAddress, setDeptAddress] = useState('');
  const [savingDept, setSavingDept] = useState(false);

  // View details modal
  const [detailModal, setDetailModal] = useState<{
    title: string;
    subtitle: string;
    rows: Array<{ label: string; value: string }>;
  } | null>(null);

  // Staff modal (add / edit)
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<MunicipalStaffRecord | null>(null);
  const [stCode, setStCode] = useState('');
  const [stName, setStName] = useState('');
  const [stPhone, setStPhone] = useState('');
  const [stWardId, setStWardId] = useState<number>(0);
  const [stSupervisorId, setStSupervisorId] = useState<string>('');
  const [stRole, setStRole] = useState('Collection Worker');
  const [stStatus, setStStatus] = useState<WorkStatus>('Active');
  const [savingModal, setSavingModal] = useState(false);

  // Supervisor modal (add / edit)
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [editingSup, setEditingSup] = useState<MunicipalSupervisorRecord | null>(null);
  const [spCode, setSpCode] = useState('');
  const [spName, setSpName] = useState('');
  const [spPhone, setSpPhone] = useState('');
  const [spEmail, setSpEmail] = useState('');
  const [spWardId, setSpWardId] = useState<number>(0);
  const [spAdminId, setSpAdminId] = useState<string>('');
  const [spStatus, setSpStatus] = useState<WorkStatus>('Active');

  // Admin modal (add / edit)
  const [admModalOpen, setAdmModalOpen] = useState(false);
  const [editingAdm, setEditingAdm] = useState<MunicipalAdminRecord | null>(null);
  const [adCode, setAdCode] = useState('');
  const [adName, setAdName] = useState('');
  const [adEmail, setAdEmail] = useState('');
  const [adPhone, setAdPhone] = useState('');
  const [adRoleTitle, setAdRoleTitle] = useState('');
  const [adResponsibilities, setAdResponsibilities] = useState('');
  const [adStatus, setAdStatus] = useState<WorkStatus>('Active');

  const loadAll = useCallback(
    async (signal?: AbortSignal) => {
      if (!authToken || !isAdmin) return;
      setLoading(true);
      setError(null);
      try {
        const [ov, adRes, spRes, stRes] = await Promise.all([
          fetchMunicipalOverview(authToken, signal),
          fetchMunicipalAdmins(authToken, search, signal),
          fetchMunicipalSupervisors(
            authToken,
            { search, wardId: wardFilter, status: statusFilter },
            signal,
          ),
          fetchMunicipalStaff(
            authToken,
            { search, wardId: wardFilter, status: statusFilter },
            signal,
          ),
        ]);
        if (signal?.aborted) return;
        setDepartment(ov.department);
        setWards(ov.wards);
        setSummary(ov.summary);
        setAdmins(adRes.admins);
        setSupervisors(spRes.supervisors);
        setStaff(stRes.staff);
      } catch (err) {
        if (signal?.aborted) return;
        setError(
          err instanceof ApiRequestError
            ? err.message
            : 'Unable to load staff & supervisor management data.',
        );
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [authToken, isAdmin, search, wardFilter, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadAll(controller.signal);
    return () => controller.abort();
  }, [loadAll]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 4000);
  };

  // Strict UI access control guard
  if (!isAdmin) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-border bg-surface p-8 text-center shadow-xs">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-danger-soft text-danger">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-on-surface">
          Admin Access Required
        </h2>
        <p className="mt-2 text-sm text-muted">
          Only authorized <strong>Admin</strong> users can view or manage municipal department,
          supervisor, and garbage collection staff records. Regular citizens and non-admin roles
          cannot access this section.
        </p>
        <button
          type="button"
          onClick={onGoToAuth}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-xs font-semibold text-on-primary hover:bg-primary-hover"
        >
          <Shield className="h-4 w-4" />
          <span>{currentUser ? 'Switch Account in Account & Users' : 'Sign In as Admin'}</span>
        </button>
      </section>
    );
  }

  // ---- Department handlers ----
  const openEditDept = () => {
    if (!department) return;
    setDeptName(department.departmentName);
    setCouncilName(department.councilName);
    setDeptPhone(department.contactPhone);
    setDeptEmail(department.contactEmail);
    setDeptAddress(department.officeAddress);
    setEditingDept(true);
  };

  const handleSaveDept = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authToken) return;
    setSavingDept(true);
    setError(null);
    try {
      const res = await updateMunicipalDepartment(authToken, {
        departmentName: deptName.trim(),
        councilName: councilName.trim(),
        contactPhone: deptPhone.trim(),
        contactEmail: deptEmail.trim(),
        officeAddress: deptAddress.trim(),
      });
      setDepartment(res.department);
      setEditingDept(false);
      flashNotice('Municipal department details updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save department details.');
    } finally {
      setSavingDept(false);
    }
  };

  // ---- Staff modal handlers ----
  const openAddStaff = () => {
    setEditingStaff(null);
    setStCode('');
    setStName('');
    setStPhone('');
    setStWardId(wards[0]?.id ?? 0);
    setStSupervisorId('');
    setStRole('Collection Worker');
    setStStatus('Active');
    setStaffModalOpen(true);
  };

  const openEditStaff = (member: MunicipalStaffRecord) => {
    setEditingStaff(member);
    setStCode(member.staffCode);
    setStName(member.staffName);
    setStPhone(member.contactNumber);
    setStWardId(member.wardId);
    setStSupervisorId(member.supervisorId ? String(member.supervisorId) : '');
    setStRole(member.assignedRole);
    setStStatus(member.workStatus);
    setStaffModalOpen(true);
  };

  const handleSaveStaff = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authToken || !stWardId) return;
    setSavingModal(true);
    setError(null);
    try {
      const supId = stSupervisorId ? Number(stSupervisorId) : null;
      if (editingStaff) {
        await updateMunicipalStaff(authToken, editingStaff.id, {
          staffName: stName.trim(),
          contactNumber: stPhone.trim(),
          wardId: stWardId,
          supervisorId: supId,
          assignedRole: stRole.trim(),
          workStatus: stStatus,
        });
        flashNotice(`Updated staff member ${editingStaff.staffCode}.`);
      } else {
        await createMunicipalStaff(authToken, {
          staffCode: stCode.trim().toUpperCase(),
          staffName: stName.trim(),
          contactNumber: stPhone.trim(),
          wardId: stWardId,
          supervisorId: supId,
          assignedRole: stRole.trim(),
          workStatus: stStatus,
        });
        flashNotice(`Added staff member ${stCode.trim().toUpperCase()}.`);
      }
      setStaffModalOpen(false);
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save staff record.');
    } finally {
      setSavingModal(false);
    }
  };

  const handleToggleStaffStatus = async (member: MunicipalStaffRecord) => {
    if (!authToken) return;
    const nextStatus: WorkStatus = member.workStatus === 'Active' ? 'Inactive' : 'Active';
    try {
      await updateMunicipalStaff(authToken, member.id, { workStatus: nextStatus });
      flashNotice(`${member.staffName} marked ${nextStatus}.`);
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to toggle staff status.');
    }
  };

  const handleDeleteStaff = async (member: MunicipalStaffRecord) => {
    if (!authToken) return;
    if (!window.confirm(`Delete staff member "${member.staffName}" (${member.staffCode})?`)) return;
    try {
      await deleteMunicipalStaff(authToken, member.id);
      flashNotice(`Deleted staff member ${member.staffCode}.`);
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete staff member.');
    }
  };

  // ---- Supervisor modal handlers ----
  const openAddSup = () => {
    setEditingSup(null);
    setSpCode('');
    setSpName('');
    setSpPhone('');
    setSpEmail('');
    setSpWardId(wards[0]?.id ?? 0);
    setSpAdminId(admins[0] ? String(admins[0].id) : '');
    setSpStatus('Active');
    setSupModalOpen(true);
  };

  const openEditSup = (sup: MunicipalSupervisorRecord) => {
    setEditingSup(sup);
    setSpCode(sup.supervisorCode);
    setSpName(sup.supervisorName);
    setSpPhone(sup.contactNumber);
    setSpEmail(sup.email ?? '');
    setSpWardId(sup.wardId);
    setSpAdminId(sup.adminId ? String(sup.adminId) : '');
    setSpStatus(sup.status);
    setSupModalOpen(true);
  };

  const handleSaveSup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authToken || !spWardId) return;
    setSavingModal(true);
    setError(null);
    try {
      const admId = spAdminId ? Number(spAdminId) : null;
      if (editingSup) {
        await updateMunicipalSupervisor(authToken, editingSup.id, {
          supervisorName: spName.trim(),
          contactNumber: spPhone.trim(),
          email: spEmail.trim() || null,
          wardId: spWardId,
          adminId: admId,
          status: spStatus,
        });
        flashNotice(`Updated supervisor ${editingSup.supervisorCode}.`);
      } else {
        await createMunicipalSupervisor(authToken, {
          supervisorCode: spCode.trim().toUpperCase(),
          supervisorName: spName.trim(),
          contactNumber: spPhone.trim(),
          email: spEmail.trim() || undefined,
          wardId: spWardId,
          adminId: admId,
          status: spStatus,
        });
        flashNotice(`Added supervisor ${spCode.trim().toUpperCase()}.`);
      }
      setSupModalOpen(false);
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save supervisor record.');
    } finally {
      setSavingModal(false);
    }
  };

  const handleDeleteSup = async (sup: MunicipalSupervisorRecord) => {
    if (!authToken) return;
    if (
      !window.confirm(
        `Delete supervisor "${sup.supervisorName}" (${sup.supervisorCode})? Linked staff will remain assigned to their ward with no supervisor.`,
      )
    ) {
      return;
    }
    try {
      await deleteMunicipalSupervisor(authToken, sup.id);
      flashNotice(`Deleted supervisor ${sup.supervisorCode}.`);
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete supervisor.');
    }
  };

  // ---- Admin modal handlers ----
  const openAddAdmin = () => {
    setEditingAdm(null);
    setAdCode('');
    setAdName('');
    setAdEmail('');
    setAdPhone('');
    setAdRoleTitle('');
    setAdResponsibilities('');
    setAdStatus('Active');
    setAdmModalOpen(true);
  };

  const openEditAdmin = (adm: MunicipalAdminRecord) => {
    setEditingAdm(adm);
    setAdCode(adm.adminCode);
    setAdName(adm.adminName);
    setAdEmail(adm.email);
    setAdPhone(adm.contactNumber ?? '');
    setAdRoleTitle(adm.roleTitle);
    setAdResponsibilities(adm.responsibilities);
    setAdStatus(adm.status);
    setAdmModalOpen(true);
  };

  const handleSaveAdmin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authToken) return;
    setSavingModal(true);
    setError(null);
    try {
      if (editingAdm) {
        await updateMunicipalAdmin(authToken, editingAdm.id, {
          adminName: adName.trim(),
          email: adEmail.trim(),
          contactNumber: adPhone.trim() || null,
          roleTitle: adRoleTitle.trim(),
          responsibilities: adResponsibilities.trim(),
          status: adStatus,
        });
        flashNotice(`Updated admin ${editingAdm.adminCode}.`);
      } else {
        await createMunicipalAdmin(authToken, {
          adminCode: adCode.trim().toUpperCase(),
          adminName: adName.trim(),
          email: adEmail.trim(),
          contactNumber: adPhone.trim() || undefined,
          roleTitle: adRoleTitle.trim(),
          responsibilities: adResponsibilities.trim(),
          status: adStatus,
        });
        flashNotice(`Added admin ${adCode.trim().toUpperCase()}.`);
      }
      setAdmModalOpen(false);
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save admin record.');
    } finally {
      setSavingModal(false);
    }
  };

  const handleDeleteAdmin = async (adm: MunicipalAdminRecord) => {
    if (!authToken) return;
    if (!window.confirm(`Delete admin record "${adm.adminName}" (${adm.adminCode})?`)) return;
    try {
      await deleteMunicipalAdmin(authToken, adm.id);
      flashNotice(`Deleted admin ${adm.adminCode}.`);
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete admin record.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Feedback Banners */}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-primary/25 bg-primary-soft px-4 py-2.5 text-xs font-medium text-primary">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-danger/25 bg-danger-soft px-4 py-2.5 text-xs font-medium text-danger">
          {error}
        </div>
      )}

      {/* 1. Municipal Department Details */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-on-surface">
                {department?.departmentName ?? 'Municipal Department Details'}
              </h2>
              <p className="text-xs font-medium text-primary">
                {department?.councilName ?? 'Loading council...'}
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-on-surface hover:bg-surface-muted disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            {department && !editingDept && (
              <button
                type="button"
                onClick={openEditDept}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary hover:bg-primary-hover"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Edit Department</span>
              </button>
            )}
          </div>
        </div>

        {department && !editingDept && (
          <div className="mt-4 grid grid-cols-1 gap-3 border-t border-border/70 pt-4 text-xs sm:grid-cols-3">
            <div className="flex items-center gap-2 text-muted">
              <Phone className="h-4 w-4 shrink-0 text-primary" />
              <span className="font-mono text-on-surface">{department.contactPhone}</span>
            </div>
            <div className="flex items-center gap-2 text-muted">
              <Mail className="h-4 w-4 shrink-0 text-primary" />
              <span className="truncate font-mono text-on-surface">{department.contactEmail}</span>
            </div>
            <div className="flex items-start gap-2 text-muted">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span className="text-on-surface">{department.officeAddress}</span>
            </div>
          </div>
        )}

        {editingDept && (
          <form onSubmit={handleSaveDept} className="mt-4 space-y-3 border-t border-border/70 pt-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium text-on-surface">
                <span>Department Name</span>
                <input
                  type="text"
                  required
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium text-on-surface">
                <span>Municipal Council / Corporation Name</span>
                <input
                  type="text"
                  required
                  value={councilName}
                  onChange={(e) => setCouncilName(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium text-on-surface">
                <span>Contact Phone</span>
                <input
                  type="tel"
                  required
                  value={deptPhone}
                  onChange={(e) => setDeptPhone(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium text-on-surface">
                <span>Contact Email</span>
                <input
                  type="email"
                  required
                  value={deptEmail}
                  onChange={(e) => setDeptEmail(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
            </div>
            <label className="block space-y-1 text-xs font-medium text-on-surface">
              <span>Office Address</span>
              <input
                type="text"
                required
                value={deptAddress}
                onChange={(e) => setDeptAddress(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingDept(false)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-on-surface hover:bg-surface-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingDept}
                className="rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60"
              >
                {savingDept ? 'Saving...' : 'Save Department'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Summary KPI Row */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Assigned Wards"
          value={String(summary?.totalWards ?? 0)}
          detail="Active municipal coverage zones"
          icon={MapPin}
          tone="info"
        />
        <KpiCard
          label="Municipal Admins"
          value={String(summary?.activeAdmins ?? 0)}
          detail={`${summary?.totalAdmins ?? 0} total admin profiles`}
          icon={Shield}
          tone="danger"
        />
        <KpiCard
          label="Supervisors"
          value={String(summary?.activeSupervisors ?? 0)}
          detail={`${summary?.totalSupervisors ?? 0} total ward supervisors`}
          icon={UserCheck}
          tone="warn"
        />
        <KpiCard
          label="Collection Staff"
          value={String(summary?.activeStaff ?? 0)}
          detail={`${summary?.inactiveStaff ?? 0} inactive · ${summary?.totalStaff ?? 0} total`}
          icon={Users}
          tone="primary"
        />
      </section>

      {/* Tabs + Controls + Tables */}
      <section className="space-y-4 rounded-xl border border-border bg-surface p-5 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'staff', label: `Collection Staff (${staff.length})` },
                { id: 'supervisors', label: `Supervisors (${supervisors.length})` },
                { id: 'admins', label: `Admins (${admins.length})` },
                { id: 'wards', label: `Wards & Hierarchy (${wards.length})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  tab === item.id
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-border bg-surface text-muted hover:bg-surface-muted hover:text-on-surface'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {tab === 'staff' && (
              <button
                type="button"
                onClick={openAddStaff}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary hover:bg-primary-hover"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Staff</span>
              </button>
            )}
            {tab === 'supervisors' && (
              <button
                type="button"
                onClick={openAddSup}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary hover:bg-primary-hover"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Supervisor</span>
              </button>
            )}
            {tab === 'admins' && (
              <button
                type="button"
                onClick={openAddAdmin}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary hover:bg-primary-hover"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Admin</span>
              </button>
            )}
          </div>
        </div>

        {/* Search & Filter Bar */}
        {tab !== 'wards' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID, name, phone, ward..."
                className="w-full rounded-lg border border-border bg-surface py-1.5 pr-3 pl-9 text-xs text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            {(tab === 'staff' || tab === 'supervisors') && (
              <>
                <select
                  value={wardFilter}
                  onChange={(e) => setWardFilter(e.target.value)}
                  className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="all">All Wards</option>
                  {wards.map((w) => (
                    <option key={w.id} value={String(w.id)}>
                      {w.zoneLabel} — {w.wardCode}
                    </option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | WorkStatus)}
                  className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="all">All Statuses</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </>
            )}
          </div>
        )}

        {/* Tab: Collection Staff */}
        {tab === 'staff' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-surface-muted/60 text-muted">
                <tr>
                  <th className="px-3 py-2.5">Staff ID</th>
                  <th className="px-3 py-2.5">Staff Name &amp; Role</th>
                  <th className="px-3 py-2.5">Contact Number</th>
                  <th className="px-3 py-2.5">Assigned Ward</th>
                  <th className="px-3 py-2.5">Supervisor</th>
                  <th className="px-3 py-2.5">Work Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {staff.map((m) => (
                  <tr key={m.id} className="hover:bg-surface-muted/30">
                    <td className="px-3 py-3 font-mono font-semibold text-on-surface">{m.staffCode}</td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-on-surface">{m.staffName}</p>
                      <p className="text-[11px] text-muted">{m.assignedRole}</p>
                    </td>
                    <td className="px-3 py-3 font-mono text-on-surface">{m.contactNumber}</td>
                    <td className="px-3 py-3">
                      <span className="font-medium text-on-surface">{m.zoneLabel}</span>
                      <p className="text-[11px] text-muted">{m.wardCode}</p>
                    </td>
                    <td className="px-3 py-3 text-muted">
                      {m.supervisorName ? (
                        <>
                          <span className="text-on-surface">{m.supervisorName}</span>
                          <p className="font-mono text-[10px]">{m.supervisorCode}</p>
                        </>
                      ) : (
                        'Unassigned'
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => void handleToggleStaffStatus(m)}
                        title="Click to toggle Active / Inactive"
                      >
                        <StatusBadge
                          label={m.workStatus}
                          tone={m.workStatus === 'Active' ? 'success' : 'neutral'}
                        />
                      </button>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setDetailModal({
                              title: m.staffName,
                              subtitle: `Collection Staff · ${m.staffCode}`,
                              rows: [
                                { label: 'Staff ID', value: m.staffCode },
                                { label: 'Role', value: m.assignedRole },
                                { label: 'Contact Number', value: m.contactNumber },
                                { label: 'Assigned Ward', value: `${m.zoneLabel} (${m.wardCode} — ${m.wardName})` },
                                { label: 'Supervisor', value: m.supervisorName ? `${m.supervisorName} (${m.supervisorCode})` : 'Unassigned' },
                                { label: 'Work Status', value: m.workStatus },
                              ],
                            })
                          }
                          className="rounded border border-border p-1.5 text-muted hover:bg-surface-muted hover:text-on-surface"
                          title="View"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditStaff(m)}
                          className="rounded border border-border p-1.5 text-muted hover:bg-surface-muted hover:text-primary"
                          title="Edit"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteStaff(m)}
                          className="rounded border border-border p-1.5 text-muted hover:bg-danger-soft hover:text-danger"
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {staff.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-muted">
                      No collection staff records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab: Supervisors */}
        {tab === 'supervisors' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-surface-muted/60 text-muted">
                <tr>
                  <th className="px-3 py-2.5">Supervisor ID</th>
                  <th className="px-3 py-2.5">Supervisor Name</th>
                  <th className="px-3 py-2.5">Contact Number</th>
                  <th className="px-3 py-2.5">Assigned Area / Ward</th>
                  <th className="px-3 py-2.5">Reporting Admin</th>
                  <th className="px-3 py-2.5">Staff</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {supervisors.map((s) => (
                  <tr key={s.id} className="hover:bg-surface-muted/30">
                    <td className="px-3 py-3 font-mono font-semibold text-on-surface">{s.supervisorCode}</td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-on-surface">{s.supervisorName}</p>
                      {s.email && <p className="font-mono text-[11px] text-muted">{s.email}</p>}
                    </td>
                    <td className="px-3 py-3 font-mono text-on-surface">{s.contactNumber}</td>
                    <td className="px-3 py-3">
                      <span className="font-medium text-on-surface">{s.zoneLabel}</span>
                      <p className="text-[11px] text-muted">{s.wardName}</p>
                    </td>
                    <td className="px-3 py-3 text-muted">{s.adminName ?? 'Unassigned'}</td>
                    <td className="px-3 py-3 font-mono font-semibold text-on-surface">{s.staffCount}</td>
                    <td className="px-3 py-3">
                      <StatusBadge label={s.status} tone={s.status === 'Active' ? 'success' : 'neutral'} />
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setDetailModal({
                              title: s.supervisorName,
                              subtitle: `Ward Supervisor · ${s.supervisorCode}`,
                              rows: [
                                { label: 'Supervisor ID', value: s.supervisorCode },
                                { label: 'Contact Number', value: s.contactNumber },
                                { label: 'Email', value: s.email ?? '—' },
                                { label: 'Assigned Area / Ward', value: `${s.zoneLabel} (${s.wardCode} — ${s.wardName})` },
                                { label: 'Reporting Admin', value: s.adminName ? `${s.adminName} (${s.adminCode})` : 'Unassigned' },
                                { label: 'Assigned Staff Count', value: String(s.staffCount) },
                                { label: 'Status', value: s.status },
                              ],
                            })
                          }
                          className="rounded border border-border p-1.5 text-muted hover:bg-surface-muted hover:text-on-surface"
                          title="View"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditSup(s)}
                          className="rounded border border-border p-1.5 text-muted hover:bg-surface-muted hover:text-primary"
                          title="Edit"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSup(s)}
                          className="rounded border border-border p-1.5 text-muted hover:bg-danger-soft hover:text-danger"
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {supervisors.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-3 py-8 text-center text-muted">
                      No supervisor records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab: Admins */}
        {tab === 'admins' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-surface-muted/60 text-muted">
                <tr>
                  <th className="px-3 py-2.5">Admin ID</th>
                  <th className="px-3 py-2.5">Admin Name &amp; Email</th>
                  <th className="px-3 py-2.5">Role &amp; Responsibilities</th>
                  <th className="px-3 py-2.5">Supervisors</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {admins.map((a) => (
                  <tr key={a.id} className="hover:bg-surface-muted/30">
                    <td className="px-3 py-3 font-mono font-semibold text-on-surface">{a.adminCode}</td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-on-surface">{a.adminName}</p>
                      <p className="font-mono text-[11px] text-muted">{a.email}</p>
                    </td>
                    <td className="max-w-md px-3 py-3">
                      <p className="font-medium text-on-surface">{a.roleTitle}</p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-muted">{a.responsibilities}</p>
                    </td>
                    <td className="px-3 py-3 font-mono font-semibold text-on-surface">{a.supervisorsCount}</td>
                    <td className="px-3 py-3">
                      <StatusBadge label={a.status} tone={a.status === 'Active' ? 'success' : 'neutral'} />
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setDetailModal({
                              title: a.adminName,
                              subtitle: `Municipal Admin · ${a.adminCode}`,
                              rows: [
                                { label: 'Admin ID', value: a.adminCode },
                                { label: 'Email', value: a.email },
                                { label: 'Contact', value: a.contactNumber ?? '—' },
                                { label: 'Role', value: a.roleTitle },
                                { label: 'Responsibilities', value: a.responsibilities },
                                { label: 'Supervisors Reporting', value: String(a.supervisorsCount) },
                                { label: 'Status', value: a.status },
                              ],
                            })
                          }
                          className="rounded border border-border p-1.5 text-muted hover:bg-surface-muted hover:text-on-surface"
                          title="View"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditAdmin(a)}
                          className="rounded border border-border p-1.5 text-muted hover:bg-surface-muted hover:text-primary"
                          title="Edit"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteAdmin(a)}
                          className="rounded border border-border p-1.5 text-muted hover:bg-danger-soft hover:text-danger"
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab: Wards & Hierarchy */}
        {tab === 'wards' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {wards.map((ward) => {
              const wardSups = supervisors.filter((s) => s.wardId === ward.id);
              const wardStaff = staff.filter((st) => st.wardId === ward.id);
              return (
                <article
                  key={ward.id}
                  className="rounded-xl border border-border bg-background/50 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-primary">{ward.wardCode}</span>
                    <StatusBadge label={ward.zoneLabel} tone="info" />
                  </div>
                  <h3 className="mt-1.5 text-sm font-semibold text-on-surface">{ward.wardName}</h3>

                  <div className="mt-3 space-y-2 border-t border-border/70 pt-3 text-xs">
                    <div>
                      <p className="font-semibold text-muted">Supervisors ({ward.supervisorCount})</p>
                      {wardSups.length > 0 ? (
                        <ul className="mt-1 space-y-1">
                          {wardSups.map((s) => (
                            <li key={s.id} className="text-on-surface">
                              {s.supervisorName}{' '}
                              <span className="font-mono text-[10px] text-muted">({s.supervisorCode})</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-muted">None assigned</p>
                      )}
                    </div>
                    <div>
                      <p className="font-semibold text-muted">Collection Staff ({ward.staffCount})</p>
                      {wardStaff.length > 0 ? (
                        <ul className="mt-1 space-y-1">
                          {wardStaff.map((st) => (
                            <li key={st.id} className="flex items-center justify-between text-on-surface">
                              <span>{st.staffName}</span>
                              <StatusBadge
                                label={st.workStatus}
                                tone={st.workStatus === 'Active' ? 'success' : 'neutral'}
                              />
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-muted">None assigned</p>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* View Detail Modal */}
      {detailModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setDetailModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-border/70 pb-3">
              <div>
                <h3 className="text-base font-semibold text-on-surface">{detailModal.title}</h3>
                <p className="font-mono text-xs text-primary">{detailModal.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetailModal(null)}
                className="rounded-lg p-1 text-muted hover:bg-surface-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="mt-4 space-y-2.5 text-xs">
              {detailModal.rows.map((r) => (
                <div key={r.label} className="flex flex-col gap-0.5">
                  <dt className="font-medium text-muted">{r.label}</dt>
                  <dd className="font-medium text-on-surface">{r.value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setDetailModal(null)}
                className="rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-on-primary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Staff Add / Edit Modal */}
      {staffModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setStaffModalOpen(false)}
        >
          <form
            onSubmit={handleSaveStaff}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-on-surface">
                {editingStaff ? `Edit Staff · ${editingStaff.staffCode}` : 'Add Collection Staff'}
              </h3>
              <button type="button" onClick={() => setStaffModalOpen(false)} className="text-muted">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {!editingStaff && (
                <label className="text-xs font-medium text-on-surface">
                  Staff ID
                  <input
                    type="text"
                    required
                    value={stCode}
                    onChange={(e) => setStCode(e.target.value)}
                    placeholder="STF-W4-007"
                    className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs"
                  />
                </label>
              )}
              <label className="text-xs font-medium text-on-surface">
                Staff Name
                <input
                  type="text"
                  required
                  value={stName}
                  onChange={(e) => setStName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                />
              </label>
              <label className="text-xs font-medium text-on-surface">
                Contact Number
                <input
                  type="tel"
                  required
                  value={stPhone}
                  onChange={(e) => setStPhone(e.target.value)}
                  placeholder="+91 98220 00000"
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs"
                />
              </label>
              <label className="text-xs font-medium text-on-surface">
                Assigned Role
                <select
                  value={stRole}
                  onChange={(e) => setStRole(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                >
                  {STAFF_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-on-surface">
                Assigned Ward
                <select
                  required
                  value={stWardId}
                  onChange={(e) => setStWardId(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                >
                  {wards.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.zoneLabel} — {w.wardCode}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-on-surface">
                Assigned Supervisor
                <select
                  value={stSupervisorId}
                  onChange={(e) => setStSupervisorId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                >
                  <option value="">Unassigned</option>
                  {supervisors.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.supervisorName} ({s.zoneLabel})
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-on-surface">
                Work Status
                <select
                  value={stStatus}
                  onChange={(e) => setStStatus(e.target.value as WorkStatus)}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStaffModalOpen(false)}
                className="rounded-lg border border-border px-3 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingModal}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary disabled:opacity-60"
              >
                {savingModal ? 'Saving...' : 'Save Staff'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Supervisor Add / Edit Modal */}
      {supModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSupModalOpen(false)}
        >
          <form
            onSubmit={handleSaveSup}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-on-surface">
                {editingSup ? `Edit Supervisor · ${editingSup.supervisorCode}` : 'Add Supervisor'}
              </h3>
              <button type="button" onClick={() => setSupModalOpen(false)} className="text-muted">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {!editingSup && (
                <label className="text-xs font-medium text-on-surface">
                  Supervisor ID
                  <input
                    type="text"
                    required
                    value={spCode}
                    onChange={(e) => setSpCode(e.target.value)}
                    placeholder="SUP-W4-004"
                    className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs"
                  />
                </label>
              )}
              <label className="text-xs font-medium text-on-surface">
                Supervisor Name
                <input
                  type="text"
                  required
                  value={spName}
                  onChange={(e) => setSpName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                />
              </label>
              <label className="text-xs font-medium text-on-surface">
                Contact Number
                <input
                  type="tel"
                  required
                  value={spPhone}
                  onChange={(e) => setSpPhone(e.target.value)}
                  placeholder="+91 98220 00000"
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs"
                />
              </label>
              <label className="text-xs font-medium text-on-surface">
                Email (optional)
                <input
                  type="email"
                  value={spEmail}
                  onChange={(e) => setSpEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs"
                />
              </label>
              <label className="text-xs font-medium text-on-surface">
                Assigned Area / Ward
                <select
                  required
                  value={spWardId}
                  onChange={(e) => setSpWardId(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                >
                  {wards.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.zoneLabel} — {w.wardName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-on-surface">
                Reporting Admin
                <select
                  value={spAdminId}
                  onChange={(e) => setSpAdminId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                >
                  <option value="">Unassigned</option>
                  {admins.map((a) => (
                    <option key={a.id} value={String(a.id)}>
                      {a.adminName} ({a.adminCode})
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-on-surface">
                Status
                <select
                  value={spStatus}
                  onChange={(e) => setSpStatus(e.target.value as WorkStatus)}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSupModalOpen(false)}
                className="rounded-lg border border-border px-3 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingModal}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary disabled:opacity-60"
              >
                {savingModal ? 'Saving...' : 'Save Supervisor'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Add / Edit Modal */}
      {admModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setAdmModalOpen(false)}
        >
          <form
            onSubmit={handleSaveAdmin}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-on-surface">
                {editingAdm ? `Edit Admin · ${editingAdm.adminCode}` : 'Add Municipal Admin'}
              </h3>
              <button type="button" onClick={() => setAdmModalOpen(false)} className="text-muted">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {!editingAdm && (
                <label className="text-xs font-medium text-on-surface">
                  Admin ID
                  <input
                    type="text"
                    required
                    value={adCode}
                    onChange={(e) => setAdCode(e.target.value)}
                    placeholder="ADM-W4-002"
                    className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs"
                  />
                </label>
              )}
              <label className="text-xs font-medium text-on-surface">
                Admin Name
                <input
                  type="text"
                  required
                  value={adName}
                  onChange={(e) => setAdName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                />
              </label>
              <label className="text-xs font-medium text-on-surface">
                Email
                <input
                  type="email"
                  required
                  value={adEmail}
                  onChange={(e) => setAdEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs"
                />
              </label>
              <label className="text-xs font-medium text-on-surface">
                Contact Number (optional)
                <input
                  type="tel"
                  value={adPhone}
                  onChange={(e) => setAdPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs"
                />
              </label>
              <label className="text-xs font-medium text-on-surface">
                Role Title
                <input
                  type="text"
                  required
                  value={adRoleTitle}
                  onChange={(e) => setAdRoleTitle(e.target.value)}
                  placeholder="Deputy Sanitation Admin"
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                />
              </label>
              <label className="text-xs font-medium text-on-surface">
                Status
                <select
                  value={adStatus}
                  onChange={(e) => setAdStatus(e.target.value as WorkStatus)}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </label>
            </div>
            <label className="block text-xs font-medium text-on-surface">
              Responsibilities
              <textarea
                rows={3}
                required
                value={adResponsibilities}
                onChange={(e) => setAdResponsibilities(e.target.value)}
                placeholder="Describe municipal responsibilities..."
                className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
              />
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdmModalOpen(false)}
                className="rounded-lg border border-border px-3 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingModal}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary disabled:opacity-60"
              >
                {savingModal ? 'Saving...' : 'Save Admin'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
