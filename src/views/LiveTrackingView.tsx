import {
  CheckCircle2,
  Clock,
  LogOut,
  MapPin,
  Radio,
  RefreshCw,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminAccessCard } from '../components/AdminAccessCard.tsx';
import { KpiCard } from '../components/KpiCard.tsx';
import { LiveTrackingMap } from '../components/LiveTrackingMap.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import {
  assignPickupWorker,
  CollectionsApiError,
  fetchAdminPickupDetail,
  fetchAdminPickups,
  fetchWorkers,
  updatePickupStatus,
} from '../lib/collectionsApi.ts';
import type {
  AdminPickupRecord,
  LocationPoint,
  PickupStatus,
  WorkerRecord,
} from '../types/waste.ts';

interface LiveTrackingViewProps {
  adminToken: string | null;
  onAdminAuthenticated: (token: string) => void;
  onAdminLogout: () => void;
}

const STATUS_BADGE_TONE: Record<PickupStatus, 'danger' | 'info' | 'success' | 'neutral'> = {
  pending: 'danger',
  accepted: 'info',
  completed: 'success',
  cancelled: 'neutral',
};

const POLL_MS = 5000;

export function LiveTrackingView({
  adminToken,
  onAdminAuthenticated,
  onAdminLogout,
}: LiveTrackingViewProps) {
  const [pickups, setPickups] = useState<AdminPickupRecord[]>([]);
  const [workers, setWorkers] = useState<WorkerRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | PickupStatus>('all');
  const [selectedPickupId, setSelectedPickupId] = useState<number | null>(null);
  const [selectedHistory, setSelectedHistory] = useState<LocationPoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [workerSelection, setWorkerSelection] = useState<Record<number, number>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadData = useCallback(
    async (signal?: AbortSignal) => {
      if (!adminToken) {
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const [pickupRes, workerRes] = await Promise.all([
          fetchAdminPickups(adminToken, 'all', signal),
          fetchWorkers(adminToken, signal),
        ]);
        if (signal?.aborted) return;

        setPickups(pickupRes.pickups);
        setWorkers(workerRes.workers);

        setWorkerSelection((prev) => {
          const next = { ...prev };
          const defaultWorkerId = workerRes.workers[0]?.id;
          for (const p of pickupRes.pickups) {
            if (p.assignedWorkerId) {
              next[p.id] = p.assignedWorkerId;
            } else if (!next[p.id] && defaultWorkerId) {
              next[p.id] = defaultWorkerId;
            }
          }
          return next;
        });

        setSelectedPickupId((prev) => {
          if (prev !== null && pickupRes.pickups.some((p) => p.id === prev)) {
            return prev;
          }
          const firstLive = pickupRes.pickups.find(
            (p) => p.locationSharingActive && p.latestLocation !== null,
          );
          const firstLocated = pickupRes.pickups.find((p) => p.latestLocation !== null);
          return firstLive?.id ?? firstLocated?.id ?? null;
        });
      } catch (err) {
        if (signal?.aborted) return;
        if (err instanceof CollectionsApiError && err.status === 401) {
          onAdminLogout();
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to fetch pickup tracking data.');
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [adminToken, onAdminLogout],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadData(controller.signal);

    if (!adminToken || !autoRefresh) {
      return () => controller.abort();
    }

    const timer = window.setInterval(() => {
      void loadData();
    }, POLL_MS);

    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [adminToken, autoRefresh, loadData]);

  useEffect(() => {
    if (!adminToken || selectedPickupId === null) {
      setSelectedHistory([]);
      return;
    }

    const controller = new AbortController();
    fetchAdminPickupDetail(adminToken, selectedPickupId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setSelectedHistory(res.pickup.locationHistory);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSelectedHistory([]);
        }
      });

    return () => controller.abort();
  }, [adminToken, selectedPickupId, pickups]);

  const handleAssignWorker = async (pickupId: number) => {
    if (!adminToken) return;
    const workerId = workerSelection[pickupId];
    if (!workerId) return;
    setBusyId(pickupId);
    setError(null);
    try {
      const { pickup } = await assignPickupWorker(adminToken, pickupId, workerId);
      setPickups((prev) => prev.map((p) => (p.id === pickupId ? pickup : p)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign worker.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (pickupId: number, status: PickupStatus) => {
    if (!adminToken) return;
    setBusyId(pickupId);
    setError(null);
    try {
      const { pickup } = await updatePickupStatus(adminToken, pickupId, status);
      setPickups((prev) => prev.map((p) => (p.id === pickupId ? pickup : p)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update pickup status.');
    } finally {
      setBusyId(null);
    }
  };

  if (!adminToken) {
    return (
      <div className="space-y-5">
        <AdminAccessCard
          title="Admin Authentication Required for Live Location Tracking"
          description="Citizen GPS coordinates and pickup addresses are strictly protected and never exposed publicly. Sign in with your admin access key to view requests on the live map and assign collection workers."
          onAuthenticated={onAdminAuthenticated}
        />
      </div>
    );
  }

  const pendingCount = pickups.filter((p) => p.status === 'pending').length;
  const acceptedCount = pickups.filter((p) => p.status === 'accepted').length;
  const completedCount = pickups.filter((p) => p.status === 'completed').length;
  const liveSharingCount = pickups.filter((p) => p.locationSharingActive).length;

  const filteredPickups = pickups.filter(
    (p) => statusFilter === 'all' || p.status === statusFilter,
  );
  const selectedPickup = pickups.find((p) => p.id === selectedPickupId) ?? null;

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2.5 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium ${
              liveSharingCount > 0
                ? 'border-primary/25 bg-primary-soft text-primary'
                : 'border-border bg-surface-muted text-muted'
            }`}
          >
            <Radio className={`h-3.5 w-3.5 ${liveSharingCount > 0 ? 'animate-pulse' : ''}`} />
            {liveSharingCount} Live GPS Stream{liveSharingCount === 1 ? '' : 's'}
          </span>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-muted">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="rounded border-border accent-primary"
            />
            <span>Auto-refresh (5s)</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-on-surface hover:bg-surface-muted disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Now</span>
          </button>
          <button
            type="button"
            onClick={onAdminLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted hover:bg-surface-muted hover:text-on-surface"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Lock</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-danger/25 bg-danger-soft px-4 py-3 text-xs font-medium text-danger">
          {error}
        </div>
      )}

      {/* KPI Row */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Pending Pickups"
          value={String(pendingCount)}
          detail="Awaiting worker assignment"
          icon={Clock}
          tone={pendingCount > 0 ? 'danger' : 'primary'}
        />
        <KpiCard
          label="Accepted / Assigned"
          value={String(acceptedCount)}
          detail="Worker assigned for collection"
          icon={Truck}
          tone="info"
        />
        <KpiCard
          label="Completed Pickups"
          value={String(completedCount)}
          detail="GPS sharing auto-stopped"
          icon={CheckCircle2}
          tone="primary"
        />
        <KpiCard
          label="Active Live GPS"
          value={String(liveSharingCount)}
          detail="Explicit citizen consent active"
          icon={MapPin}
          tone={liveSharingCount > 0 ? 'warn' : 'neutral'}
        />
      </section>

      {/* Interactive Live Map */}
      <section className="space-y-3 rounded-xl border border-border bg-surface p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-on-surface">
              Interactive Live Location Map (OpenStreetMap)
            </h2>
            <p className="text-xs text-muted">
              Only citizens who explicitly granted GPS permission appear on this map.
              Tracking stops automatically when sharing ends or pickup is completed.
            </p>
          </div>
          {selectedPickup?.latestLocation && (
            <div className="rounded-lg border border-border bg-surface-muted/60 px-3 py-1.5 font-mono text-[11px] text-on-surface">
              {selectedPickup.householdCode}: {selectedPickup.latestLocation.latitude.toFixed(5)},{' '}
              {selectedPickup.latestLocation.longitude.toFixed(5)}
              {selectedHistory.length >= 2 && ` · ${selectedHistory.length} pts`}
            </div>
          )}
        </div>

        <LiveTrackingMap
          pickups={filteredPickups}
          selectedPickupId={selectedPickupId}
          selectedHistory={selectedHistory}
          onSelectPickup={setSelectedPickupId}
        />
      </section>

      {/* Pickup Requests Queue */}
      <section className="space-y-4 rounded-xl border border-border bg-surface p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold text-on-surface">
            QR Pickup Requests ({filteredPickups.length})
          </h2>

          <div className="flex flex-wrap gap-1.5">
            {(['all', 'pending', 'accepted', 'completed', 'cancelled'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                  statusFilter === status
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-border bg-surface text-muted hover:bg-surface-muted hover:text-on-surface'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {filteredPickups.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-surface-muted/30 px-6 py-10 text-center">
            <MapPin className="mx-auto h-7 w-7 text-muted" />
            <p className="mt-2 text-sm font-medium text-on-surface">
              No pickup requests yet
            </p>
            <p className="mt-1 text-xs text-muted">
              Open a Household QR Code in <strong>Smart Bins</strong> and submit a request from the{' '}
              <strong>Citizen Portal</strong> to see live requests and GPS tracking here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {filteredPickups.map((pickup) => {
              const isSelected = pickup.id === selectedPickupId;
              const isClosed = pickup.status === 'completed' || pickup.status === 'cancelled';
              const updatedTime = pickup.locationUpdatedAt
                ? new Date(pickup.locationUpdatedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })
                : null;

              return (
                <article
                  key={pickup.id}
                  onClick={() => setSelectedPickupId(pickup.id)}
                  className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                    isSelected
                      ? 'border-primary bg-primary-soft/20'
                      : 'border-border bg-background/40 hover:border-primary/40'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-on-surface">
                          {pickup.householdCode}
                        </span>
                        <span className="font-mono text-xs font-semibold text-primary">
                          BIN: {pickup.binCode}
                        </span>
                        <StatusBadge
                          label={pickup.status}
                          tone={STATUS_BADGE_TONE[pickup.status]}
                        />
                      </div>
                      <p className="mt-1 text-xs font-medium text-on-surface">
                        {pickup.residentName} · <span className="text-muted">{pickup.zone}</span>
                      </p>
                      <p className="text-[11px] text-muted">{pickup.address}</p>
                    </div>

                    <div className="text-right">
                      <span className="font-mono text-[11px] text-muted">
                        {pickup.requestCode}
                      </span>
                      <div className="mt-1">
                        <StatusBadge
                          label={
                            pickup.locationSharingActive
                              ? 'Live GPS Active'
                              : pickup.latestLocation
                                ? 'GPS Stopped'
                                : 'No GPS Shared'
                          }
                          tone={
                            pickup.locationSharingActive
                              ? 'success'
                              : pickup.latestLocation
                                ? 'neutral'
                                : 'warn'
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-2 rounded-lg border border-border/70 bg-surface p-3 text-xs sm:grid-cols-2">
                    <div>
                      <span className="text-muted">Waste Type:</span>{' '}
                      <strong className="text-on-surface">{pickup.wasteType}</strong>
                      {pickup.notes && (
                        <p className="mt-0.5 text-[11px] text-muted">Note: {pickup.notes}</p>
                      )}
                    </div>
                    <div className="font-mono text-[11px]">
                      {pickup.latestLocation ? (
                        <>
                          <p className="text-on-surface">
                            {pickup.latestLocation.latitude.toFixed(6)},{' '}
                            {pickup.latestLocation.longitude.toFixed(6)}
                          </p>
                          <p className="text-muted">
                            Updated {updatedTime}
                            {pickup.latestLocation.accuracyMeters !== null
                              ? ` · ±${pickup.latestLocation.accuracyMeters}m`
                              : ''}
                          </p>
                        </>
                      ) : (
                        <p className="font-sans text-muted">
                          Waiting for citizen GPS consent
                        </p>
                      )}
                    </div>
                  </div>

                  <div
                    className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!isClosed ? (
                      <>
                        <select
                          value={workerSelection[pickup.id] ?? ''}
                          onChange={(e) =>
                            setWorkerSelection((prev) => ({
                              ...prev,
                              [pickup.id]: Number(e.target.value),
                            }))
                          }
                          className="min-w-[160px] flex-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
                        >
                          {workers.map((worker) => (
                            <option key={worker.id} value={worker.id}>
                              {worker.fullName} ({worker.zone} · {worker.vehicleCode})
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={busyId === pickup.id || !workerSelection[pickup.id]}
                          onClick={() => void handleAssignWorker(pickup.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-info-soft px-3 py-1.5 text-xs font-semibold text-info transition-colors hover:bg-info hover:text-white disabled:opacity-60"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          <span>
                            {pickup.assignedWorkerId ? 'Reassign' : 'Assign Worker'}
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={busyId === pickup.id}
                          onClick={() => void handleStatusChange(pickup.id, 'completed')}
                          className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Mark Completed</span>
                        </button>

                        <button
                          type="button"
                          disabled={busyId === pickup.id}
                          onClick={() => void handleStatusChange(pickup.id, 'cancelled')}
                          className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted hover:bg-danger-soft hover:text-danger disabled:opacity-60"
                          title="Cancel request and stop tracking"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <div className="flex w-full items-center justify-between text-xs text-muted">
                        <span>
                          {pickup.assignedWorkerName
                            ? `Collected by ${pickup.assignedWorkerName} (${pickup.assignedVehicleCode ?? ''})`
                            : 'No worker assigned'}
                        </span>
                        <span className="font-mono text-[11px]">
                          GPS sharing closed
                        </span>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
