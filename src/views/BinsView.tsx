import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  LogOut,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import smartDustbinsImg from '../assets/images/smart-dustbins.jpg';
import { AdminAccessCard } from '../components/AdminAccessCard.tsx';
import { BinDetailModal } from '../components/BinDetailModal.tsx';
import { QrStickerModal } from '../components/QrStickerModal.tsx';
import { SparkBar } from '../components/SparkBar.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import {
  acknowledgeBinAlert,
  createSmartBin,
  fetchBinAlerts,
  fetchSmartBins,
  formatRelativeTime,
  resolveBinAlert,
} from '../lib/binsApi.ts';
import {
  buildHouseholdQrUrl,
  CollectionsApiError,
  fetchHouseholds,
  registerHousehold,
} from '../lib/collectionsApi.ts';
import type {
  AuthUser,
  BinAlertRecord,
  BinsSummary,
  BinStream,
  HouseholdRecord,
  HouseholdWasteStream,
  SmartBinRecord,
  SmartBinStatus,
} from '../types/waste.ts';

interface BinsViewProps {
  smartBins: SmartBinRecord[];
  binsSummary: BinsSummary | null;
  onRefreshBins: () => void;
  authToken: string | null;
  currentUser: AuthUser | null;
  adminToken: string | null;
  onAdminAuthenticated: (token: string) => void;
  onAdminLogout: () => void;
  onOpenCitizenQr: (household: HouseholdRecord) => void;
}

const STATUS_FILTERS: Array<'All' | SmartBinStatus> = [
  'All',
  'Critical',
  'Attention',
  'Normal',
  'Offline',
  'Maintenance',
];

const BIN_STREAMS: BinStream[] = ['Dry', 'Wet', 'Mixed', 'Recyclable'];
const WASTE_STREAMS: HouseholdWasteStream[] = ['Wet & Dry', 'Wet', 'Dry', 'Recyclable'];

const BIN_STATUS_TONE: Record<SmartBinStatus, 'danger' | 'warn' | 'neutral' | 'success' | 'info'> = {
  Critical: 'danger',
  Attention: 'warn',
  Offline: 'neutral',
  Maintenance: 'info',
  Normal: 'success',
};

export function BinsView({
  smartBins,
  binsSummary,
  onRefreshBins,
  authToken,
  currentUser,
  adminToken,
  onAdminAuthenticated,
  onAdminLogout,
  onOpenCitizenQr,
}: BinsViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | SmartBinStatus>('All');
  const [filteredBins, setFilteredBins] = useState<SmartBinRecord[]>(smartBins);
  const [binsLoading, setBinsLoading] = useState(false);
  const [binsError, setBinsError] = useState<string | null>(null);
  const [selectedBinId, setSelectedBinId] = useState<number | null>(null);

  const [alerts, setAlerts] = useState<BinAlertRecord[]>([]);
  const [showCreateBin, setShowCreateBin] = useState(false);
  const [creatingBin, setCreatingBin] = useState(false);
  const [newBinKey, setNewBinKey] = useState<{ binCode: string; sensorKey: string } | null>(null);
  const [copiedBinKey, setCopiedBinKey] = useState(false);
  const [nbCode, setNbCode] = useState('');
  const [nbLocation, setNbLocation] = useState('');
  const [nbZone, setNbZone] = useState('Zone A');
  const [nbStream, setNbStream] = useState<BinStream>('Mixed');
  const [nbCapacity, setNbCapacity] = useState('240');

  const role = currentUser?.role;
  const isStaff = Boolean(authToken && (role === 'admin' || role === 'operator' || role === 'worker'));
  const isManager = Boolean(authToken && (role === 'admin' || role === 'operator'));

  // Household QR Registry state (backed by SQLite via /api/v1/collections/households)
  const [households, setHouseholds] = useState<HouseholdRecord[]>([]);
  const [loadingHouseholds, setLoadingHouseholds] = useState(false);
  const [hhError, setHhError] = useState<string | null>(null);
  const [selectedHousehold, setSelectedHousehold] = useState<HouseholdRecord | null>(null);
  const [qrBaseUrl, setQrBaseUrl] = useState(() => window.location.origin);
  const [showAddForm, setShowAddForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createdMsg, setCreatedMsg] = useState<string | null>(null);

  const [newHouseholdCode, setNewHouseholdCode] = useState('');
  const [newBinCode, setNewBinCode] = useState('');
  const [newResidentName, setNewResidentName] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newZone, setNewZone] = useState('Zone A');
  const [newStream, setNewStream] = useState<HouseholdWasteStream>('Wet & Dry');

  // Keep live filtered bins synced with API
  const loadFilteredBins = useCallback(
    async (signal?: AbortSignal) => {
      setBinsLoading(true);
      setBinsError(null);
      try {
        const [binsRes, alertsRes] = await Promise.all([
          fetchSmartBins({ search: query, status: statusFilter }, signal),
          fetchBinAlerts({ status: 'open' }, signal),
        ]);
        if (!signal?.aborted) {
          setFilteredBins(binsRes.bins);
          setAlerts(alertsRes.alerts);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setBinsError(err instanceof Error ? err.message : 'Unable to load smart bins.');
        }
      } finally {
        if (!signal?.aborted) {
          setBinsLoading(false);
        }
      }
    },
    [query, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadFilteredBins(controller.signal);
    return () => controller.abort();
  }, [loadFilteredBins, smartBins]);

  const handleCreateSmartBin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authToken) return;
    setCreatingBin(true);
    setBinsError(null);
    setNewBinKey(null);
    try {
      const res = await createSmartBin(authToken, {
        binCode: nbCode.trim().toUpperCase(),
        location: nbLocation.trim(),
        zone: nbZone.trim(),
        stream: nbStream,
        capacityLiters: Number(nbCapacity) || 240,
      });
      setNewBinKey({ binCode: res.bin.binCode, sensorKey: res.sensorKey });
      setCopiedBinKey(false);
      setNbCode('');
      setNbLocation('');
      setShowCreateBin(false);
      onRefreshBins();
      void loadFilteredBins();
    } catch (err) {
      setBinsError(err instanceof Error ? err.message : 'Unable to register smart bin.');
    } finally {
      setCreatingBin(false);
    }
  };

  const handleAlertAction = async (alertId: number, action: 'ack' | 'resolve') => {
    if (!authToken) return;
    try {
      if (action === 'ack') {
        await acknowledgeBinAlert(authToken, alertId);
      } else {
        await resolveBinAlert(authToken, alertId);
      }
      onRefreshBins();
      void loadFilteredBins();
    } catch (err) {
      setBinsError(err instanceof Error ? err.message : 'Unable to update alert.');
    }
  };

  const loadHouseholds = useCallback(
    async (signal?: AbortSignal) => {
      if (!adminToken) {
        return;
      }
      setLoadingHouseholds(true);
      setHhError(null);
      try {
        const res = await fetchHouseholds(adminToken, signal);
        if (!signal?.aborted) {
          setHouseholds(res.households);
        }
      } catch (err) {
        if (signal?.aborted) {
          return;
        }
        if (err instanceof CollectionsApiError && err.status === 401) {
          onAdminLogout();
          return;
        }
        setHhError(err instanceof Error ? err.message : 'Unable to load households.');
      } finally {
        if (!signal?.aborted) {
          setLoadingHouseholds(false);
        }
      }
    },
    [adminToken, onAdminLogout],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadHouseholds(controller.signal);
    return () => controller.abort();
  }, [loadHouseholds]);

  const handleRegisterHousehold = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!adminToken) return;
    setCreating(true);
    setHhError(null);
    setCreatedMsg(null);
    try {
      const { household } = await registerHousehold(adminToken, {
        householdCode: newHouseholdCode.trim().toUpperCase(),
        binCode: newBinCode.trim().toUpperCase(),
        residentName: newResidentName.trim(),
        address: newAddress.trim(),
        zone: newZone.trim(),
        wasteStream: newStream,
      });
      setHouseholds((prev) =>
        [...prev, household].sort((a, b) => a.householdCode.localeCompare(b.householdCode)),
      );
      setCreatedMsg(`Registered ${household.householdCode} (${household.binCode}) with a unique QR code.`);
      setNewHouseholdCode('');
      setNewBinCode('');
      setNewResidentName('');
      setNewAddress('');
      setShowAddForm(false);
    } catch (err) {
      setHhError(err instanceof Error ? err.message : 'Unable to register household.');
    } finally {
      setCreating(false);
    }
  };

  const handleQuickDownload = (household: HouseholdRecord) => {
    const el = document.querySelector<SVGElement>(`[data-qr-hh="${household.householdCode}"] svg`);
    if (!el) {
      setSelectedHousehold(household);
      return;
    }
    const serialized = new XMLSerializer().serializeToString(el);
    const img = new Image();
    const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 560;
      canvas.height = 660;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#0f6b4f';
      ctx.lineWidth = 4;
      ctx.strokeRect(16, 16, canvas.width - 32, canvas.height - 32);
      ctx.fillStyle = '#0f6b4f';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SANGAMNER WARD 4 · SMART WASTE', canvas.width / 2, 62);
      ctx.drawImage(img, 80, 90, 400, 400);
      ctx.fillStyle = '#14201a';
      ctx.font = 'bold 28px monospace';
      ctx.fillText(household.householdCode, canvas.width / 2, 540);
      ctx.fillStyle = '#0f6b4f';
      ctx.font = '600 20px monospace';
      ctx.fillText(`BIN: ${household.binCode} · ${household.zone}`, canvas.width / 2, 578);
      ctx.fillStyle = '#52625a';
      ctx.font = '16px sans-serif';
      ctx.fillText(household.residentName, canvas.width / 2, 612);
      URL.revokeObjectURL(url);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `${household.householdCode}_${household.binCode}_QR.png`;
      a.click();
    };
    img.src = url;
  };

  const handlePrintAll = () => {
    if (households.length === 0) return;
    const escape = (val: string) =>
      val.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const cardsHtml = households
      .map((hh) => {
        const el = document.querySelector<SVGElement>(`[data-qr-hh="${hh.householdCode}"] svg`);
        const svgMarkup = el ? new XMLSerializer().serializeToString(el) : '';
        return `<div class="sticker">
          <div class="brand">Sangamner Ward 4 · Waste Pickup</div>
          <div class="qr">${svgMarkup}</div>
          <div class="hh">${escape(hh.householdCode)}</div>
          <div class="bin">BIN: ${escape(hh.binCode)} · ${escape(hh.zone)}</div>
          <div class="name">${escape(hh.residentName)}</div>
          <div class="addr">${escape(hh.address)}</div>
        </div>`;
      })
      .join('');

    const win = window.open('', '_blank', 'width=960,height=720');
    if (!win) return;
    win.document.write(`<!doctype html>
<html>
<head>
  <title>Ward 4 Household QR Stickers</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 20px; background: #fff; color: #14201a; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 18px; }
    .sticker { border: 2px solid #0f6b4f; border-radius: 12px; padding: 18px; text-align: center; break-inside: avoid; }
    .brand { font-size: 11px; font-weight: 700; color: #0f6b4f; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 10px; }
    .qr svg { width: 150px; height: 150px; }
    .hh { font-family: ui-monospace, monospace; font-size: 18px; font-weight: 700; margin-top: 8px; }
    .bin { font-family: ui-monospace, monospace; font-size: 12px; color: #0f6b4f; margin-top: 2px; }
    .name { font-size: 13px; font-weight: 600; margin-top: 6px; }
    .addr { font-size: 11px; color: #52625a; margin-top: 2px; }
  </style>
</head>
<body>
  <div class="grid">${cardsHtml}</div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`);
    win.document.close();
  };

  const summary = useMemo<BinsSummary>(
    () =>
      binsSummary ?? {
        total: smartBins.length,
        normal: smartBins.filter((b) => b.status === 'Normal').length,
        attention: smartBins.filter((b) => b.status === 'Attention').length,
        critical: smartBins.filter((b) => b.status === 'Critical').length,
        offline: smartBins.filter((b) => b.status === 'Offline').length,
        maintenance: smartBins.filter((b) => b.status === 'Maintenance').length,
        avgFillPercent: 0,
        openAlerts: alerts.length,
      },
    [binsSummary, smartBins, alerts.length],
  );

  return (
    <div className="space-y-6">
      {/* Live Smart Dustbins Hero Banner */}
      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-12">
          <div className="flex flex-col justify-center p-5 md:col-span-7">
            <h2 className="text-base font-semibold tracking-tight text-on-surface">
              Solar-Powered IoT Smart Dustbins
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Live SQLite-backed fill-level telemetry, automatic overflow/battery alerts, and
              per-bin <code className="font-mono">X-Sensor-Key</code> hardware ingestion for Ward 4.
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5 font-mono text-xs">
              <span className="rounded-lg border border-border bg-surface-muted/60 px-3 py-1.5 text-on-surface">
                Total: <strong>{summary.total}</strong>
              </span>
              <span className="rounded-lg border border-danger/20 bg-danger-soft px-3 py-1.5 text-danger">
                Critical: <strong>{summary.critical}</strong>
              </span>
              <span className="rounded-lg border border-warn/20 bg-warn-soft px-3 py-1.5 text-warn">
                Attention: <strong>{summary.attention}</strong>
              </span>
              <span className="rounded-lg border border-primary/20 bg-primary-soft px-3 py-1.5 text-primary">
                Avg Fill: <strong>{summary.avgFillPercent}%</strong>
              </span>
              <span className="rounded-lg border border-danger/20 bg-danger-soft px-3 py-1.5 text-danger">
                Alerts: <strong>{summary.openAlerts}</strong>
              </span>
            </div>
          </div>
          <div className="relative aspect-16/9 w-full overflow-hidden bg-surface-muted md:col-span-5 md:aspect-auto md:min-h-[180px]">
            <img
              src={smartDustbinsImg}
              alt="Pair of solar-powered green municipal IoT smart dustbins with LED fill-level indicators"
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Open Telemetry Alerts Strip */}
      {alerts.length > 0 && (
        <section className="space-y-2.5 rounded-xl border border-warn/30 bg-warn-soft/50 p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-warn">
              <AlertTriangle className="h-4 w-4" />
              <span>Open Smart Bin Alerts ({alerts.length})</span>
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {alerts.slice(0, 6).map((alert) => (
              <div
                key={alert.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedBinId(alert.binId)}
                      className="font-mono text-[11px] font-bold text-primary hover:underline"
                    >
                      {alert.binCode}
                    </button>
                    <StatusBadge
                      label={alert.alertType}
                      tone={alert.severity === 'high' ? 'danger' : 'warn'}
                    />
                  </div>
                  <p className="mt-0.5 truncate text-muted">{alert.message}</p>
                </div>
                {isStaff && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => void handleAlertAction(alert.id, 'ack')}
                      className="rounded border border-border px-2 py-1 text-[11px] font-medium hover:bg-surface-muted"
                    >
                      Ack
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleAlertAction(alert.id, 'resolve')}
                      className="rounded bg-primary-soft px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary hover:text-on-primary"
                    >
                      Resolve
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Live Smart Bins Controls & Table */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search bin code, zone, location..."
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
              onClick={() => {
                onRefreshBins();
                void loadFilteredBins();
              }}
              disabled={binsLoading}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface hover:bg-surface-muted disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${binsLoading ? 'animate-spin' : ''}`} />
            </button>

            {isManager && (
              <button
                type="button"
                onClick={() => setShowCreateBin((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary hover:bg-primary-hover"
              >
                {showCreateBin ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                <span>{showCreateBin ? 'Cancel' : 'Register Bin'}</span>
              </button>
            )}
          </div>
        </div>

        {showCreateBin && isManager && (
          <form
            onSubmit={handleCreateSmartBin}
            className="space-y-3 rounded-xl border border-primary/25 bg-primary-soft/30 p-4"
          >
            <h3 className="text-xs font-semibold text-on-surface">
              Register New IoT Smart Bin (generates unique X-Sensor-Key)
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <input
                type="text"
                required
                value={nbCode}
                onChange={(e) => setNbCode(e.target.value)}
                placeholder="Bin ID (e.g. W4-BN-025)"
                className="rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface"
              />
              <input
                type="text"
                required
                value={nbLocation}
                onChange={(e) => setNbLocation(e.target.value)}
                placeholder="Location landmark"
                className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface"
              />
              <input
                type="text"
                required
                value={nbZone}
                onChange={(e) => setNbZone(e.target.value)}
                placeholder="Zone"
                className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface"
              />
              <select
                value={nbStream}
                onChange={(e) => setNbStream(e.target.value as BinStream)}
                className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface"
              >
                {BIN_STREAMS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min="20"
                max="10000"
                required
                value={nbCapacity}
                onChange={(e) => setNbCapacity(e.target.value)}
                placeholder="Liters"
                className="rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creatingBin}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60"
              >
                {creatingBin ? 'Registering...' : 'Create Smart Bin'}
              </button>
            </div>
          </form>
        )}

        {newBinKey && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary-soft px-4 py-3 text-xs text-primary">
            <div>
              <p className="font-semibold">
                Smart bin <code className="font-mono">{newBinKey.binCode}</code> created. Copy its one-time IoT sensor key:
              </p>
              <p className="mt-1 font-mono text-on-surface">{newBinKey.sensorKey}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(newBinKey.sensorKey);
                setCopiedBinKey(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-3 py-1.5 font-semibold text-on-surface"
            >
              {copiedBinKey ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedBinKey ? 'Copied' : 'Copy Key'}</span>
            </button>
          </div>
        )}

        {binsError && (
          <div className="rounded-lg border border-danger/25 bg-danger-soft px-3.5 py-2 text-xs font-medium text-danger">
            {binsError}
          </div>
        )}

        <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-muted/60 text-xs font-medium text-muted">
                <tr>
                  <th className="px-4 py-3">Bin ID</th>
                  <th className="px-4 py-3">Location &amp; Zone</th>
                  <th className="px-4 py-3">Stream</th>
                  <th className="px-4 py-3">Fill Level</th>
                  <th className="px-4 py-3">Battery</th>
                  <th className="px-4 py-3">Temp</th>
                  <th className="px-4 py-3">Updated</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Telemetry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {filteredBins.map((bin) => (
                  <tr
                    key={bin.id}
                    onClick={() => setSelectedBinId(bin.id)}
                    className="cursor-pointer hover:bg-surface-muted/30"
                  >
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-on-surface">
                      {bin.binCode}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-sm font-medium text-on-surface">{bin.location}</p>
                      <p className="text-xs text-muted">
                        {bin.zone} · {bin.capacityLiters} L
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-on-surface">{bin.stream}</td>
                    <td className="px-4 py-3">
                      <SparkBar percent={bin.fillPercent} />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-on-surface tabular-nums">
                      {bin.batteryPercent}%
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-on-surface tabular-nums">
                      {bin.temperatureC !== null ? `${bin.temperatureC}°C` : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">
                      {formatRelativeTime(bin.lastTelemetryAt)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge label={bin.status} tone={BIN_STATUS_TONE[bin.status]} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedBinId(bin.id);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary-soft"
                      >
                        <Activity className="h-3 w-3" />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredBins.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-sm text-muted">
                      {binsLoading
                        ? 'Loading smart bins from SQLite...'
                        : 'No smart bins match your current filter.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {selectedBinId !== null && (
        <BinDetailModal
          binId={selectedBinId}
          authToken={authToken}
          currentUser={currentUser}
          onClose={() => setSelectedBinId(null)}
          onChanged={() => {
            onRefreshBins();
            void loadFilteredBins();
          }}
        />
      )}

      {/* Household Unique QR Codes Registry (Connected to SQLite backend) */}
      <section className="space-y-4 rounded-xl border border-border bg-surface p-5 shadow-xs">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
              <QrCode className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-on-surface">
                Household QR Codes — Home-to-Home Collection
              </h2>
              <p className="text-xs text-muted">
                Unique SQLite-backed QR sticker per registered household and bin. View, download, print, or scan-test.
              </p>
            </div>
          </div>

          {adminToken && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadHouseholds()}
                disabled={loadingHouseholds}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-on-surface hover:bg-surface-muted disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingHouseholds ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={handlePrintAll}
                disabled={households.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-on-surface hover:bg-surface-muted disabled:opacity-60"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print All</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAddForm((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary hover:bg-primary-hover"
              >
                {showAddForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                <span>{showAddForm ? 'Cancel' : 'Register Household'}</span>
              </button>
              <button
                type="button"
                onClick={onAdminLogout}
                className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted hover:bg-surface-muted hover:text-on-surface"
                title="Lock admin registry"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {!adminToken ? (
          <AdminAccessCard
            title="Unlock Household QR Registry"
            description="Household addresses and unique QR tokens are protected so personal collection data is never exposed publicly. Sign in as admin/operator in Account & Users or unlock below."
            onAuthenticated={onAdminAuthenticated}
          />
        ) : (
          <>
            <div className="flex flex-col gap-2 rounded-lg border border-border/80 bg-surface-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex flex-1 flex-col gap-1 text-xs font-medium text-on-surface sm:flex-row sm:items-center sm:gap-2.5">
                <span className="shrink-0">QR Base URL (for mobile scanning):</span>
                <input
                  type="url"
                  value={qrBaseUrl}
                  onChange={(e) => setQrBaseUrl(e.target.value)}
                  placeholder="http://192.168.1.10:3000"
                  className="w-full flex-1 rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-on-surface focus:border-primary focus:outline-none sm:max-w-sm"
                />
              </label>
              <p className="text-[11px] text-muted">
                Tip: Replace <code className="font-mono">localhost</code> with your PC&apos;s Wi-Fi IP to scan on a phone.
              </p>
            </div>

            {showAddForm && (
              <form
                onSubmit={handleRegisterHousehold}
                className="space-y-3 rounded-xl border border-primary/25 bg-primary-soft/30 p-4"
              >
                <h3 className="text-xs font-semibold text-on-surface">
                  Register New Household (auto-generates unique QR token)
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <input
                    type="text"
                    required
                    value={newHouseholdCode}
                    onChange={(e) => setNewHouseholdCode(e.target.value)}
                    placeholder="Household ID (e.g. HH-W4-107)"
                    className="rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface focus:border-primary focus:outline-none"
                  />
                  <input
                    type="text"
                    required
                    value={newBinCode}
                    onChange={(e) => setNewBinCode(e.target.value)}
                    placeholder="Bin ID (e.g. W4-HB-107)"
                    className="rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface focus:border-primary focus:outline-none"
                  />
                  <input
                    type="text"
                    required
                    value={newResidentName}
                    onChange={(e) => setNewResidentName(e.target.value)}
                    placeholder="Resident / Household Name"
                    className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                  />
                  <input
                    type="text"
                    required
                    value={newAddress}
                    onChange={(e) => setNewAddress(e.target.value)}
                    placeholder="Address in Ward 4"
                    className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                  />
                  <input
                    type="text"
                    required
                    value={newZone}
                    onChange={(e) => setNewZone(e.target.value)}
                    placeholder="Zone (e.g. Zone A)"
                    className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                  />
                  <select
                    value={newStream}
                    onChange={(e) => setNewStream(e.target.value as HouseholdWasteStream)}
                    className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                  >
                    {WASTE_STREAMS.map((stream) => (
                      <option key={stream} value={stream}>
                        {stream}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={creating}
                    className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60"
                  >
                    {creating ? 'Saving...' : 'Create Household & QR'}
                  </button>
                </div>
              </form>
            )}

            {createdMsg && (
              <div className="flex items-center gap-2 rounded-lg border border-primary/25 bg-primary-soft px-3.5 py-2 text-xs font-medium text-primary">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{createdMsg}</span>
              </div>
            )}

            {hhError && (
              <div className="rounded-lg border border-danger/25 bg-danger-soft px-3.5 py-2 text-xs font-medium text-danger">
                {hhError}
              </div>
            )}

            {loadingHouseholds && households.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted">
                Loading registered households from SQLite...
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {households.map((hh) => {
                  const qrUrl = buildHouseholdQrUrl(qrBaseUrl, hh);
                  return (
                    <article
                      key={hh.id}
                      className="flex flex-col justify-between rounded-xl border border-border bg-background/50 p-4 transition-colors hover:border-primary/40"
                    >
                      <div className="flex items-start gap-3.5">
                        <button
                          type="button"
                          onClick={() => setSelectedHousehold(hh)}
                          data-qr-hh={hh.householdCode}
                          className="shrink-0 rounded-lg border border-border bg-white p-2 shadow-xs transition-transform hover:scale-[1.03]"
                          title="Click to enlarge QR sticker"
                        >
                          <QRCodeSVG
                            value={qrUrl}
                            size={80}
                            level="M"
                            fgColor="#14201a"
                            bgColor="#ffffff"
                          />
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-on-surface">
                              {hh.householdCode}
                            </span>
                            {hh.activePickupCount > 0 && (
                              <StatusBadge
                                label={`${hh.activePickupCount} Active`}
                                tone="warn"
                              />
                            )}
                          </div>
                          <p className="mt-0.5 font-mono text-[11px] font-semibold text-primary">
                            BIN: {hh.binCode}
                          </p>
                          <p className="mt-1 truncate text-xs font-medium text-on-surface">
                            {hh.residentName}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-muted">
                            {hh.address}
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            <StatusBadge label={hh.zone} tone="neutral" />
                            <StatusBadge label={hh.wasteStream} tone="info" />
                          </div>
                        </div>
                      </div>

                      <div className="mt-3.5 grid grid-cols-3 gap-1.5 border-t border-border/70 pt-3">
                        <button
                          type="button"
                          onClick={() => setSelectedHousehold(hh)}
                          className="inline-flex items-center justify-center gap-1 rounded-md border border-border bg-surface px-2 py-1.5 text-[11px] font-medium text-on-surface hover:bg-surface-muted"
                        >
                          <QrCode className="h-3 w-3" />
                          <span>View / Print</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickDownload(hh)}
                          className="inline-flex items-center justify-center gap-1 rounded-md border border-border bg-surface px-2 py-1.5 text-[11px] font-medium text-on-surface hover:bg-surface-muted"
                        >
                          <Download className="h-3 w-3" />
                          <span>PNG</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenCitizenQr(hh)}
                          className="inline-flex items-center justify-center gap-1 rounded-md bg-primary-soft px-2 py-1.5 text-[11px] font-semibold text-primary hover:bg-primary hover:text-on-primary"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Scan</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>

      {selectedHousehold && (
        <QrStickerModal
          household={selectedHousehold}
          baseUrl={qrBaseUrl}
          onClose={() => setSelectedHousehold(null)}
          onOpenCitizen={(hh) => {
            setSelectedHousehold(null);
            onOpenCitizenQr(hh);
          }}
        />
      )}
    </div>
  );
}
