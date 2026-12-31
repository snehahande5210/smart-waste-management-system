import { useCallback, useEffect, useState } from 'react';
import { Sidebar } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { fetchHealth, fetchReadiness } from './lib/api.ts';
import {
  fetchCurrentUser,
  getStoredAuthToken,
  logoutUser,
  setStoredAuthToken,
} from './lib/authApi.ts';
import { fetchSmartBins } from './lib/binsApi.ts';
import { fetchComplaintsOverview } from './lib/complaintsApi.ts';
import {
  deleteAdminSession,
  fetchHouseholds,
  getStoredAdminToken,
  setStoredAdminToken,
  verifyAdminSession,
} from './lib/collectionsApi.ts';
import { fetchDispatchSummary } from './lib/dispatchApi.ts';
import { fetchAiStatus } from './lib/opsApi.ts';
import { fetchRecyclingSummary } from './lib/recyclingApi.ts';
import type {
  AiStatus,
  AuthUser,
  BackendConnectionState,
  BinsSummary,
  ComplaintsSummary,
  ComplaintTicketRecord,
  DispatchSummary,
  HouseholdRecord,
  NavView,
  RecyclingSummary,
  SmartBinRecord,
} from './types/waste.ts';
import { AuthUsersView } from './views/AuthUsersView.tsx';
import { MunicipalDashboardView } from './views/MunicipalDashboardView.tsx';
import { BinsView } from './views/BinsView.tsx';
import { CitizenPortalView } from './views/CitizenPortalView.tsx';
import { ComplaintsView } from './views/ComplaintsView.tsx';
import { DispatchView } from './views/DispatchView.tsx';
import { LiveTrackingView } from './views/LiveTrackingView.tsx';
import { OverviewView } from './views/OverviewView.tsx';
import { RecyclingView } from './views/RecyclingView.tsx';
import { SegregationView } from './views/SegregationView.tsx';
import { StaffManagementView } from './views/StaffManagementView.tsx';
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
    if (viewParam === 'citizen') return 'citizen';
    if (viewParam === 'tracking') return 'tracking';
    if (viewParam === 'auth') return 'auth';
    if (viewParam === 'staff') return 'staff';
    if (viewParam === 'municipal') return 'municipal';
    return 'overview';
  });
  const [activeQrToken, setActiveQrToken] = useState<string | null>(() => {
    return new URLSearchParams(window.location.search).get('qr')?.trim() || null;
  });

  // Module 1 RBAC user session
  const [authToken, setAuthToken] = useState<string | null>(() => getStoredAuthToken());
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);

  // Legacy ADMIN_ACCESS_KEY session (fallback when not logged in as admin/operator)
  const [legacyAdminToken, setLegacyAdminToken] = useState<string | null>(() =>
    getStoredAdminToken(),
  );

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [connection, setConnection] = useState<BackendConnectionState>(INITIAL_CONNECTION);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [smartBins, setSmartBins] = useState<SmartBinRecord[]>([]);
  const [binsSummary, setBinsSummary] = useState<BinsSummary | null>(null);
  const [complaintsRecent, setComplaintsRecent] = useState<ComplaintTicketRecord[]>([]);
  const [complaintsSummary, setComplaintsSummary] = useState<ComplaintsSummary | null>(null);
  const [dispatchSummary, setDispatchSummary] = useState<DispatchSummary | null>(null);
  const [recyclingSummary, setRecyclingSummary] = useState<RecyclingSummary | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [households, setHouseholds] = useState<HouseholdRecord[]>([]);

  const loadSmartBins = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetchSmartBins(undefined, signal);
      if (!signal?.aborted) {
        setSmartBins(res.bins);
        setBinsSummary(res.summary);
      }
    } catch {
      // Errors are surfaced cleanly inside BinsView and connection banner
    }
  }, []);

  const loadComplaints = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetchComplaintsOverview(signal);
      if (!signal?.aborted) {
        setComplaintsSummary(res.summary);
        setComplaintsRecent(res.recent);
      }
    } catch {
      // Errors are surfaced cleanly inside ComplaintsView and connection banner
    }
  }, []);

  // Module 4 public snapshots for the Control Center
  const loadModule4Snapshots = useCallback(async (signal?: AbortSignal) => {
    try {
      const [dispatchRes, recyclingRes, aiRes] = await Promise.all([
        fetchDispatchSummary(signal),
        fetchRecyclingSummary(signal),
        fetchAiStatus(signal),
      ]);
      if (!signal?.aborted) {
        setDispatchSummary(dispatchRes.summary);
        setRecyclingSummary(recyclingRes.summary);
        setAiStatus(aiRes.ai);
      }
    } catch {
      // Errors are surfaced cleanly inside the module views and connection banner
    }
  }, []);

  // Restore RBAC user session on mount
  useEffect(() => {
    if (!authToken) {
      setCurrentUser(null);
      return;
    }
    const controller = new AbortController();
    fetchCurrentUser(authToken, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setCurrentUser(res.user);
          setActiveView((view) => (view === 'overview' ? 'municipal' : view));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setStoredAuthToken(null);
          setAuthToken(null);
          setCurrentUser(null);
        }
      });
    return () => controller.abort();
  }, [authToken]);

  useEffect(() => {
    if (currentUser && currentUser.role !== 'admin') {
      const allowedViews: NavView[] = ['municipal', 'auth', 'system'];
      if (currentUser.role === 'citizen') allowedViews.push('citizen');
      if (!allowedViews.includes(activeView)) setActiveView('municipal');
    }
  }, [activeView, currentUser]);

  // Validate stored legacy admin key token on mount
  useEffect(() => {
    if (!legacyAdminToken) return;
    verifyAdminSession(legacyAdminToken).catch(() => {
      setStoredAdminToken(null);
      setLegacyAdminToken(null);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleUserAuthenticated = useCallback(
    (token: string, user: AuthUser, rememberMe: boolean) => {
      setStoredAuthToken(token, rememberMe);
      setAuthToken(token);
      setCurrentUser(user);
      setActiveView('municipal');
    },
    [],
  );

  const handleUserUpdated = useCallback((user: AuthUser) => {
    setCurrentUser(user);
  }, []);

  const handleUserSignedOut = useCallback(() => {
    if (authToken) {
      void logoutUser(authToken).catch(() => undefined);
    }
    setStoredAuthToken(null);
    setAuthToken(null);
    setCurrentUser(null);
  }, [authToken]);

  const handleLegacyAdminAuthenticated = useCallback((token: string) => {
    setStoredAdminToken(token);
    setLegacyAdminToken(token);
  }, []);

  const handleAdminLogout = useCallback(() => {
    if (currentUser && (currentUser.role === 'admin' || currentUser.role === 'operator')) {
      handleUserSignedOut();
      return;
    }
    if (legacyAdminToken) {
      void deleteAdminSession(legacyAdminToken).catch(() => undefined);
    }
    setStoredAdminToken(null);
    setLegacyAdminToken(null);
  }, [currentUser, handleUserSignedOut, legacyAdminToken]);

  // Automatically grant admin/operator RBAC users access to Smart Bins QR & Live Tracking
  const effectiveAdminToken =
    authToken && currentUser && (currentUser.role === 'admin' || currentUser.role === 'operator')
      ? authToken
      : legacyAdminToken;

  // Module 4 dispatch planning needs the QR household registry alongside Module 2 bins.
  const loadHouseholds = useCallback(
    async (signal?: AbortSignal) => {
      if (!effectiveAdminToken) {
        setHouseholds([]);
        return;
      }
      try {
        const res = await fetchHouseholds(effectiveAdminToken, signal);
        if (!signal?.aborted) {
          setHouseholds(res.households);
        }
      } catch {
        // Stop-target dropdown falls back to bins only when households cannot load.
      }
    },
    [effectiveAdminToken],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadHouseholds(controller.signal);
    return () => controller.abort();
  }, [loadHouseholds]);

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
    void loadSmartBins(controller.signal);
    void loadComplaints(controller.signal);
    void loadModule4Snapshots(controller.signal);

    const timer = window.setInterval(() => {
      void checkBackend();
      void loadSmartBins();
      void loadComplaints();
      void loadModule4Snapshots();
    }, POLL_INTERVAL_MS);

    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [checkBackend, loadSmartBins, loadComplaints, loadModule4Snapshots]);

  return (
    <div className="flex min-h-screen bg-background text-on-background">
      <Sidebar
        activeView={activeView}
        onSelect={setActiveView}
        connection={connection}
        currentUser={currentUser}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeView={activeView}
          connection={connection}
          isRefreshing={isRefreshing}
          authToken={authToken}
          currentUser={currentUser}
          onRefresh={() => void checkBackend()}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {activeView === 'overview' && (
            <OverviewView
              connection={connection}
              bins={smartBins}
              recentComplaints={complaintsRecent}
              complaintsSummary={complaintsSummary}
              dispatchSummary={dispatchSummary}
              recyclingSummary={recyclingSummary}
              aiStatus={aiStatus}
              authToken={authToken}
              currentUser={currentUser}
              onNavigate={setActiveView}
            />
          )}
          {activeView === 'auth' && (
            <AuthUsersView
              authToken={authToken}
              currentUser={currentUser}
              onAuthenticated={handleUserAuthenticated}
              onUserUpdated={handleUserUpdated}
              onSignedOut={handleUserSignedOut}
            />
          )}
          {activeView === 'staff' && (
            <StaffManagementView
              authToken={authToken}
              currentUser={currentUser}
              onGoToAuth={() => setActiveView('auth')}
            />
          )}
          {activeView === 'municipal' && (
            <MunicipalDashboardView
              token={authToken}
              user={currentUser}
              onNavigate={setActiveView}
            />
          )}
          {activeView === 'bins' && (
            <BinsView
              smartBins={smartBins}
              binsSummary={binsSummary}
              onRefreshBins={() => void loadSmartBins()}
              authToken={authToken}
              currentUser={currentUser}
              adminToken={effectiveAdminToken}
              onAdminAuthenticated={handleLegacyAdminAuthenticated}
              onAdminLogout={handleAdminLogout}
              onOpenCitizenQr={handleOpenCitizenQr}
            />
          )}
          {activeView === 'tracking' && (
            <LiveTrackingView
              adminToken={effectiveAdminToken}
              onAdminAuthenticated={handleLegacyAdminAuthenticated}
              onAdminLogout={handleAdminLogout}
            />
          )}
          {activeView === 'segregation' && <SegregationView />}
          {activeView === 'complaints' && (
            <ComplaintsView
              authToken={authToken}
              currentUser={currentUser}
              recentTickets={complaintsRecent}
              complaintsSummary={complaintsSummary}
              onRefreshComplaints={() => void loadComplaints()}
            />
          )}
          {activeView === 'dispatch' && (
            <DispatchView
              authToken={authToken}
              currentUser={currentUser}
              smartBins={smartBins}
              households={households}
            />
          )}
          {activeView === 'recycling' && (
            <RecyclingView authToken={authToken} currentUser={currentUser} />
          )}
          {activeView === 'citizen' && (
            <CitizenPortalView
              bins={smartBins}
              authToken={authToken}
              currentUser={currentUser}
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
