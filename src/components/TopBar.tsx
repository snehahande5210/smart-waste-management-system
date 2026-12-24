import { Menu, RefreshCw } from 'lucide-react';
import type { BackendConnectionState, NavView } from '../types/waste.ts';

const VIEW_META: Record<NavView, { title: string; subtitle: string }> = {
  overview: {
    title: 'Control Center',
    subtitle: 'Live backend status and Sangamner Ward 4 operations snapshot',
  },
  bins: {
    title: 'IoT Smart Bins & Household QR Codes',
    subtitle: 'Smart bin telemetry plus unique household QR stickers for home-to-home pickup',
  },
  tracking: {
    title: 'Live Location Tracking',
    subtitle: 'Admin pickup queue, worker assignment, and consent-based live GPS map',
  },
  segregation: {
    title: 'Waste Segregation',
    subtitle: 'Wet organic and dry recyclable sorting guide for Ward 4',
  },
  complaints: {
    title: 'Complaints Triage',
    subtitle: 'Citizen issue queue and local status workflow preview',
  },
  dispatch: {
    title: 'Collection Dispatch',
    subtitle: 'Ward vehicle routes, shift progress, and stop coverage',
  },
  recycling: {
    title: 'Recycling Handoff',
    subtitle: 'Material recovery facility batches and diversion tracking',
  },
  citizen: {
    title: 'Citizen Reporting Portal',
    subtitle: 'Public issue submission preview and bin QR code generator',
  },
  system: {
    title: 'System & API Status',
    subtitle: 'Live Express backend health, SQLite readiness, and /api/v1 probe',
  },
};

interface TopBarProps {
  activeView: NavView;
  connection: BackendConnectionState;
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenMobileMenu: () => void;
}

export function TopBar({
  activeView,
  connection,
  isRefreshing,
  onRefresh,
  onOpenMobileMenu,
}: TopBarProps) {
  const meta = VIEW_META[activeView];

  const pillClasses =
    connection.status === 'connected'
      ? 'border-primary/25 bg-primary-soft text-primary'
      : connection.status === 'degraded'
        ? 'border-warn/25 bg-warn-soft text-warn'
        : connection.status === 'offline'
          ? 'border-danger/25 bg-danger-soft text-danger'
          : 'border-border bg-surface-muted text-muted';

  const pillLabel =
    connection.status === 'connected'
      ? `API Live · ${connection.health?.durationMs ?? 0}ms`
      : connection.status === 'degraded'
        ? 'API Degraded'
        : connection.status === 'offline'
          ? 'API Offline'
          : 'Connecting...';

  return (
    <header className="flex min-h-16 items-center justify-between gap-4 border-b border-border bg-surface px-4 py-3 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="rounded-lg border border-border p-2 text-on-surface hover:bg-surface-muted lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold tracking-tight text-on-surface">
            {meta.title}
          </h1>
          <p className="truncate text-xs text-muted">{meta.subtitle}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        <span
          className={`hidden items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-medium sm:inline-flex ${pillClasses}`}
        >
          {pillLabel}
        </span>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-on-surface transition-colors hover:bg-surface-muted disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>
    </header>
  );
}
