import { Bell, Menu, RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { StatusBadge } from './StatusBadge.tsx';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../lib/notificationsApi.ts';
import { formatRelativeTime } from '../lib/request.ts';
import type {
  AuthUser,
  BackendConnectionState,
  NavView,
  NotificationsFeed,
} from '../types/waste.ts';

const VIEW_META: Record<NavView, { title: string; subtitle: string }> = {
  overview: {
    title: 'Control Center',
    subtitle: 'Live municipal operations snapshot with Gemini AI briefings for Ward 4',
  },
  municipal: {
    title: 'Municipal Corporation Management',
    subtitle: 'Role-based municipal hierarchy, ward operations, and collection task management',
  },
  auth: {
    title: 'Account & User Management',
    subtitle: 'Authentication, active sessions, role-based access control, and user directory',
  },
  staff: {
    title: 'Staff & Supervisor Management',
    subtitle: 'Municipal department details, admins, ward supervisors, and collection staff (Admin only)',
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
    subtitle: 'Live citizen ticket intake, staff triage queue, and public ticket tracking',
  },
  dispatch: {
    title: 'Collection Dispatch',
    subtitle: 'Live ward routes with smart-bin and household stop completion tracking',
  },
  recycling: {
    title: 'Recycling Handoff',
    subtitle: 'Live facility batches with weigh-in verification and diversion tracking',
  },
  citizen: {
    title: 'Citizen Reporting Portal',
    subtitle: 'QR waste pickup, live GPS consent, complaint submission, and ticket tracking',
  },
  system: {
    title: 'System & API Status',
    subtitle: 'Backend health, module endpoint probes, and AI capability status',
  },
};

interface TopBarProps {
  activeView: NavView;
  connection: BackendConnectionState;
  isRefreshing: boolean;
  authToken: string | null;
  currentUser: AuthUser | null;
  onRefresh: () => void;
  onOpenMobileMenu: () => void;
}

export function TopBar({
  activeView,
  connection,
  isRefreshing,
  authToken,
  currentUser,
  onRefresh,
  onOpenMobileMenu,
}: TopBarProps) {
  const [panelOpen, setPanelOpen] = useState(false);
  const [feed, setFeed] = useState<NotificationsFeed | null>(null);
  const [feedError, setFeedError] = useState<string | null>(null);

  const loadFeed = useCallback(
    async (signal?: AbortSignal) => {
      if (!authToken) {
        setFeed(null);
        return;
      }
      try {
        const res = await fetchNotifications(
          authToken,
          { unreadOnly: false, limit: 25 },
          signal,
        );
        if (!signal?.aborted) {
          setFeed(res);
          setFeedError(null);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setFeedError(err instanceof Error ? err.message : 'Unable to load notifications.');
        }
      }
    },
    [authToken],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadFeed(controller.signal);
    const timer = window.setInterval(() => void loadFeed(), 30_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [loadFeed]);

  const handleMarkRead = async (notificationId: number) => {
    if (!authToken) return;
    try {
      await markNotificationRead(authToken, notificationId);
      void loadFeed();
    } catch {
      // Feed refreshes on the next poll if a mark-read call fails.
    }
  };

  const handleMarkAllRead = async () => {
    if (!authToken) return;
    try {
      await markAllNotificationsRead(authToken);
      void loadFeed();
    } catch {
      // Feed refreshes on the next poll if a mark-all call fails.
    }
  };

  const meta = VIEW_META[activeView];
  const unread = feed?.unreadCount ?? 0;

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

        {authToken && currentUser && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setPanelOpen((prev) => !prev)}
              className="relative inline-flex items-center rounded-lg border border-border bg-surface p-2 text-on-surface hover:bg-surface-muted"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unread > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 font-mono text-[10px] font-bold text-white">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </button>

            {panelOpen && (
              <div className="fixed inset-x-4 top-20 z-50 max-h-[70vh] w-auto overflow-y-auto rounded-xl border border-border bg-surface p-4 shadow-xl sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-96">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-on-surface">
                    Notifications ({unread} unread)
                  </h2>
                  <button
                    type="button"
                    onClick={() => setPanelOpen(false)}
                    className="rounded-md p-1 text-muted hover:bg-surface-muted hover:text-on-surface"
                    aria-label="Close notifications"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {feedError && (
                  <p className="mb-2 rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
                    {feedError}
                  </p>
                )}

                <div className="mb-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleMarkAllRead()}
                    disabled={unread === 0}
                    className="rounded-lg bg-primary-soft px-3 py-1.5 text-[11px] font-semibold text-primary hover:bg-primary hover:text-on-primary disabled:opacity-50"
                  >
                    Mark all read
                  </button>
                </div>

                {!feed || feed.notifications.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted">
                    No notifications for your role yet. Ward events appear here as modules record
                    them.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {feed.notifications.map((notification) => (
                      <li
                        key={notification.id}
                        className={`rounded-lg border px-3 py-2 text-xs ${
                          notification.readAt
                            ? 'border-border/70 bg-surface-muted/40'
                            : 'border-primary/25 bg-primary-soft/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-semibold text-primary">
                            {notification.module} · {notification.type}
                          </span>
                          <StatusBadge
                            label={notification.severity}
                            tone={
                              notification.severity === 'high'
                                ? 'danger'
                                : notification.severity === 'medium'
                                  ? 'warn'
                                  : 'neutral'
                            }
                          />
                        </div>
                        <p className="mt-1 font-semibold text-on-surface">{notification.title}</p>
                        <p className="mt-0.5 text-muted">{notification.message}</p>
                        <div className="mt-1.5 flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] text-muted">
                            {formatRelativeTime(notification.createdAt)}
                          </span>
                          {!notification.readAt && (
                            <button
                              type="button"
                              onClick={() => void handleMarkRead(notification.id)}
                              className="rounded border border-border px-2 py-0.5 text-[10px] font-medium text-muted hover:bg-surface-muted"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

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
