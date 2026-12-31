import {
  CheckCircle2,
  Clock,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import garbageTruckImg from '../assets/images/garbage-truck.jpg';
import { SparkBar } from '../components/SparkBar.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import {
  addDispatchStop,
  cancelDispatchRoute,
  createDispatchRoute,
  deleteDispatchRoute,
  dispatchStatusTone,
  fetchDispatchOverview,
  fetchDispatchRouteDetail,
  settleDispatchStop,
  startDispatchRoute,
  completeDispatchRoute,
} from '../lib/dispatchApi.ts';
import { formatRelativeTime } from '../lib/request.ts';
import type {
  AuthUser,
  DispatchRouteDetail,
  DispatchRouteRecord,
  DispatchRouteStatus,
  DispatchSummary,
  HouseholdRecord,
  SmartBinRecord,
} from '../types/waste.ts';

interface DispatchViewProps {
  authToken: string | null;
  currentUser: AuthUser | null;
  smartBins: SmartBinRecord[];
  households: HouseholdRecord[];
}

const STATUS_FILTERS: Array<'All' | DispatchRouteStatus> = [
  'All',
  'Scheduled',
  'En Route',
  'Completed',
  'Cancelled',
];

function routeProgress(route: DispatchRouteRecord): number {
  if (route.stopsCount <= 0) return 0;
  return Math.round((route.completedStops / route.stopsCount) * 100);
}

function RouteCard({
  route,
  onReload,
  authToken,
  isStaff,
  isManager,
  isAdmin,
  smartBins,
  households,
}: {
  route: DispatchRouteDetail | DispatchRouteRecord;
  onReload: () => void;
  authToken: string;
  isStaff: boolean;
  isManager: boolean;
  isAdmin: boolean;
  smartBins: SmartBinRecord[];
  households: HouseholdRecord[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState<DispatchRouteDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stopTarget, setStopTarget] = useState('');

  const stops = detail?.stops ?? ('stops' in route ? route.stops : undefined);

  const loadDetail = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const res = await fetchDispatchRouteDetail(route.id, signal);
        if (!signal?.aborted) {
          setDetail(res.route);
        }
      } catch {
        // Card keeps showing the route summary if detail cannot load.
      }
    },
    [route.id],
  );

  useEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();
    void loadDetail(controller.signal);
    return () => controller.abort();
  }, [expanded, loadDetail]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onReload();
      void loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dispatch action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddStop = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!stopTarget) return;
    const [kind, rawId] = stopTarget.split(':');
    const id = Number(rawId);
    await act(() =>
      addDispatchStop(authToken, route.id, kind === 'bin' ? { binId: id } : { householdId: id }),
    );
    setStopTarget('');
  };

  const pct = routeProgress(route);
  const terminal = route.status === 'Completed' || route.status === 'Cancelled';

  return (
    <article className="flex flex-col rounded-xl border border-border bg-surface p-5 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-mono text-xs font-semibold text-primary">{route.routeCode}</p>
          <h3 className="mt-1 text-sm font-semibold text-on-surface">
            {route.zone} · {route.scheduledDate}
          </h3>
        </div>
        <StatusBadge label={route.status} tone={dispatchStatusTone(route.status)} />
      </div>

      <div className="mt-4 space-y-2 text-xs text-muted">
        <p className="flex items-center gap-2">
          <Truck className="h-3.5 w-3.5 shrink-0" />
          <span className="font-mono text-on-surface">{route.vehicleCode}</span>
          <span>· {route.driverName}</span>
        </p>
        {route.workerName && (
          <p className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span>
              Worker: <strong className="text-on-surface">{route.workerName}</strong>
            </span>
          </p>
        )}
        <p className="flex items-center gap-2">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span>
            {route.completedStops} / {route.stopsCount} stops completed
            {route.completedAt ? ` · finished ${formatRelativeTime(route.completedAt)}` : ''}
          </span>
        </p>
      </div>

      <div className="mt-4">
        <SparkBar percent={pct} label={`${pct}%`} />
      </div>

      {error && (
        <p className="mt-3 rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary-soft"
        >
          {expanded ? 'Hide Stops' : 'View Stops'}
        </button>

        {isStaff && route.status === 'Scheduled' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void act(() => startDispatchRoute(authToken, route.id))}
            className="rounded-lg bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary hover:text-on-primary disabled:opacity-60"
          >
            Start Route
          </button>
        )}

        {isStaff && route.status === 'En Route' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void act(() => completeDispatchRoute(authToken, route.id))}
            className="rounded-lg bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary hover:text-on-primary disabled:opacity-60"
          >
            Finish Route
          </button>
        )}

        {isManager && !terminal && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void act(() => cancelDispatchRoute(authToken, route.id))}
            className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger hover:bg-danger hover:text-white disabled:opacity-60"
          >
            Cancel
          </button>
        )}

        {isAdmin && route.status !== 'En Route' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void act(() => deleteDispatchRoute(authToken, route.id))}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted hover:bg-surface-muted disabled:opacity-60"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete</span>
          </button>
        )}
      </div>

      {expanded && (
        <div className="mt-3 space-y-2 rounded-lg border border-border bg-background/50 p-3">
          {!stops || stops.length === 0 ? (
            <p className="text-xs text-muted">Loading stops...</p>
          ) : (
            <ol className="space-y-1.5">
              {stops.map((stop) => (
                <li
                  key={stop.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/80 bg-surface px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-[11px] font-semibold text-primary">
                      #{stop.sequenceNo}
                    </span>{' '}
                    <span className="font-medium text-on-surface">
                      {stop.stopType === 'Smart Bin'
                        ? `Bin ${stop.binCode ?? '—'}`
                        : `Household ${stop.householdCode ?? '—'}`}
                    </span>
                    <p className="text-muted">{stop.location}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge
                      label={stop.status}
                      tone={
                        stop.status === 'Completed'
                          ? 'success'
                          : stop.status === 'Skipped'
                            ? 'neutral'
                            : 'warn'
                      }
                    />
                    {isStaff && stop.status === 'Pending' && route.status === 'En Route' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void act(() => settleDispatchStop(authToken, route.id, stop.id, 'complete'))
                          }
                          className="rounded bg-primary-soft px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary hover:text-on-primary disabled:opacity-60"
                        >
                          Done
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void act(() => settleDispatchStop(authToken, route.id, stop.id, 'skip'))
                          }
                          className="rounded border border-border px-2 py-1 text-[11px] font-medium text-muted hover:bg-surface-muted disabled:opacity-60"
                        >
                          Skip
                        </button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}

          {isManager && !terminal && (
            <form onSubmit={handleAddStop} className="flex flex-col gap-2 sm:flex-row">
              <select
                value={stopTarget}
                onChange={(e) => setStopTarget(e.target.value)}
                className="flex-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface"
              >
                <option value="">Add stop: select bin or household...</option>
                <optgroup label="Smart Bins">
                  {smartBins.map((bin) => (
                    <option key={`bin-${bin.id}`} value={`bin:${bin.id}`}>
                      {bin.binCode} — {bin.location}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Households">
                  {households.map((hh) => (
                    <option key={`hh-${hh.id}`} value={`hh:${hh.id}`}>
                      {hh.householdCode} — {hh.address}
                    </option>
                  ))}
                </optgroup>
              </select>
              <button
                type="submit"
                disabled={busy || !stopTarget}
                className="rounded-lg bg-info-soft px-3 py-1.5 text-xs font-semibold text-info hover:bg-info hover:text-white disabled:opacity-60"
              >
                Add Stop
              </button>
            </form>
          )}
        </div>
      )}
    </article>
  );
}

let BINS_FOR_STOPS: SmartBinRecord[] = [];
let HOUSEHOLDS_FOR_STOPS: HouseholdRecord[] = [];

export function DispatchView({
  authToken,
  currentUser,
  smartBins,
  households,
}: DispatchViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | DispatchRouteStatus>('All');
  const [routes, setRoutes] = useState<DispatchRouteRecord[]>([]);
  const [summary, setSummary] = useState<DispatchSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [nrCode, setNrCode] = useState('');
  const [nrZone, setNrZone] = useState('Zone A');
  const [nrVehicle, setNrVehicle] = useState('');
  const [nrDriver, setNrDriver] = useState('');
  const [nrDate, setNrDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [creating, setCreating] = useState(false);

  const role = currentUser?.role;
  const isStaff = Boolean(
    authToken && (role === 'admin' || role === 'operator' || role === 'worker'),
  );
  const isManager = Boolean(authToken && (role === 'admin' || role === 'operator'));
  const isAdmin = Boolean(authToken && role === 'admin');

  const loadRoutes = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchDispatchOverview(
          { search: query, status: statusFilter },
          signal,
        );
        if (!signal?.aborted) {
          setRoutes(res.routes);
          setSummary(res.summary);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load dispatch routes.');
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [query, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void loadRoutes(controller.signal), 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadRoutes]);

  const handleCreateRoute = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authToken) return;
    setCreating(true);
    setError(null);
    try {
      await createDispatchRoute(authToken, {
        routeCode: nrCode.trim() || undefined,
        zone: nrZone,
        vehicleCode: nrVehicle.trim(),
        driverName: nrDriver.trim(),
        scheduledDate: nrDate,
      });
      setNrCode('');
      setNrVehicle('');
      setNrDriver('');
      setShowCreate(false);
      void loadRoutes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create dispatch route.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-12">
          <div className="flex flex-col justify-center p-5 md:col-span-7">
            <h2 className="text-base font-semibold tracking-tight text-on-surface">
              Ward 4 Collection Fleet &amp; Shift Dispatch
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Live SQLite-backed dispatch routes with Module 2 smart-bin and QR household stops,
              worker-shift start/finish controls, and stop-level completion tracking under{' '}
              <code className="font-mono">/api/v1/dispatch</code>.
            </p>
            <div className="mt-4 flex flex-wrap gap-3 font-mono text-xs">
              <span className="rounded-lg border border-info/20 bg-info-soft px-3 py-1.5 text-info">
                En Route: <strong>{summary?.enRoute ?? '—'}</strong>
              </span>
              <span className="rounded-lg border border-primary/20 bg-primary-soft px-3 py-1.5 text-primary">
                Stops Done: <strong>{summary?.stopsCompleted ?? 0}/{summary?.stopsTotal ?? 0}</strong>
              </span>
              <span className="rounded-lg border border-border bg-surface-muted/60 px-3 py-1.5 text-on-surface">
                Routes: <strong>{summary?.total ?? '—'}</strong>
              </span>
            </div>
          </div>
          <div className="relative aspect-16/9 w-full overflow-hidden bg-surface-muted md:col-span-5 md:aspect-auto md:min-h-[180px]">
            <img
              src={garbageTruckImg}
              alt="Modern white and green municipal waste collection garbage truck on a clean street"
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search route code, zone, vehicle..."
            className="w-full rounded-lg border border-border bg-surface py-2 pr-3 pl-9 text-sm text-on-surface placeholder:text-muted focus:border-primary focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === status
                  ? 'border-primary bg-primary text-on-primary'
                  : 'border-border bg-surface text-muted hover:bg-surface-muted hover:text-on-surface'
              }`}
            >
              {status}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void loadRoutes()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface hover:bg-surface-muted disabled:opacity-60"
            title="Reload dispatch routes"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {isManager && (
            <button
              type="button"
              onClick={() => setShowCreate((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary hover:bg-primary-hover"
            >
              {showCreate ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{showCreate ? 'Cancel' : 'Plan Route'}</span>
            </button>
          )}
        </div>
      </div>

      {showCreate && isManager && (
        <form
          onSubmit={handleCreateRoute}
          className="space-y-3 rounded-xl border border-primary/25 bg-primary-soft/30 p-4"
        >
          <h3 className="text-xs font-semibold text-on-surface">
            Plan New Collection Route (Admin / Operator)
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input
              type="text"
              value={nrCode}
              onChange={(e) => setNrCode(e.target.value)}
              placeholder="Route code (optional)"
              className="rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface"
            />
            <input
              type="text"
              required
              value={nrZone}
              onChange={(e) => setNrZone(e.target.value)}
              placeholder="Zone"
              className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface"
            />
            <input
              type="text"
              required
              value={nrVehicle}
              onChange={(e) => setNrVehicle(e.target.value)}
              placeholder="Vehicle code (MH-17-CV-…)"
              className="rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface"
            />
            <input
              type="text"
              required
              value={nrDriver}
              onChange={(e) => setNrDriver(e.target.value)}
              placeholder="Driver name"
              className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface"
            />
            <input
              type="date"
              required
              value={nrDate}
              onChange={(e) => setNrDate(e.target.value)}
              className="rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface"
            />
          </div>
          <p className="text-[11px] text-muted">
            Stops can be attached after creation with the Add Stop control on each route card.
          </p>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60"
            >
              {creating ? 'Scheduling...' : 'Schedule Route'}
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="rounded-lg border border-danger/25 bg-danger-soft px-3.5 py-2 text-xs font-medium text-danger">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {routes.map((route) => (
          <RouteCard
            key={route.id}
            route={route}
            authToken={authToken ?? ''}
            onReload={() => void loadRoutes()}
            isStaff={isStaff}
            isManager={isManager}
            isAdmin={isAdmin}
            smartBins={smartBins}
            households={households}
          />
        ))}
        {routes.length === 0 && (
          <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted lg:col-span-3">
            {loading
              ? 'Loading dispatch routes from SQLite...'
              : 'No dispatch routes match your current filters.'}
          </div>
        )}
      </div>

      {!isStaff && (
        <p className="flex items-start gap-2 rounded-xl border border-info/25 bg-info-soft/70 px-4 py-3 text-xs text-info">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Route planning, start/finish shifts, stop completion, and cancellation require an admin,
            operator, or worker sign-in under Account &amp; Users.
          </span>
        </p>
      )}
    </div>
  );
}
