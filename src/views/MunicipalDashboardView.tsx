import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardList,
  Edit3,
  MapPinned,
  MessageSquareWarning,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';
import { KpiCard } from '../components/KpiCard.tsx';
import { StatusBadge, type BadgeTone } from '../components/StatusBadge.tsx';
import {
  assignCorporationTask,
  assignWardOfficer,
  fetchCorporationAssignments,
  fetchCorporationDashboard,
  fetchCorporationWorkers,
  fetchWardOperations,
  linkWorkerAccount,
  updateCorporationAuthority,
  updateCorporationTaskStatus,
} from '../lib/corporationApi.ts';
import type {
  AuthUser,
  CorporationAssignmentsDirectory,
  CorporationDashboard,
  CorporationWardOperations,
  CorporationWorker,
  NavView,
} from '../types/waste.ts';

interface MunicipalDashboardViewProps {
  token: string | null;
  user: AuthUser | null;
  onNavigate: (view: NavView) => void;
}

const ROLE_TITLES: Record<AuthUser['role'], string> = {
  admin: 'Municipal Admin',
  operator: 'Ward Officer',
  worker: 'Collection Staff',
  citizen: 'Citizen',
};

function statusTone(status: string): BadgeTone {
  if (status === 'completed' || status === 'Resolved' || status === 'Operational') return 'success';
  if (status === 'accepted' || status === 'Triaged' || status === 'Dispatched') return 'info';
  if (status === 'cancelled' || status === 'Critical' || status === 'High') return 'danger';
  return 'warn';
}

export function MunicipalDashboardView({ token, user, onNavigate }: MunicipalDashboardViewProps) {
  const [dashboard, setDashboard] = useState<CorporationDashboard | null>(null);
  const [workers, setWorkers] = useState<CorporationWorker[]>([]);
  const [wardOps, setWardOps] = useState<CorporationWardOperations | null>(null);
  const [assignments, setAssignments] = useState<CorporationAssignmentsDirectory | null>(null);

  const [loading, setLoading] = useState(false);
  const [busyTask, setBusyTask] = useState<number | null>(null);
  const [busyBinding, setBusyBinding] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Corporation Authority editor (Municipal Admin only)
  const [editingCorp, setEditingCorp] = useState(false);
  const [savingCorp, setSavingCorp] = useState(false);
  const [corpName, setCorpName] = useState('');
  const [headName, setHeadName] = useState('');
  const [headTitle, setHeadTitle] = useState('');
  const [corpPhone, setCorpPhone] = useState('');
  const [corpEmail, setCorpEmail] = useState('');
  const [corpAddress, setCorpAddress] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!token || !user) return;
      setLoading(true);
      setError(null);
      try {
        const result = await fetchCorporationDashboard(token, signal);
        if (signal?.aborted) return;
        setDashboard(result.dashboard);
        setCorpName(result.dashboard.corporation.corporationName);
        setHeadName(result.dashboard.corporation.authorityHeadName);
        setHeadTitle(result.dashboard.corporation.authorityHeadTitle);
        setCorpPhone(result.dashboard.corporation.contactPhone);
        setCorpEmail(result.dashboard.corporation.contactEmail);
        setCorpAddress(result.dashboard.corporation.headquartersAddress);

        if (user.role === 'admin' || user.role === 'operator') {
          const directory = await fetchCorporationWorkers(token, signal);
          if (!signal?.aborted) setWorkers(directory.workers);
        }

        if (user.role === 'operator') {
          const ops = await fetchWardOperations(token, undefined, signal);
          if (!signal?.aborted) setWardOps(ops);
        } else {
          setWardOps(null);
        }

        if (user.role === 'admin') {
          const dir = await fetchCorporationAssignments(token, signal);
          if (!signal?.aborted) setAssignments(dir);
        } else {
          setAssignments(null);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'Could not load municipal dashboard');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [token, user],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function handleSaveCorporation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setSavingCorp(true);
    setError(null);
    setNotice(null);
    try {
      await updateCorporationAuthority(token, {
        corporationName: corpName.trim(),
        authorityHeadName: headName.trim(),
        authorityHeadTitle: headTitle.trim(),
        contactPhone: corpPhone.trim(),
        contactEmail: corpEmail.trim(),
        headquartersAddress: corpAddress.trim(),
      });
      setEditingCorp(false);
      setNotice('Municipal Corporation authority details updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update Municipal Corporation details');
    } finally {
      setSavingCorp(false);
    }
  }

  async function assignTask(pickupId: number, workerId: number) {
    if (!token) return;
    setBusyTask(pickupId);
    setError(null);
    setNotice(null);
    try {
      await assignCorporationTask(token, pickupId, workerId);
      setNotice('Collection task assigned to staff.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not assign collection task');
    } finally {
      setBusyTask(null);
    }
  }

  async function setTaskStatus(pickupId: number, status: 'accepted' | 'completed') {
    if (!token) return;
    setBusyTask(pickupId);
    setError(null);
    setNotice(null);
    try {
      await updateCorporationTaskStatus(token, pickupId, status);
      setNotice(status === 'completed' ? 'Pickup marked complete.' : 'Pickup accepted.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update pickup status');
    } finally {
      setBusyTask(null);
    }
  }

  async function handleWardAssignment(userId: number, wardId: number) {
    if (!token) return;
    setBusyBinding(userId);
    setError(null);
    setNotice(null);
    try {
      const updated = await assignWardOfficer(token, userId, wardId);
      setAssignments(updated);
      setNotice('Ward Officer assignment updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not assign ward officer');
    } finally {
      setBusyBinding(null);
    }
  }

  async function handleWorkerLink(userId: number, workerId: number) {
    if (!token) return;
    setBusyBinding(userId);
    setError(null);
    setNotice(null);
    try {
      const updated = await linkWorkerAccount(token, userId, workerId);
      setAssignments(updated);
      setNotice('Collection Staff account linked to worker profile.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not link worker account');
    } finally {
      setBusyBinding(null);
    }
  }

  if (!user || !token) {
    return (
      <section className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">
          Municipal Corporation
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-on-surface">
          Municipal Corporation Management Module
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Sign in as Municipal Admin, Ward Officer, Collection Staff, or Citizen to open your
          role-based dashboard for ward operations, pickups, and collection tracking.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('auth')}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary"
        >
          Sign in <ArrowRight className="h-4 w-4" />
        </button>
      </section>
    );
  }

  const totals = dashboard?.totals;
  const tasks = dashboard?.assignedTasks ?? [];
  const canAssign = user.role === 'admin' || user.role === 'operator';
  const canUpdate = user.role === 'admin' || user.role === 'operator' || user.role === 'worker';

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border bg-surface p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              Municipal Corporation Management
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-on-surface">
              {dashboard?.corporation.corporationName ?? 'Municipal Operations'}
            </h1>
            <p className="mt-1 text-sm text-muted">
              {ROLE_TITLES[user.role]} dashboard · {user.fullName}
            </p>
            {dashboard?.corporation && (
              <p className="mt-2 text-xs text-muted">
                Head Authority: <span className="font-medium text-on-surface">{dashboard.corporation.authorityHeadName}</span> ({dashboard.corporation.authorityHeadTitle}) · {dashboard.corporation.contactPhone} · {dashboard.corporation.contactEmail}
              </p>
            )}
            {dashboard?.assignedWard && (
              <p className="mt-2 text-sm text-muted">
                Assigned ward:{' '}
                <span className="font-medium text-on-surface">
                  {dashboard.assignedWard.wardCode} · {dashboard.assignedWard.wardName} ({dashboard.assignedWard.zoneLabel})
                </span>
              </p>
            )}
            {dashboard?.linkedWorker && (
              <p className="mt-2 text-sm text-muted">
                Staff profile:{' '}
                <span className="font-medium text-on-surface">
                  {dashboard.linkedWorker.workerCode} · {dashboard.linkedWorker.vehicleCode} ({dashboard.linkedWorker.zone})
                </span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => setEditingCorp((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-on-surface hover:bg-surface-muted"
              >
                <Edit3 className="h-4 w-4" />
                {editingCorp ? 'Cancel Edit' : 'Edit Authority'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-on-surface hover:bg-surface-muted disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        {editingCorp && user.role === 'admin' && (
          <form onSubmit={handleSaveCorporation} className="mt-5 grid gap-3 rounded-xl border border-border bg-surface-muted/40 p-4 sm:grid-cols-2">
            <label className="block space-y-1 text-xs font-medium text-on-surface">
              <span>Corporation Name</span>
              <input
                type="text"
                required
                value={corpName}
                onChange={(e) => setCorpName(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-on-surface">
              <span>Authority Head Name</span>
              <input
                type="text"
                required
                value={headName}
                onChange={(e) => setHeadName(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-on-surface">
              <span>Authority Head Title</span>
              <input
                type="text"
                required
                value={headTitle}
                onChange={(e) => setHeadTitle(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-on-surface">
              <span>Contact Phone</span>
              <input
                type="text"
                required
                value={corpPhone}
                onChange={(e) => setCorpPhone(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-on-surface">
              <span>Contact Email</span>
              <input
                type="email"
                required
                value={corpEmail}
                onChange={(e) => setCorpEmail(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-on-surface">
              <span>Headquarters Address</span>
              <input
                type="text"
                required
                value={corpAddress}
                onChange={(e) => setCorpAddress(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface"
              />
            </label>
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={savingCorp}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-50"
              >
                {savingCorp ? 'Saving...' : 'Save Corporation Details'}
              </button>
            </div>
          </form>
        )}

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="mt-4 rounded-lg border border-primary/20 bg-primary-soft px-3 py-2 text-sm text-primary">
            {notice}
          </p>
        )}
      </section>

      {dashboard && (
        <>
          {user.role === 'citizen' ? (
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <KpiCard
                label="My Submitted Complaints"
                value={String(dashboard.myComplaintsCount ?? 0)}
                detail="Tracked under your citizen account"
                icon={MessageSquareWarning}
                tone="warn"
              />
              <KpiCard
                label="QR Pickup & Live GPS"
                value="Ready"
                detail="Scan household QR to request & track pickup"
                icon={Truck}
                tone="primary"
              />
              <KpiCard
                label="Role Scope"
                value="Citizen"
                detail="Submit pickup requests & track status"
                icon={ShieldCheck}
                tone="info"
              />
            </section>
          ) : (
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <KpiCard
                label="Wards in scope"
                value={String(totals?.wards ?? 0)}
                detail={user.role === 'operator' ? 'Assigned ward only' : 'All municipal wards'}
                icon={Building2}
                tone="info"
              />
              <KpiCard
                label="Registered users"
                value={String(totals?.users ?? 0)}
                detail={user.role === 'admin' ? 'All system accounts' : 'Admin directory'}
                icon={Users}
                tone="neutral"
              />
              <KpiCard
                label="Smart bins"
                value={String(totals?.smartBins ?? 0)}
                detail={`${totals?.criticalBins ?? 0} need attention`}
                icon={MapPinned}
                tone={totals?.criticalBins ? 'warn' : 'primary'}
              />
              <KpiCard
                label="Open complaints"
                value={String(totals?.openComplaints ?? 0)}
                detail="Open, triaged, or dispatched"
                icon={MessageSquareWarning}
                tone="warn"
              />
              <KpiCard
                label="Pickup requests"
                value={String((totals?.pendingPickups ?? 0) + (totals?.acceptedPickups ?? 0))}
                detail={`${totals?.pendingPickups ?? 0} pending · ${totals?.acceptedPickups ?? 0} assigned`}
                icon={Truck}
                tone="primary"
              />
            </section>
          )}

          {dashboard.wardSnapshots.length > 0 && (
            <section className="overflow-hidden rounded-xl border border-border bg-surface">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <div>
                  <h2 className="text-sm font-semibold text-on-surface">Ward operations</h2>
                  <p className="text-xs text-muted">
                    {user.role === 'operator'
                      ? 'Strictly scoped to your assigned ward'
                      : 'Live summaries for all municipal wards'}
                  </p>
                </div>
                {user.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('staff')}
                    className="text-xs font-medium text-primary"
                  >
                    Staff directory
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[650px] text-left text-sm">
                  <thead className="bg-surface-muted/60 text-xs uppercase text-muted">
                    <tr>
                      <th className="px-4 py-3">Ward</th>
                      <th className="px-4 py-3">Bins</th>
                      <th className="px-4 py-3">Complaints</th>
                      <th className="px-4 py-3">Pickups</th>
                      <th className="px-4 py-3">Households</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {dashboard.wardSnapshots.map((ward) => (
                      <tr key={ward.wardId}>
                        <td className="px-4 py-3">
                          <span className="font-medium text-on-surface">{ward.wardCode}</span>
                          <span className="ml-2 text-muted">{ward.wardName}</span>
                        </td>
                        <td className="px-4 py-3 text-on-surface">
                          {ward.binsTotal}
                          <span className="ml-1 text-xs text-muted">({ward.binsCritical} critical)</span>
                        </td>
                        <td className="px-4 py-3 text-on-surface">{ward.complaintsOpen}</td>
                        <td className="px-4 py-3 text-on-surface">
                          {ward.pickupsPending + ward.pickupsAccepted}
                          <span className="ml-1 text-xs text-muted">active</span>
                        </td>
                        <td className="px-4 py-3 text-on-surface">{ward.householdsCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Ward Officer: Assigned Ward Bins & Complaints */}
          {user.role === 'operator' && wardOps && (
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="overflow-hidden rounded-xl border border-border bg-surface">
                <div className="flex items-center gap-2 border-b border-border px-4 py-3">
                  <Trash2 className="h-4 w-4 text-primary" />
                  <h2 className="text-sm font-semibold text-on-surface">
                    Smart Bins in {wardOps.ward?.wardCode ?? 'Assigned Ward'}
                  </h2>
                </div>
                <div className="divide-y divide-border">
                  {(wardOps.bins ?? []).length === 0 ? (
                    <p className="p-4 text-xs text-muted">No smart bins registered in this ward.</p>
                  ) : (
                    (wardOps.bins ?? []).map((bin) => (
                      <div key={bin.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-on-surface">
                            {bin.binCode} · {bin.location}
                          </p>
                          <p className="text-muted">
                            {bin.stream} · Fill {bin.fillPercent}%
                          </p>
                        </div>
                        <StatusBadge label={bin.status} tone={statusTone(bin.status)} />
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="overflow-hidden rounded-xl border border-border bg-surface">
                <div className="flex items-center gap-2 border-b border-border px-4 py-3">
                  <MessageSquareWarning className="h-4 w-4 text-warn" />
                  <h2 className="text-sm font-semibold text-on-surface">
                    Complaints in {wardOps.ward?.wardCode ?? 'Assigned Ward'}
                  </h2>
                </div>
                <div className="divide-y divide-border">
                  {(wardOps.complaints ?? []).length === 0 ? (
                    <p className="p-4 text-xs text-muted">No complaints recorded in this ward.</p>
                  ) : (
                    (wardOps.complaints ?? []).map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-on-surface">
                            {c.ticketNo} · {c.category}
                          </p>
                          <p className="truncate text-muted">{c.location}</p>
                        </div>
                        <StatusBadge label={c.status} tone={statusTone(c.status)} />
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          )}

          {/* Collection Requests Queue */}
          <section className="overflow-hidden rounded-xl border border-border bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-on-surface">
                  {user.role === 'citizen'
                    ? 'Pickup requests'
                    : user.role === 'worker'
                      ? 'My assigned pickups'
                      : 'Collection requests'}
                </h2>
                <p className="text-xs text-muted">
                  QR household identity and live location status are retained
                </p>
              </div>
              {user.role === 'citizen' && (
                <button
                  type="button"
                  onClick={() => onNavigate('citizen')}
                  className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-on-primary"
                >
                  Request &amp; track a pickup
                </button>
              )}
            </div>
            {tasks.length === 0 ? (
              <div className="p-6 text-center">
                <ClipboardList className="mx-auto h-7 w-7 text-muted" />
                <p className="mt-2 text-sm font-medium text-on-surface">
                  {user.role === 'citizen'
                    ? 'Submit and track your household pickup requests in the Citizen Portal.'
                    : 'No pickup requests in your current queue.'}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {user.role === 'citizen'
                    ? 'Use your household QR code to request a pickup, share live GPS, and track collection status.'
                    : 'New requests will appear as they are submitted.'}
                </p>
                {user.role === 'citizen' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('citizen')}
                    className="mt-3 text-sm font-medium text-primary"
                  >
                    Open Citizen Portal
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-border">
                {tasks.map((task) => {
                  const zoneWorkers = workers.filter((worker) => worker.zone === task.zone);
                  const selectableWorkers = zoneWorkers.length > 0 ? zoneWorkers : workers;
                  return (
                    <article
                      key={task.id}
                      className="space-y-3 p-4 sm:flex sm:items-center sm:justify-between sm:gap-4 sm:space-y-0"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-primary">
                            {task.requestCode}
                          </span>
                          <StatusBadge label={task.status} tone={statusTone(task.status)} />
                          {task.locationSharingActive && (
                            <StatusBadge label="GPS sharing" tone="info" />
                          )}
                        </div>
                        <p className="mt-1 text-sm font-medium text-on-surface">
                          {task.residentName} · {task.householdCode} · {task.wasteType}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {task.address} · {task.zone}
                          {task.assignedWorkerName ? ` · ${task.assignedWorkerName}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {canAssign && task.status !== 'completed' && task.status !== 'cancelled' && (
                          <select
                            aria-label={`Assign ${task.requestCode} to staff`}
                            disabled={busyTask === task.id || selectableWorkers.length === 0}
                            value={task.assignedWorkerId ?? ''}
                            onChange={(event) => {
                              const id = Number(event.target.value);
                              if (id) void assignTask(task.id, id);
                            }}
                            className="rounded-lg border border-border bg-surface px-2.5 py-2 text-xs text-on-surface"
                          >
                            <option value="">Assign staff…</option>
                            {selectableWorkers.map((worker) => (
                              <option key={worker.id} value={worker.id}>
                                {worker.fullName} · {worker.workerCode}
                              </option>
                            ))}
                          </select>
                        )}
                        {canUpdate && task.status !== 'completed' && task.status !== 'cancelled' && (
                          <button
                            type="button"
                            disabled={busyTask === task.id}
                            onClick={() =>
                              void setTaskStatus(
                                task.id,
                                task.status === 'pending' ? 'accepted' : 'completed',
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-on-surface hover:bg-surface-muted disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {task.status === 'pending' ? 'Accept' : 'Complete'}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Municipal Admin: Ward Officer & Collection Staff Account Assignments */}
          {user.role === 'admin' && assignments && (
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="overflow-hidden rounded-xl border border-border bg-surface">
                <div className="border-b border-border px-4 py-3">
                  <h2 className="text-sm font-semibold text-on-surface">Ward Officer Assignments</h2>
                  <p className="text-xs text-muted">
                    Bind Ward Officer accounts to their managed ward
                  </p>
                </div>
                <div className="divide-y divide-border">
                  {assignments.officers.length === 0 ? (
                    <p className="p-4 text-xs text-muted">No Ward Officer accounts found.</p>
                  ) : (
                    assignments.officers.map((officer) => (
                      <div key={officer.userId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-on-surface">{officer.fullName}</p>
                          <p className="truncate text-[11px] text-muted">{officer.email}</p>
                        </div>
                        <select
                          aria-label={`Assign ward for ${officer.fullName}`}
                          disabled={busyBinding === officer.userId}
                          value={officer.wardId ?? ''}
                          onChange={(e) => {
                            const wardId = Number(e.target.value);
                            if (wardId) void handleWardAssignment(officer.userId, wardId);
                          }}
                          className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface"
                        >
                          <option value="">Select ward…</option>
                          {assignments.wards.map((ward) => (
                            <option key={ward.id} value={ward.id}>
                              {ward.wardCode} · {ward.wardName}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="overflow-hidden rounded-xl border border-border bg-surface">
                <div className="border-b border-border px-4 py-3">
                  <h2 className="text-sm font-semibold text-on-surface">Collection Staff Profile Links</h2>
                  <p className="text-xs text-muted">
                    Link Collection Staff login accounts to active worker profiles
                  </p>
                </div>
                <div className="divide-y divide-border">
                  {assignments.workerAccounts.length === 0 ? (
                    <p className="p-4 text-xs text-muted">No Collection Staff accounts found.</p>
                  ) : (
                    assignments.workerAccounts.map((acct) => (
                      <div key={acct.userId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-on-surface">{acct.fullName}</p>
                          <p className="truncate text-[11px] text-muted">{acct.email}</p>
                        </div>
                        <select
                          aria-label={`Link worker profile for ${acct.fullName}`}
                          disabled={busyBinding === acct.userId}
                          value={acct.workerId ?? ''}
                          onChange={(e) => {
                            const workerId = Number(e.target.value);
                            if (workerId) void handleWorkerLink(acct.userId, workerId);
                          }}
                          className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface"
                        >
                          <option value="">Select worker…</option>
                          {assignments.workers.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.workerCode} · {w.fullName} ({w.zone})
                            </option>
                          ))}
                        </select>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          )}

          {/* 5-Tier Municipal Hierarchy */}
          <section className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold text-on-surface">Municipal hierarchy</h2>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
              {dashboard.hierarchy.map((tier) => (
                <div key={tier.level} className="rounded-lg border border-border bg-surface-muted/40 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                    Level {tier.level}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-on-surface">{tier.label}</p>
                  <p className="mt-1 text-xs text-muted">
                    {tier.count} {tier.count === 1 ? 'account' : 'accounts'}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Role-filtered Quick Links */}
          <section className="rounded-xl border border-border bg-surface p-4">
            <h2 className="text-sm font-semibold text-on-surface">Open a management area</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {user.role === 'admin' && (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate('auth')}
                    className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-on-surface hover:bg-surface-muted"
                  >
                    Users &amp; accounts
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('staff')}
                    className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-on-surface hover:bg-surface-muted"
                  >
                    Staff &amp; supervisors
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('bins')}
                    className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-on-surface hover:bg-surface-muted"
                  >
                    Smart bins &amp; QR
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('complaints')}
                    className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-on-surface hover:bg-surface-muted"
                  >
                    Complaints
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('dispatch')}
                    className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-on-surface hover:bg-surface-muted"
                  >
                    Dispatch
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('tracking')}
                    className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-on-surface hover:bg-surface-muted"
                  >
                    Live GPS tracking
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('overview')}
                    className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-on-surface hover:bg-surface-muted"
                  >
                    Reports &amp; overview
                  </button>
                </>
              )}
              {user.role === 'citizen' && (
                <button
                  type="button"
                  onClick={() => onNavigate('citizen')}
                  className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-on-surface hover:bg-surface-muted"
                >
                  Citizen pickup portal
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('auth')}
                className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-on-surface hover:bg-surface-muted"
              >
                My profile &amp; sessions
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
