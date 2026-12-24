import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Database,
  Layers,
  MapPin,
  Recycle,
  Trash2,
  Truck,
} from 'lucide-react';
import ecoHeroImg from '../assets/images/eco-dashboard-hero.jpg';
import dryWasteImg from '../assets/images/dry-waste.jpg';
import wetWasteImg from '../assets/images/wet-waste.jpg';
import { KpiCard } from '../components/KpiCard.tsx';
import { SparkBar } from '../components/SparkBar.tsx';
import { PreviewNotice, StatusBadge } from '../components/StatusBadge.tsx';
import type {
  BackendConnectionState,
  ComplaintItem,
  DispatchRoute,
  NavView,
  RecyclingBatch,
  SmartBin,
} from '../types/waste.ts';

interface OverviewViewProps {
  connection: BackendConnectionState;
  bins: SmartBin[];
  complaints: ComplaintItem[];
  routes: DispatchRoute[];
  batches: RecyclingBatch[];
  onNavigate: (view: NavView) => void;
}

export function OverviewView({
  connection,
  bins,
  complaints,
  routes,
  batches,
  onNavigate,
}: OverviewViewProps) {
  const criticalBins = bins.filter((b) => b.fillPercent >= 85 || b.status === 'Offline').length;
  const openComplaints = complaints.filter((c) => c.status !== 'Resolved').length;
  const activeRoutes = routes.filter((r) => r.status === 'En Route').length;
  const totalRecycledKg = batches.reduce((sum, b) => sum + b.weightKg, 0);

  const healthData = connection.health?.body?.success ? connection.health.body.data : null;

  return (
    <div className="space-y-6">
      {/* Eco-Friendly Hero Illustration Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="flex flex-col justify-center p-6 sm:p-7 lg:col-span-6">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-primary/20 bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">
              <Recycle className="h-3.5 w-3.5" />
              Sangamner Ward 4
            </span>
            <h2 className="mt-3 text-xl font-semibold tracking-tight text-on-surface sm:text-2xl">
              Cleaner streets through smart monitoring &amp; recycling
            </h2>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted">
              Track smart bin levels, promote wet and dry source segregation, coordinate
              collection routes, and monitor recovery handoffs from one workspace.
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('bins')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary transition-colors hover:bg-primary-hover"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Smart Bins</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('tracking')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary-soft px-4 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-on-primary"
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>Live Location Tracking</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('segregation')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-4 py-2 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-muted"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Waste Segregation</span>
              </button>
            </div>
          </div>

          <div className="relative aspect-16/9 w-full overflow-hidden bg-surface-muted lg:col-span-6 lg:aspect-auto lg:min-h-[240px]">
            <img
              src={ecoHeroImg}
              alt="Eco-friendly smart city illustration showing solar-powered smart waste bins, trees, and clean walkways"
              decoding="async"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Live Backend Connection Banner */}
      <section className="rounded-xl border border-border bg-surface p-5 shadow-xs">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                connection.status === 'connected'
                  ? 'bg-primary-soft text-primary'
                  : connection.status === 'degraded'
                    ? 'bg-warn-soft text-warn'
                    : 'bg-danger-soft text-danger'
              }`}
            >
              <Database className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-on-surface">
                  Live Backend &amp; SQLite Connection
                </h2>
                <StatusBadge
                  label={
                    connection.status === 'connected'
                      ? 'Healthy'
                      : connection.status === 'degraded'
                        ? 'Degraded'
                        : connection.status === 'offline'
                          ? 'Offline'
                          : 'Checking'
                  }
                  tone={
                    connection.status === 'connected'
                      ? 'success'
                      : connection.status === 'degraded'
                        ? 'warn'
                        : connection.status === 'offline'
                          ? 'danger'
                          : 'neutral'
                  }
                />
              </div>
              {healthData ? (
                <p className="mt-1 font-mono text-xs text-muted">
                  env={healthData.environment} · engine={healthData.database.engine} (
                  {healthData.database.status}) · dbLatency=
                  {healthData.database.latencyMs ?? 0}ms · uptime=
                  {Math.round(healthData.uptimeSeconds)}s
                </p>
              ) : (
                <p className="mt-1 text-xs text-muted">
                  {connection.health?.networkError
                    ? `Cannot reach backend: ${connection.health.networkError}. Start it with "cd backend && npm run dev".`
                    : 'Waiting for response from /health and /health/ready.'}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('system')}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-on-primary transition-colors hover:bg-primary-hover"
          >
            <Activity className="h-3.5 w-3.5" />
            <span>Inspect API</span>
          </button>
        </div>
      </section>

      <PreviewNotice moduleName="Ward 4 operations" />

      {/* KPI Summary Grid */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Critical / Offline Bins"
          value={String(criticalBins)}
          detail={`Out of ${bins.length} monitored Ward 4 bins`}
          icon={Trash2}
          tone={criticalBins > 0 ? 'danger' : 'primary'}
        />
        <KpiCard
          label="Open Complaints"
          value={String(openComplaints)}
          detail={`${complaints.length} total tickets in triage queue`}
          icon={AlertTriangle}
          tone={openComplaints > 0 ? 'warn' : 'primary'}
        />
        <KpiCard
          label="Active Vehicles"
          value={String(activeRoutes)}
          detail={`${routes.length} dispatch routes scheduled today`}
          icon={Truck}
          tone="info"
        />
        <KpiCard
          label="Recycled Diversion"
          value={`${totalRecycledKg.toLocaleString()} kg`}
          detail={`${batches.length} handoff batches logged`}
          icon={Recycle}
          tone="primary"
        />
      </section>

      {/* Two-Column Operations Preview */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <div className="rounded-xl border border-border bg-surface p-5 shadow-xs xl:col-span-3">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-on-surface">Priority Smart Bins</h3>
            <button
              type="button"
              onClick={() => onNavigate('bins')}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs font-medium text-muted">
                  <th className="pb-2.5 pr-4">Bin</th>
                  <th className="pb-2.5 pr-4">Location</th>
                  <th className="pb-2.5 pr-4">Fill</th>
                  <th className="pb-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {[...bins]
                  .sort((a, b) => b.fillPercent - a.fillPercent)
                  .slice(0, 4)
                  .map((bin) => (
                    <tr key={bin.id}>
                      <td className="py-3 pr-4 font-mono text-xs font-semibold text-on-surface">
                        {bin.code}
                      </td>
                      <td className="py-3 pr-4 text-xs text-muted">{bin.location}</td>
                      <td className="py-3 pr-4">
                        <SparkBar percent={bin.fillPercent} />
                      </td>
                      <td className="py-3">
                        <StatusBadge
                          label={bin.status}
                          tone={
                            bin.status === 'Critical'
                              ? 'danger'
                              : bin.status === 'Attention'
                                ? 'warn'
                                : bin.status === 'Offline'
                                  ? 'neutral'
                                  : 'success'
                          }
                        />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-5 shadow-xs xl:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-on-surface">Recent Complaints</h3>
            <button
              type="button"
              onClick={() => onNavigate('complaints')}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              <span>Triage</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <ul className="space-y-3">
            {complaints.slice(0, 4).map((item) => (
              <li
                key={item.id}
                className="rounded-lg border border-border/80 bg-surface-muted/40 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-on-surface">
                    {item.ticketNo}
                  </span>
                  <StatusBadge
                    label={item.status}
                    tone={
                      item.status === 'Resolved'
                        ? 'success'
                        : item.status === 'Dispatched'
                          ? 'info'
                          : item.status === 'Triaged'
                            ? 'warn'
                            : 'danger'
                    }
                  />
                </div>
                <p className="mt-1 text-xs font-medium text-on-surface">{item.category}</p>
                <p className="mt-0.5 text-xs text-muted">{item.location}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Quick Waste Segregation Preview */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <button
          type="button"
          onClick={() => onNavigate('segregation')}
          className="group flex items-center gap-4 overflow-hidden rounded-xl border border-border bg-surface p-3 text-left shadow-xs transition-colors hover:border-primary/40"
        >
          <div className="h-20 w-28 shrink-0 overflow-hidden rounded-lg bg-surface-muted">
            <img
              src={wetWasteImg}
              alt="Green bin for wet organic compostable waste"
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          </div>
          <div className="min-w-0 flex-1">
            <StatusBadge label="Green Bin" tone="success" />
            <h3 className="mt-1.5 text-sm font-semibold text-on-surface">Wet / Organic Waste</h3>
            <p className="mt-0.5 truncate text-xs text-muted">
              Food scraps, peels, leaves for composting
            </p>
          </div>
          <ArrowRight className="mr-1 h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('segregation')}
          className="group flex items-center gap-4 overflow-hidden rounded-xl border border-border bg-surface p-3 text-left shadow-xs transition-colors hover:border-info/40"
        >
          <div className="h-20 w-28 shrink-0 overflow-hidden rounded-lg bg-surface-muted">
            <img
              src={dryWasteImg}
              alt="Blue bin for dry recyclable waste"
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          </div>
          <div className="min-w-0 flex-1">
            <StatusBadge label="Blue Bin" tone="info" />
            <h3 className="mt-1.5 text-sm font-semibold text-on-surface">Dry / Recyclable Waste</h3>
            <p className="mt-0.5 truncate text-xs text-muted">
              Clean plastic, cardboard, paper &amp; cans
            </p>
          </div>
          <ArrowRight className="mr-1 h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-info" />
        </button>
      </section>
    </div>
  );
}
