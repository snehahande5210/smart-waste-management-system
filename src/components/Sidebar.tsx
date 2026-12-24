import {
  Activity,
  LayoutDashboard,
  Layers,
  MapPin,
  MessageSquareWarning,
  QrCode,
  Recycle,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';
import type { BackendConnectionState, NavView } from '../types/waste.ts';

interface NavItem {
  id: NavView;
  label: string;
  icon: ComponentType<{ className?: string }>;
  live?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Control Center', icon: LayoutDashboard },
  { id: 'bins', label: 'Smart Bins & QR', icon: Trash2 },
  { id: 'tracking', label: 'Live Tracking', icon: MapPin, live: true },
  { id: 'segregation', label: 'Waste Segregation', icon: Layers },
  { id: 'complaints', label: 'Complaints Triage', icon: MessageSquareWarning },
  { id: 'dispatch', label: 'Collection Dispatch', icon: Truck },
  { id: 'recycling', label: 'Recycling Handoff', icon: Recycle },
  { id: 'citizen', label: 'Citizen Portal', icon: QrCode },
  { id: 'system', label: 'System & API', icon: Activity, live: true },
];

interface SidebarProps {
  activeView: NavView;
  onSelect: (view: NavView) => void;
  connection: BackendConnectionState;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function getStatusDotClass(status: BackendConnectionState['status']): string {
  switch (status) {
    case 'connected':
      return 'bg-primary';
    case 'degraded':
      return 'bg-warn';
    case 'offline':
      return 'bg-danger';
    default:
      return 'bg-muted animate-pulse';
  }
}

function getStatusLabel(status: BackendConnectionState['status']): string {
  switch (status) {
    case 'connected':
      return 'Backend Connected';
    case 'degraded':
      return 'Backend Degraded';
    case 'offline':
      return 'Backend Offline';
    default:
      return 'Checking Backend...';
  }
}

export function Sidebar({
  activeView,
  onSelect,
  connection,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const dbEngine = connection.health?.body?.success
    ? connection.health.body.data.database.engine.toUpperCase()
    : 'SQLite';
  const dbStatus = connection.health?.body?.success
    ? connection.health.body.data.database.status
    : 'unreachable';

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-border bg-surface transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-border px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-on-primary">
              <Recycle className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-semibold tracking-tight text-on-surface">
                Sangamner Ward 4
              </p>
              <p className="text-xs text-muted">Smart Waste Ops</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-md p-1 text-muted hover:bg-surface-muted hover:text-on-surface lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                  onCloseMobile();
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  active
                    ? 'bg-primary-soft text-primary'
                    : 'text-muted hover:bg-surface-muted hover:text-on-surface'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.live && (
                  <span
                    className={`h-2 w-2 rounded-full ${getStatusDotClass(connection.status)}`}
                    title={getStatusLabel(connection.status)}
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-border p-4">
          <button
            type="button"
            onClick={() => {
              onSelect('system');
              onCloseMobile();
            }}
            className="w-full rounded-lg border border-border bg-surface-muted/60 p-3 text-left transition-colors hover:border-primary/40 hover:bg-surface-muted"
          >
            <div className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${getStatusDotClass(connection.status)}`} />
              <span className="text-xs font-semibold text-on-surface">
                {getStatusLabel(connection.status)}
              </span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-muted">
              {dbEngine}: {dbStatus}
            </p>
          </button>
        </div>
      </aside>
    </>
  );
}
