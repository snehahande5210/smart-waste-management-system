import { Plus, RefreshCw, Scale, Search, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import recyclingFacilityImg from '../assets/images/recycling-facility.jpg';
import { KpiCard } from '../components/KpiCard.tsx';
import { SparkBar } from '../components/SparkBar.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { formatRelativeTime } from '../lib/request.ts';
import {
  createRecyclingBatch,
  deleteRecyclingBatch,
  fetchRecyclingOverview,
  processRecyclingBatch,
  recyclingStatusTone,
  verifyRecyclingBatch,
} from '../lib/recyclingApi.ts';
import type {
  AuthUser,
  RecyclingBatchRecord,
  RecyclingBatchStatus,
  RecyclingMaterial,
  RecyclingSummary,
} from '../types/waste.ts';

interface RecyclingViewProps {
  authToken: string | null;
  currentUser: AuthUser | null;
}

const MATERIALS: RecyclingMaterial[] = [
  'Plastic',
  'Paper & Card',
  'Metal',
  'Organic Compost',
  'E-Waste',
];

const STATUS_FILTERS: Array<'All' | RecyclingBatchStatus> = [
  'All',
  'Pending Weigh-in',
  'Verified',
  'Processed',
];

function materialShare(summary: RecyclingSummary | null): Array<{ material: RecyclingMaterial; kg: number; pct: number }> {
  const total = summary?.totalWeightKg ?? 0;
  return MATERIALS.map((material) => {
    const kg = summary?.byMaterialKg[material] ?? 0;
    return { material, kg, pct: total > 0 ? Math.round((kg / total) * 100) : 0 };
  }).filter((entry) => entry.kg > 0);
}

export function RecyclingView({ authToken, currentUser }: RecyclingViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | RecyclingBatchStatus>('All');
  const [batches, setBatches] = useState<RecyclingBatchRecord[]>([]);
  const [summary, setSummary] = useState<RecyclingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [nbMaterial, setNbMaterial] = useState<RecyclingMaterial>('Plastic');
  const [nbFacility, setNbFacility] = useState('');
  const [nbWeight, setNbWeight] = useState('');
  const [nbNotes, setNbNotes] = useState('');
  const [creating, setCreating] = useState(false);

  const role = currentUser?.role;
  const isManager = Boolean(authToken && (role === 'admin' || role === 'operator'));
  const isAdmin = Boolean(authToken && role === 'admin');

  const loadBatches = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchRecyclingOverview({ search: query, status: statusFilter }, signal);
        if (!signal?.aborted) {
          setBatches(res.batches);
          setSummary(res.summary);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load recycling batches.');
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
    const timer = window.setTimeout(() => void loadBatches(controller.signal), 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadBatches]);

  const act = async (batchId: number, fn: () => Promise<unknown>) => {
    setBusyId(batchId);
    setError(null);
    try {
      await fn();
      void loadBatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recycling action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateBatch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authToken) return;
    setCreating(true);
    setError(null);
    try {
      await createRecyclingBatch(authToken, {
        material: nbMaterial,
        facility: nbFacility.trim(),
        weightKg: Number(nbWeight),
        notes: nbNotes.trim() || undefined,
      });
      setNbFacility('');
      setNbWeight('');
      setNbNotes('');
      setShowCreate(false);
      void loadBatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record recycling handoff.');
    } finally {
      setCreating(false);
    }
  };

  const shares = materialShare(summary);

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-12">
          <div className="flex flex-col justify-center p-5 md:col-span-7">
            <h2 className="text-base font-semibold tracking-tight text-on-surface">
              Material Recovery &amp; Circular Recycling
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Live SQLite-backed handoff batches with facility weigh-in verification and processing
              lifecycle under <code className="font-mono">/api/v1/recycling</code>.
            </p>
          </div>
          <div className="relative aspect-16/9 w-full overflow-hidden bg-surface-muted md:col-span-5 md:aspect-auto md:min-h-[175px]">
            <img
              src={recyclingFacilityImg}
              alt="Bright modern material recovery and recycling facility with sorted plastic, cardboard, and metal bales"
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          label="Total Handed Off"
          value={`${(summary?.totalWeightKg ?? 0).toLocaleString()} kg`}
          detail={`${summary?.totalBatches ?? 0} batches logged from Ward 4`}
          icon={Scale}
          tone="primary"
        />
        <KpiCard
          label="Verified / Processed"
          value={`${(summary?.verifiedWeightKg ?? 0).toLocaleString()} kg`}
          detail={`${(summary?.verified ?? 0) + (summary?.processed ?? 0)} batches confirmed at facilities`}
          icon={Scale}
          tone="info"
        />
        <KpiCard
          label="Pending Weigh-in"
          value={String(summary?.pendingWeighIn ?? 0)}
          detail="Awaiting facility confirmation"
          icon={Scale}
          tone={(summary?.pendingWeighIn ?? 0) > 0 ? 'warn' : 'primary'}
        />
      </div>

      {shares.length > 0 && (
        <section className="rounded-xl border border-border bg-surface p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-on-surface">Material Diversion Mix</h3>
          <div className="mt-3 space-y-2.5">
            {shares.map((share) => (
              <div key={share.material} className="flex items-center gap-3 text-xs">
                <span className="w-36 shrink-0 font-medium text-on-surface">{share.material}</span>
                <SparkBar percent={share.pct} label={`${share.kg.toLocaleString()} kg`} />
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search batch code, facility, notes..."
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
            onClick={() => void loadBatches()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface hover:bg-surface-muted disabled:opacity-60"
            title="Reload recycling batches"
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
              <span>{showCreate ? 'Cancel' : 'Record Handoff'}</span>
            </button>
          )}
        </div>
      </div>

      {showCreate && isManager && (
        <form
          onSubmit={handleCreateBatch}
          className="space-y-3 rounded-xl border border-primary/25 bg-primary-soft/30 p-4"
        >
          <h3 className="text-xs font-semibold text-on-surface">
            Record New Facility Handoff (Admin / Operator)
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select
              value={nbMaterial}
              onChange={(e) => setNbMaterial(e.target.value as RecyclingMaterial)}
              className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface"
            >
              {MATERIALS.map((material) => (
                <option key={material} value={material}>
                  {material}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={nbFacility}
              onChange={(e) => setNbFacility(e.target.value)}
              placeholder="Destination facility"
              className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface"
            />
            <input
              type="number"
              required
              min="0.1"
              step="0.1"
              value={nbWeight}
              onChange={(e) => setNbWeight(e.target.value)}
              placeholder="Weight (kg)"
              className="rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface"
            />
            <input
              type="text"
              value={nbNotes}
              onChange={(e) => setNbNotes(e.target.value)}
              placeholder="Notes (optional)"
              className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60"
            >
              {creating ? 'Recording...' : 'Save Handoff'}
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="rounded-lg border border-danger/25 bg-danger-soft px-3.5 py-2 text-xs font-medium text-danger">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-surface-muted/60 text-xs font-medium text-muted">
              <tr>
                <th className="px-4 py-3">Batch Code</th>
                <th className="px-4 py-3">Material</th>
                <th className="px-4 py-3">Facility</th>
                <th className="px-4 py-3">Weight</th>
                <th className="px-4 py-3">Handed Off</th>
                <th className="px-4 py-3">Status</th>
                {isManager && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {batches.map((batch) => (
                <tr key={batch.id} className="hover:bg-surface-muted/30">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-on-surface">
                    {batch.batchCode}
                  </td>
                  <td className="px-4 py-3 text-sm text-on-surface">{batch.material}</td>
                  <td className="px-4 py-3 text-xs text-muted">
                    {batch.facility}
                    {batch.notes ? <p className="mt-0.5 text-muted/80">{batch.notes}</p> : null}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-medium text-on-surface tabular-nums">
                    {batch.weightKg.toLocaleString()} kg
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">
                    {formatRelativeTime(batch.handedOffAt)}
                    {batch.handedOffByName ? ` · ${batch.handedOffByName}` : ''}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      label={batch.status}
                      tone={recyclingStatusTone(batch.status)}
                    />
                  </td>
                  {isManager && (
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {batch.status === 'Pending Weigh-in' && (
                          <button
                            type="button"
                            disabled={busyId === batch.id}
                            onClick={() =>
                              void act(batch.id, () => verifyRecyclingBatch(authToken!, batch.id))
                            }
                            className="rounded bg-primary-soft px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary hover:text-on-primary disabled:opacity-60"
                          >
                            Verify Weigh-in
                          </button>
                        )}
                        {batch.status === 'Verified' && (
                          <button
                            type="button"
                            disabled={busyId === batch.id}
                            onClick={() =>
                              void act(batch.id, () => processRecyclingBatch(authToken!, batch.id))
                            }
                            className="rounded bg-info-soft px-2.5 py-1 text-[11px] font-semibold text-info hover:bg-info hover:text-white disabled:opacity-60"
                          >
                            Mark Processed
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            disabled={busyId === batch.id}
                            onClick={() =>
                              void act(batch.id, () => deleteRecyclingBatch(authToken!, batch.id))
                            }
                            className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] font-medium text-muted hover:bg-surface-muted disabled:opacity-60"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {batches.length === 0 && (
                <tr>
                  <td
                    colSpan={isManager ? 7 : 6}
                    className="px-4 py-8 text-center text-sm text-muted"
                  >
                    {loading
                      ? 'Loading recycling batches from SQLite...'
                      : 'No recycling batches match your current filters.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {!isManager && (
        <p className="rounded-xl border border-border bg-surface-muted/50 px-4 py-3 text-xs text-muted">
          Recording handoffs, verifying facility weigh-ins, and processing batches require an admin
          or operator sign-in under Account &amp; Users.
        </p>
      )}
    </div>
  );
}
