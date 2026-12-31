import {
  AlertTriangle,
  CheckCircle2,
  Home,
  MapPin,
  Navigation,
  QrCode,
  Radio,
  Send,
  ShieldCheck,
  Square,
  Ticket,
  Truck,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { StatusBadge } from '../components/StatusBadge.tsx';
import {
  ComplaintsApiError,
  complaintStatusTone,
  fetchMyComplaints,
  submitComplaint,
  trackComplaintTicket,
} from '../lib/complaintsApi.ts';
import {
  CollectionsApiError,
  createPickupRequestFromQr,
  fetchCitizenPickupStatus,
  getStoredCitizenSession,
  lookupHouseholdByQr,
  sendCitizenLocation,
  setStoredCitizenSession,
  stopCitizenLocation,
} from '../lib/collectionsApi.ts';
import type {
  AuthUser,
  CitizenPickupSummary,
  ComplaintCategory,
  ComplaintSeverity,
  ComplaintTicketRecord,
  PickupWasteType,
  PublicComplaintDetail,
  QrLookupResponse,
  SmartBinRecord,
} from '../types/waste.ts';
import { COMPLAINT_CATEGORIES } from '../types/waste.ts';

interface CitizenPortalViewProps {
  bins: SmartBinRecord[];
  authToken: string | null;
  currentUser: AuthUser | null;
  activeQrToken: string | null;
  onQrTokenChange: (token: string | null) => void;
}


const PICKUP_WASTE_TYPES: PickupWasteType[] = [
  'Wet & Dry',
  'Wet',
  'Dry',
  'Recyclable',
  'Mixed',
  'Bulk',
];

function formatGeoError(error: GeolocationPositionError): string {
  switch (error.code) {
    case error.PERMISSION_DENIED:
      return 'Location permission was denied. Enable GPS permission in your browser settings and click Start Sharing to try again.';
    case error.POSITION_UNAVAILABLE:
      return 'Your device location is currently unavailable. Check that GPS / Location Services are turned on and try again.';
    case error.TIMEOUT:
      return 'Timed out while trying to read your GPS position. Move near a window or open sky and try again.';
    default:
      return error.message || 'Unable to access browser GPS location.';
  }
}

export function CitizenPortalView({
  bins,
  authToken,
  currentUser,
  activeQrToken,
  onQrTokenChange,
}: CitizenPortalViewProps) {
  // ---- QR Home-to-Home Pickup State ----
  const [manualQrInput, setManualQrInput] = useState(activeQrToken ?? '');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [qrData, setQrData] = useState<QrLookupResponse | null>(null);

  const [wasteType, setWasteType] = useState<PickupWasteType>('Wet & Dry');
  const [pickupNotes, setPickupNotes] = useState('');
  const [submittingPickup, setSubmittingPickup] = useState(false);
  const [pickupError, setPickupError] = useState<string | null>(null);

  const [pickup, setPickup] = useState<CitizenPickupSummary | null>(null);
  const [trackingToken, setTrackingToken] = useState<string | null>(null);

  // Explicit GPS sharing state
  const [consentChecked, setConsentChecked] = useState(false);
  const [isSharingGps, setIsSharingGps] = useState(false);
  const [gpsStatusMessage, setGpsStatusMessage] = useState<string | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [lastCoords, setLastCoords] = useState<{
    lat: number;
    lng: number;
    accuracy: number | null;
    sentAt: string;
  } | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const lastSentAtRef = useRef<number>(0);

  const clearGpsWatch = useCallback(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsSharingGps(false);
  }, []);

  // Cleanup GPS watch on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  // Load household details & restore existing pickup session when QR token changes
  useEffect(() => {
    clearGpsWatch();
    setGpsError(null);
    setGpsStatusMessage(null);
    setLastCoords(null);
    setPickupError(null);

    if (!activeQrToken) {
      setQrData(null);
      setPickup(null);
      setTrackingToken(null);
      setLookupError(null);
      return;
    }

    setManualQrInput(activeQrToken);
    const controller = new AbortController();
    setLookupLoading(true);
    setLookupError(null);

    lookupHouseholdByQr(activeQrToken, controller.signal)
      .then(async (data) => {
        if (controller.signal.aborted) return;
        setQrData(data);

        const stored = getStoredCitizenSession(activeQrToken);
        if (stored) {
          try {
            const statusRes = await fetchCitizenPickupStatus(
              stored.pickupId,
              stored.trackingToken,
              controller.signal,
            );
            if (!controller.signal.aborted) {
              setPickup(statusRes.pickup);
              setTrackingToken(stored.trackingToken);
              setConsentChecked(statusRes.pickup.locationConsentGranted);
            }
          } catch {
            setStoredCitizenSession(activeQrToken, null);
            setPickup(null);
            setTrackingToken(null);
          }
        } else {
          setPickup(null);
          setTrackingToken(null);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setQrData(null);
        setLookupError(
          err instanceof CollectionsApiError
            ? err.message
            : 'Unable to verify household QR code.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLookupLoading(false);
        }
      });

    return () => controller.abort();
  }, [activeQrToken, clearGpsWatch]);

  // Poll own pickup status every 5s; auto-stop GPS if admin completes or cancels pickup
  useEffect(() => {
    if (!pickup || !trackingToken) return;
    if (pickup.status === 'completed' || pickup.status === 'cancelled') {
      if (isSharingGps) {
        clearGpsWatch();
        setGpsStatusMessage(
          `Pickup ${pickup.status}. Live location sharing stopped automatically.`,
        );
      }
      return;
    }

    const controller = new AbortController();
    const timer = window.setInterval(() => {
      fetchCitizenPickupStatus(pickup.id, trackingToken, controller.signal)
        .then((res) => {
          if (controller.signal.aborted) return;
          setPickup(res.pickup);
          if (res.pickup.status === 'completed' || res.pickup.status === 'cancelled') {
            clearGpsWatch();
            setGpsStatusMessage(
              `Pickup ${res.pickup.status}. Live location sharing stopped automatically.`,
            );
          }
        })
        .catch(() => {
          // Ignore transient poll errors
        });
    }, 5000);

    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [pickup, trackingToken, isSharingGps, clearGpsWatch]);

  const handleLoadManualQr = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = manualQrInput.trim();
    if (!trimmed) return;
    // Allow pasting a full scanned URL or bare QR token
    try {
      const parsed = new URL(trimmed);
      const tokenParam = parsed.searchParams.get('qr');
      if (tokenParam) {
        onQrTokenChange(tokenParam);
        return;
      }
    } catch {
      // Bare token input
    }
    onQrTokenChange(trimmed);
  };

  const handleSubmitPickupRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeQrToken) return;

    setSubmittingPickup(true);
    setPickupError(null);
    setGpsError(null);
    try {
      const result = await createPickupRequestFromQr(activeQrToken, {
        wasteType,
        notes: pickupNotes.trim() || undefined,
      });
      setPickup(result.pickup);
      setTrackingToken(result.trackingToken);
      setStoredCitizenSession(activeQrToken, {
        pickupId: result.pickup.id,
        trackingToken: result.trackingToken,
      });
      setPickupNotes('');
      setGpsStatusMessage(
        'Pickup request submitted. Grant permission below and click Start Sharing to share your live GPS with the admin.',
      );
    } catch (err) {
      setPickupError(
        err instanceof CollectionsApiError
          ? err.message
          : 'Could not submit garbage pickup request.',
      );
    } finally {
      setSubmittingPickup(false);
    }
  };

  const pushPosition = useCallback(
    async (position: GeolocationPosition, targetPickupId: number, token: string, force = false) => {
      const now = Date.now();
      if (!force && now - lastSentAtRef.current < 8000) {
        return;
      }
      lastSentAtRef.current = now;

      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      const accuracy = Number.isFinite(position.coords.accuracy)
        ? position.coords.accuracy
        : null;

      try {
        const res = await sendCitizenLocation(targetPickupId, token, {
          consentGranted: true,
          latitude: lat,
          longitude: lng,
          accuracyMeters: accuracy,
        });
        setPickup(res.pickup);
        setLastCoords({
          lat,
          lng,
          accuracy: accuracy !== null ? Number(accuracy.toFixed(1)) : null,
          sentAt: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        });
        setGpsError(null);
        setGpsStatusMessage('Live GPS location is actively shared with Ward 4 Admin.');
      } catch (err) {
        if (err instanceof CollectionsApiError && err.status === 409) {
          clearGpsWatch();
          setGpsStatusMessage(err.message);
          return;
        }
        setGpsError(
          err instanceof Error ? err.message : 'Failed to send location update.',
        );
      }
    },
    [clearGpsWatch],
  );

  const handleStartSharing = () => {
    if (!pickup || !trackingToken) return;
    setGpsError(null);

    if (!consentChecked) {
      setGpsError('Please tick the consent box confirming you want to share your live GPS location.');
      return;
    }

    if (pickup.status === 'completed' || pickup.status === 'cancelled') {
      setGpsError(`Location sharing is disabled because this request is ${pickup.status}.`);
      return;
    }

    const isLocalhost =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (!window.isSecureContext && !isLocalhost) {
      setGpsError(
        'Browser GPS requires HTTPS on mobile phones. Open this site over HTTPS (or test on localhost) to enable live GPS sharing.',
      );
      return;
    }

    if (!('geolocation' in navigator)) {
      setGpsError('This browser does not support the GPS Geolocation API.');
      return;
    }

    clearGpsWatch();
    setIsSharingGps(true);
    setGpsStatusMessage('Requesting GPS permission from your browser...');
    lastSentAtRef.current = 0;

    navigator.geolocation.getCurrentPosition(
      (position) => {
        void pushPosition(position, pickup.id, trackingToken, true);

        const watchId = navigator.geolocation.watchPosition(
          (nextPos) => {
            void pushPosition(nextPos, pickup.id, trackingToken, false);
          },
          (watchErr) => {
            setGpsError(formatGeoError(watchErr));
            if (watchErr.code === watchErr.PERMISSION_DENIED) {
              clearGpsWatch();
            }
          },
          {
            enableHighAccuracy: true,
            maximumAge: 5000,
            timeout: 15000,
          },
        );
        watchIdRef.current = watchId;
      },
      (err) => {
        clearGpsWatch();
        setGpsStatusMessage(null);
        setGpsError(formatGeoError(err));
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      },
    );
  };

  const handleStopSharing = async () => {
    clearGpsWatch();
    setGpsStatusMessage('Live location sharing stopped.');
    if (!pickup || !trackingToken) return;
    try {
      const res = await stopCitizenLocation(pickup.id, trackingToken);
      setPickup(res.pickup);
    } catch {
      // Watch is already cleared locally
    }
  };

  const handleStartNewPickupAfterClose = () => {
    if (activeQrToken) {
      setStoredCitizenSession(activeQrToken, null);
    }
    clearGpsWatch();
    setPickup(null);
    setTrackingToken(null);
    setLastCoords(null);
    setGpsStatusMessage(null);
    setGpsError(null);
  };

  // ---- Module 3: Live complaint submission, tracking & bin QR sticker ----
  const [selectedBinCode, setSelectedBinCode] = useState(() => {
    const binParam = new URLSearchParams(window.location.search).get('bin');
    if (binParam && bins.some((b) => b.binCode === binParam)) {
      return binParam;
    }
    return bins[0]?.binCode ?? 'W4-BN-001';
  });

  const [linkedBinCode, setLinkedBinCode] = useState('');
  const [category, setCategory] = useState<ComplaintCategory>('Overflowing Bin');
  const [severity, setSeverity] = useState<ComplaintSeverity>('Medium');
  const [location, setLocation] = useState('');
  const [zone, setZone] = useState('Zone A');
  const [summaryText, setSummaryText] = useState('');
  const [contact, setContact] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<ComplaintTicketRecord | null>(null);

  const [myTickets, setMyTickets] = useState<ComplaintTicketRecord[]>([]);
  const [trackInput, setTrackInput] = useState('');
  const [tracking, setTracking] = useState(false);
  const [trackedTicket, setTrackedTicket] = useState<PublicComplaintDetail | null>(null);
  const [trackError, setTrackError] = useState<string | null>(null);

  const isCitizen = Boolean(authToken && currentUser?.role === 'citizen');

  useEffect(() => {
    setContact(currentUser?.email ?? '');
  }, [currentUser]);

  const loadMyTickets = useCallback(
    async (signal?: AbortSignal) => {
      if (!authToken || !isCitizen) {
        setMyTickets([]);
        return;
      }
      try {
        const res = await fetchMyComplaints(authToken, signal);
        if (!signal?.aborted) {
          setMyTickets(res.complaints);
        }
      } catch {
        // Non-blocking: ticket list simply stays empty until refresh.
      }
    },
    [authToken, isCitizen],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadMyTickets(controller.signal);
    return () => controller.abort();
  }, [loadMyTickets]);

  const qrValue = `${window.location.origin}/?bin=${encodeURIComponent(selectedBinCode)}&view=citizen`;

  const handleSubmitComplaint = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!location.trim() || !summaryText.trim()) return;
    setSubmitting(true);
    setSubmitError(null);
    setSubmittedTicket(null);
    try {
      const res = await submitComplaint(
        {
          category,
          severity,
          location: location.trim(),
          zone,
          summary: summaryText.trim(),
          binCode: linkedBinCode || undefined,
          reportedVia: 'Citizen Portal',
          reporterContact: contact.trim() || undefined,
        },
        authToken,
      );
      setSubmittedTicket(res.complaint);
      setSummaryText('');
      setTrackInput(res.complaint.ticketNo);
      void loadMyTickets();
    } catch (err) {
      setSubmitError(
        err instanceof ComplaintsApiError || err instanceof Error
          ? err.message
          : 'Could not submit your complaint. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrackTicket = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = trackInput.trim();
    if (!trimmed) return;
    setTracking(true);
    setTrackError(null);
    setTrackedTicket(null);
    try {
      const res = await trackComplaintTicket(trimmed);
      setTrackedTicket(res.ticket);
    } catch (err) {
      setTrackError(
        err instanceof ComplaintsApiError || err instanceof Error
          ? err.message
          : 'Could not track that ticket number.',
      );
    } finally {
      setTracking(false);
    }
  };


  const isPickupClosed = pickup?.status === 'completed' || pickup?.status === 'cancelled';

  return (
    <div className="space-y-6">
      {/* QR-Based Home-to-Home Collection Portal (Live SQLite + GPS Consent) */}
      <section className="rounded-2xl border border-primary/25 bg-surface p-5 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-3 border-b border-border/70 pb-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-on-primary">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-on-surface">
                Home-to-Home QR Waste Pickup &amp; Live Location
              </h2>
              <p className="text-xs text-muted">
                Scan a household QR code from <strong>Smart Bins</strong> to request pickup and share live GPS with explicit consent.
              </p>
            </div>
          </div>

          {activeQrToken && (
            <button
              type="button"
              onClick={() => onQrTokenChange(null)}
              className="w-fit rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted hover:bg-surface-muted hover:text-on-surface"
            >
              Change QR
            </button>
          )}
        </div>

        {!activeQrToken ? (
          <form onSubmit={handleLoadManualQr} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={manualQrInput}
              onChange={(e) => setManualQrInput(e.target.value)}
              placeholder="Paste scanned QR link or token from Smart Bins..."
              className="flex-1 rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface placeholder:text-muted focus:border-primary focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>Open Household</span>
            </button>
          </form>
        ) : lookupLoading ? (
          <p className="py-8 text-center text-sm text-muted">
            Verifying household QR code with server...
          </p>
        ) : lookupError ? (
          <div className="mt-4 rounded-xl border border-danger/25 bg-danger-soft p-4 text-xs font-medium text-danger">
            {lookupError}
          </div>
        ) : qrData ? (
          <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Household Details Card */}
            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-xl border border-border bg-background/60 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                  <Home className="h-4 w-4" />
                  <span>Verified Household Details</span>
                </div>
                <p className="mt-2 font-mono text-lg font-bold text-on-surface">
                  {qrData.household.householdCode}
                </p>
                <p className="font-mono text-xs font-semibold text-primary">
                  BIN: {qrData.household.binCode}
                </p>
                <dl className="mt-3 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted">Household</dt>
                    <dd className="font-medium text-on-surface">{qrData.household.residentName}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted">Zone</dt>
                    <dd className="font-medium text-on-surface">{qrData.household.zone}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted">Stream</dt>
                    <dd className="font-medium text-on-surface">{qrData.household.wasteStream}</dd>
                  </div>
                  <div className="pt-1 text-muted">{qrData.household.address}</div>
                </dl>
              </div>

              {/* Privacy Promise */}
              <div className="flex items-start gap-2.5 rounded-xl border border-primary/20 bg-primary-soft/60 p-3.5 text-xs text-primary">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  <strong>Privacy first:</strong> Your GPS location is never tracked without
                  consent. Sharing starts only when you click <strong>Start Sharing</strong> and
                  stops automatically when you click <strong>Stop Sharing</strong> or pickup is
                  completed.
                </p>
              </div>
            </div>

            {/* Pickup Request + Live GPS Controls */}
            <div className="space-y-4 lg:col-span-7">
              {!pickup ? (
                <form
                  onSubmit={handleSubmitPickupRequest}
                  className="space-y-4 rounded-xl border border-border bg-surface p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-on-surface">
                      Request Garbage Pickup
                    </h3>
                    {qrData.hasActivePickup && (
                      <StatusBadge
                        label={`Active: ${qrData.activePickupCode ?? ''} (${qrData.activePickupStatus ?? ''})`}
                        tone="warn"
                      />
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block space-y-1 text-xs font-medium text-on-surface">
                      <span>Waste Type</span>
                      <select
                        value={wasteType}
                        onChange={(e) => setWasteType(e.target.value as PickupWasteType)}
                        className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                      >
                        {PICKUP_WASTE_TYPES.map((type) => (
                          <option key={type} value={type}>
                            {type}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1 text-xs font-medium text-on-surface">
                      <span>Gate / Pickup Note (optional)</span>
                      <input
                        type="text"
                        value={pickupNotes}
                        onChange={(e) => setPickupNotes(e.target.value)}
                        placeholder="e.g., Placed near green gate"
                        className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                      />
                    </label>
                  </div>

                  {pickupError && (
                    <div className="rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
                      {pickupError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submittingPickup}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover disabled:opacity-60"
                  >
                    <Truck className="h-4 w-4" />
                    <span>
                      {submittingPickup ? 'Submitting Request...' : 'Garbage Pickup Request'}
                    </span>
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  {/* Live Status Stepper */}
                  <div className="rounded-xl border border-border bg-surface p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-bold text-on-surface">
                          Request {pickup.requestCode}
                        </p>
                        <p className="text-xs text-muted">
                          {pickup.wasteType}
                          {pickup.notes ? ` · ${pickup.notes}` : ''}
                        </p>
                      </div>
                      <StatusBadge
                        label={pickup.status.toUpperCase()}
                        tone={
                          pickup.status === 'completed'
                            ? 'success'
                            : pickup.status === 'accepted'
                              ? 'info'
                              : pickup.status === 'cancelled'
                                ? 'neutral'
                                : 'warn'
                        }
                      />
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px] font-medium">
                      <div className="rounded-lg bg-primary-soft px-2 py-1.5 text-primary">
                        1. Requested
                      </div>
                      <div
                        className={`rounded-lg px-2 py-1.5 ${
                          pickup.status === 'accepted' || pickup.status === 'completed'
                            ? 'bg-info-soft text-info'
                            : 'bg-surface-muted text-muted'
                        }`}
                      >
                        2. {pickup.assignedWorkerName ? `Worker: ${pickup.assignedWorkerName}` : 'Worker Assigned'}
                      </div>
                      <div
                        className={`rounded-lg px-2 py-1.5 ${
                          pickup.status === 'completed'
                            ? 'bg-primary-soft text-primary'
                            : 'bg-surface-muted text-muted'
                        }`}
                      >
                        3. Completed
                      </div>
                    </div>

                    {isPickupClosed && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/20 bg-primary-soft/50 px-3 py-2 text-xs text-primary">
                        <span>
                          This pickup request is <strong>{pickup.status}</strong>. Location sharing is closed.
                        </span>
                        <button
                          type="button"
                          onClick={handleStartNewPickupAfterClose}
                          className="font-semibold underline"
                        >
                          New Request
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Live GPS Sharing Panel */}
                  <div className="rounded-xl border border-border bg-background/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex items-center gap-2 text-sm font-semibold text-on-surface">
                        <MapPin className="h-4 w-4 text-primary" />
                        <span>Live Location Sharing (GPS)</span>
                      </h3>
                      <StatusBadge
                        label={isSharingGps ? 'Sharing Live' : 'Not Sharing'}
                        tone={isSharingGps ? 'success' : 'neutral'}
                      />
                    </div>

                    {!isPickupClosed && (
                      <>
                        <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-surface p-3 text-xs text-on-surface">
                          <input
                            type="checkbox"
                            checked={consentChecked}
                            onChange={(e) => setConsentChecked(e.target.checked)}
                            disabled={isSharingGps}
                            className="mt-0.5 rounded border-border accent-primary"
                          />
                          <span>
                            I give explicit permission to share my live GPS location with the
                            Sangamner Ward 4 Admin so the collection worker can locate my pickup.
                          </span>
                        </label>

                        <div className="mt-3 flex flex-wrap gap-2.5">
                          <button
                            type="button"
                            onClick={handleStartSharing}
                            disabled={isSharingGps}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2.5 text-xs font-semibold text-on-primary transition-colors hover:bg-primary-hover disabled:opacity-50"
                          >
                            <Navigation className="h-3.5 w-3.5" />
                            <span>Start Sharing</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleStopSharing()}
                            disabled={!isSharingGps && !pickup.locationSharingActive}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-danger/30 bg-danger-soft px-4 py-2.5 text-xs font-semibold text-danger transition-colors hover:bg-danger hover:text-white disabled:opacity-50"
                          >
                            <Square className="h-3.5 w-3.5" />
                            <span>Stop Sharing</span>
                          </button>
                        </div>
                      </>
                    )}

                    {gpsStatusMessage && (
                      <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-primary">
                        {isSharingGps ? (
                          <Radio className="h-3.5 w-3.5 animate-pulse" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        <span>{gpsStatusMessage}</span>
                      </p>
                    )}

                    {gpsError && (
                      <p className="mt-3 flex items-start gap-2 rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>{gpsError}</span>
                      </p>
                    )}

                    {lastCoords && (
                      <div className="mt-3 rounded-lg border border-border bg-surface px-3 py-2 font-mono text-[11px] text-muted">
                        Last shared: <strong className="text-on-surface">{lastCoords.lat.toFixed(6)}, {lastCoords.lng.toFixed(6)}</strong>
                        {lastCoords.accuracy !== null ? ` · ±${lastCoords.accuracy}m` : ''} · {lastCoords.sentAt}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </section>

      {/* Module 3: Live complaint submission, ticket tracking & bin QR sticker */}
      <section className="rounded-2xl border border-primary/25 bg-surface p-5 shadow-xs sm:p-6">
        <div className="flex items-start gap-3 border-b border-border/70 pb-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-on-primary">
            <Ticket className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold tracking-tight text-on-surface">
              Report a Waste Issue &amp; Track Your Ticket
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Submissions are saved to the Ward 4 SQLite complaints queue and receive a real{' '}
              <code className="font-mono">CMP-…</code> ticket number. Anonymous reports are
              accepted; signing in links tickets to your account.
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-5">
          <form
            onSubmit={handleSubmitComplaint}
            className="space-y-4 rounded-xl border border-border bg-surface p-4 shadow-xs lg:col-span-3"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5 text-xs font-medium text-on-surface">
                <span>Issue Category</span>
                <select
                  value={category}
                  onChange={(e) => {
                    const next = e.target.value as ComplaintCategory;
                    setCategory(next);
                    if (
                      (next === 'Overflowing Bin' || next === 'Illegal Dumping') &&
                      severity === 'Low'
                    ) {
                      setSeverity('High');
                    }
                  }}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                >
                  {COMPLAINT_CATEGORIES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5 text-xs font-medium text-on-surface">
                <span>Severity</span>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as ComplaintSeverity)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                >
                  {(['High', 'Medium', 'Low'] as const).map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5 text-xs font-medium text-on-surface">
                <span>Location / Landmark</span>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  required
                  minLength={3}
                  maxLength={160}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                  placeholder="Street name or landmark"
                />
              </label>

              <label className="block space-y-1.5 text-xs font-medium text-on-surface">
                <span>Ward Zone</span>
                <select
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                >
                  {['Zone A', 'Zone B', 'Zone C'].map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5 text-xs font-medium text-on-surface">
                <span>Related Smart Bin (optional)</span>
                <select
                  value={linkedBinCode}
                  onChange={(e) => setLinkedBinCode(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="">No specific bin</option>
                  {bins.map((bin) => (
                    <option key={bin.id} value={bin.binCode}>
                      {bin.binCode} — {bin.location}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5 text-xs font-medium text-on-surface">
                <span>Contact for Follow-up (optional)</span>
                <input
                  type="text"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  maxLength={120}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                  placeholder="Phone or email"
                />
              </label>
            </div>

            <label className="block space-y-1.5 text-xs font-medium text-on-surface">
              <span>Description</span>
              <textarea
                value={summaryText}
                onChange={(e) => setSummaryText(e.target.value)}
                rows={3}
                required
                minLength={5}
                maxLength={500}
                placeholder="Describe the issue (e.g., bags piled beside the bin)..."
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-on-surface placeholder:text-muted focus:border-primary focus:outline-none"
              />
            </label>

            {submitError && (
              <p className="flex items-start gap-2 rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{submitError}</span>
              </p>
            )}

            {submittedTicket && (
              <div className="space-y-2 rounded-lg border border-primary/25 bg-primary-soft/60 px-3.5 py-3 text-xs text-primary">
                <p className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    Complaint submitted. Your ticket number is{' '}
                    <code className="font-mono text-on-surface">{submittedTicket.ticketNo}</code>.
                  </span>
                </p>
                <p>
                  Current status: <strong>{submittedTicket.status}</strong>
                  {submittedTicket.binCode ? ` · linked to bin ${submittedTicket.binCode}` : ''} ·
                  save this number to track progress below or in Complaints Triage.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              <span>{submitting ? 'Submitting Complaint...' : 'Submit Complaint'}</span>
            </button>

            {myTickets.length > 0 && (
              <div className="border-t border-border/70 pt-4">
                <h3 className="mb-2 text-xs font-semibold text-on-surface">
                  My Submitted Tickets ({myTickets.length})
                </h3>
                <ul className="space-y-2">
                  {myTickets.map((ticket) => (
                    <li
                      key={ticket.id}
                      className="rounded-lg border border-border/80 bg-surface-muted/40 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-on-surface">
                          {ticket.ticketNo}
                        </span>
                        <StatusBadge
                          label={ticket.status}
                          tone={complaintStatusTone(ticket.status)}
                        />
                      </div>
                      <p className="mt-1 font-medium text-on-surface">
                        {ticket.category} — {ticket.location}
                      </p>
                      <p className="text-muted">{ticket.summary}</p>
                      {ticket.resolutionNote && (
                        <p className="mt-1 text-primary">Resolution: {ticket.resolutionNote}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </form>

          <div className="space-y-5 lg:col-span-2">
            <form
              onSubmit={handleTrackTicket}
              className="space-y-3 rounded-xl border border-border bg-surface p-4 shadow-xs"
            >
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-on-surface">
                <Ticket className="h-4 w-4 text-primary" />
                <span>Track Ticket Status</span>
              </h3>
              <p className="text-xs text-muted">
                Enter any ticket number to see its live status and timeline without exposing
                reporter contact details.
              </p>
              <div className="flex flex-col gap-2">
                <input
                  type="text"
                  value={trackInput}
                  onChange={(e) => setTrackInput(e.target.value)}
                  placeholder="CMP-4091"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface focus:border-primary focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={tracking}
                  className="rounded-lg bg-primary-soft px-4 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-on-primary disabled:opacity-60"
                >
                  {tracking ? 'Tracking...' : 'Track Ticket'}
                </button>
              </div>

              {trackError && (
                <p className="rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
                  {trackError}
                </p>
              )}

              {trackedTicket && (
                <div className="rounded-lg border border-border bg-background/50 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-on-surface">
                      {trackedTicket.ticketNo}
                    </span>
                    <StatusBadge
                      label={trackedTicket.status}
                      tone={complaintStatusTone(trackedTicket.status)}
                    />
                  </div>
                  <p className="mt-1.5 font-medium text-on-surface">
                    {trackedTicket.category} — {trackedTicket.location}
                  </p>
                  <p className="mt-0.5 text-muted">{trackedTicket.summary}</p>
                  {trackedTicket.resolutionNote && (
                    <p className="mt-2 rounded-md border border-primary/20 bg-primary-soft/50 px-2.5 py-1.5 text-primary">
                      Resolution: {trackedTicket.resolutionNote}
                    </p>
                  )}
                  {trackedTicket.events.length > 0 && (
                    <ol className="mt-2.5 space-y-1.5 border-l border-border/80 pl-3">
                      {trackedTicket.events.map((event) => (
                        <li key={event.id} className="relative text-[11px]">
                          <span className="absolute top-1.5 -left-[17px] h-1.5 w-1.5 rounded-full bg-primary" />
                          <span className="font-mono font-semibold text-on-surface">
                            {event.eventType}
                          </span>{' '}
                          <span className="text-muted">{event.message}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </form>

            <section className="flex flex-col items-center rounded-xl border border-border bg-surface p-5 text-center shadow-xs">
              <h2 className="text-sm font-semibold text-on-surface">Bin QR Reporting Sticker</h2>
              <p className="mt-1 text-xs text-muted">
                Select a smart bin to preview its citizen scan-to-report QR code.
              </p>

              <select
                value={selectedBinCode}
                onChange={(e) => setSelectedBinCode(e.target.value)}
                className="mt-3 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface focus:border-primary focus:outline-none"
              >
                {bins.map((bin) => (
                  <option key={bin.id} value={bin.binCode}>
                    {bin.binCode} — {bin.location}
                  </option>
                ))}
              </select>

              <div className="mt-5 rounded-xl border border-border bg-white p-4 shadow-xs">
                <QRCodeSVG value={qrValue} size={168} fgColor="#14201a" bgColor="#ffffff" />
              </div>

              <p className="mt-3 font-mono text-xs font-semibold text-on-surface">
                {selectedBinCode}
              </p>
              <p className="mt-1 max-w-xs break-all font-mono text-[11px] text-muted">
                {qrValue}
              </p>
            </section>
          </div>
        </div>
      </section>
    </div>
  );
}
