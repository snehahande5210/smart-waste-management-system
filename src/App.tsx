import { useCallback, useEffect, useState } from 'react';
import { Sidebar } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import {
  PREVIEW_BINS,
  PREVIEW_COMPLAINTS,
  PREVIEW_RECYCLING_BATCHES,
  PREVIEW_ROUTES,
} from './data/previewData.ts';
import { fetchHealth, fetchReadiness } from './lib/api.ts';
import {
  deleteAdminSession,
  getStoredAdminToken,
  setStoredAdminToken,
  verifyAdminSession,
} from './lib/collectionsApi.ts';
import type {
  BackendConnectionState,
  CitizenDraftReport,
  ComplaintItem,
  ComplaintStatus,
  HouseholdRecord,
  NavView,
} from './types/waste.ts';
import { BinsView } from './views/BinsView.tsx';
import { CitizenPortalView } from './views/CitizenPortalView.tsx';
import { ComplaintsView } from './views/ComplaintsView.tsx';
import { DispatchView } from './views/DispatchView.tsx';
import { LiveTrackingView } from './views/LiveTrackingView.tsx';
import { OverviewView } from './views/OverviewView.tsx';
import { RecyclingView } from './views/RecyclingView.tsx';
import { SegregationView } from './views/SegregationView.tsx';
import { SystemStatusView } from './views/SystemStatusView.tsx';

const INITIAL_CONNECTION: BackendConnectionState = {
  status: 'checking',
  health: null,
  readiness: null,
  lastCheckedAt: null,
};

const POLL_INTERVAL_MS = 30_000;

export default function App() {
  const [activeView, setActiveView] = useState<NavView>(() => {
    const viewParam = new URLSearchParams(window.location.search).get('view');
    if (viewParam === 'citizen') {
      return 'citizen';
    }
    if (viewParam === 'tracking') {
      return 'tracking';
    }
    return 'overview';
  });
  const [activeQrToken, setActiveQrToken] = useState<string | null>(() => {
    return new URLSearchParams(window.location.search).get('qr')?.trim() || null;
  });
  const [adminToken, setAdminToken] = useState<string | null>(() => getStoredAdminToken());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [connection, setConnection] = useState<BackendConnectionState>(INITIAL_CONNECTION);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [complaints, setComplaints] = useState<ComplaintItem[]>(PREVIEW_COMPLAINTS);
  const [draftReports, setDraftReports] = useState<CitizenDraftReport[]>([]);

  // Validate stored admin token on mount
  useEffect(() => {
    if (!adminToken) return;
    verifyAdminSession(adminToken).catch(() => {
      setStoredAdminToken(null);
      setAdminToken(null);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAdminAuthenticated = useCallback((token: string) => {
    setStoredAdminToken(token);
    setAdminToken(token);
  }, []);

  const handleAdminLogout = useCallback(() => {
    if (adminToken) {
      void deleteAdminSession(adminToken).catch(() => undefined);
    }
    setStoredAdminToken(null);
    setAdminToken(null);
  }, [adminToken]);

  const handleOpenCitizenQr = useCallback((household: HouseholdRecord) => {
    setActiveQrToken(household.qrToken);
    setActiveView('citizen');
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'citizen');
    url.searchParams.set('hh', household.householdCode);
    url.searchParams.set('bin', household.binCode);
    url.searchParams.set('qr', household.qrToken);
    window.history.replaceState({}, '', url.toString());
  }, []);

  const handleQrTokenChange = useCallback((token: string | null) => {
    setActiveQrToken(token);
    const url = new URL(window.location.href);
    if (token) {
      url.searchParams.set('view', 'citizen');
      url.searchParams.set('qr', token);
    } else {
      url.searchParams.delete('qr');
      url.searchParams.delete('hh');
    }
    window.history.replaceState({}, '', url.toString());
  }, []);

  const checkBackend = useCallback(async (signal?: AbortSignal) => {
    setIsRefreshing(true);
    try {
      const [health, readiness] = await Promise.all([
        fetchHealth(signal),
        fetchReadiness(signal),
      ]);

      if (signal?.aborted) {
        return;
      }

      const status: BackendConnectionState['status'] =
        health.ok && readiness.ok
          ? 'connected'
          : health.ok || readiness.ok
            ? 'degraded'
            : 'offline';

      setConnection({
        status,
        health,
        readiness,
        lastCheckedAt: new Date().toISOString(),
      });
    } finally {
      if (!signal?.aborted) {
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void checkBackend(controller.signal);

    const timer = window.setInterval(() => {
      void checkBackend();
    }, POLL_INTERVAL_MS);

    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [checkBackend]);

  const handleUpdateComplaintStatus = useCallback(
    (id: string, status: ComplaintStatus) => {
      setComplaints((prev) =>
        prev.map((item) => (item.id === id ? { ...item, status } : item)),
      );
    },
    [],
  );

  const handleAddDraftReport = useCallback((report: CitizenDraftReport) => {
    setDraftReports((prev) => [report, ...prev]);
  }, []);

  return (
    <div className="flex min-h-screen bg-background text-on-background">
      <Sidebar
        activeView={activeView}
        onSelect={setActiveView}
        connection={connection}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeView={activeView}
          connection={connection}
          isRefreshing={isRefreshing}
          onRefresh={() => void checkBackend()}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {activeView === 'overview' && (
            <OverviewView
              connection={connection}
              bins={PREVIEW_BINS}
              complaints={complaints}
              routes={PREVIEW_ROUTES}
              batches={PREVIEW_RECYCLING_BATCHES}
              onNavigate={setActiveView}
            />
          )}
          {activeView === 'bins' && (
            <BinsView
              bins={PREVIEW_BINS}
              adminToken={adminToken}
              onAdminAuthenticated={handleAdminAuthenticated}
              onAdminLogout={handleAdminLogout}
              onOpenCitizenQr={handleOpenCitizenQr}
            />
          )}
          {activeView === 'tracking' && (
            <LiveTrackingView
              adminToken={adminToken}
              onAdminAuthenticated={handleAdminAuthenticated}
              onAdminLogout={handleAdminLogout}
            />
          )}
          {activeView === 'segregation' && <SegregationView />}
          {activeView === 'complaints' && (
            <ComplaintsView
              complaints={complaints}
              onUpdateStatus={handleUpdateComplaintStatus}
            />
          )}
          {activeView === 'dispatch' && <DispatchView routes={PREVIEW_ROUTES} />}
          {activeView === 'recycling' && (
            <RecyclingView batches={PREVIEW_RECYCLING_BATCHES} />
          )}
          {activeView === 'citizen' && (
            <CitizenPortalView
              bins={PREVIEW_BINS}
              draftReports={draftReports}
              onAddDraftReport={handleAddDraftReport}
              activeQrToken={activeQrToken}
              onQrTokenChange={handleQrTokenChange}
            />
          )}
          {activeView === 'system' && (
            <SystemStatusView
              connection={connection}
              isRefreshing={isRefreshing}
              onRefresh={() => void checkBackend()}
            />
          )}
        </main>
      </div>
    </div>
  );
}
