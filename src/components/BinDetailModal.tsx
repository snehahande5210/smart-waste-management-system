import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { StatusBadge } from './StatusBadge.tsx';
import {
  acknowledgeBinAlert,
  deleteSmartBin,
  fetchBinDetail,
  formatRelativeTime,
  markBinEmptied,
  recordBinTelemetry,
  resolveBinAlert,
  rotateBinSensorKey,
  updateSmartBin,
} from '../lib/binsApi.ts';
import type { AuthUser, SmartBinDetail, SmartBinStatus } from '../types/waste.ts';

interface BinDetailModalProps {
  binId: number;
  authToken: string | null;
  currentUser: AuthUser | null;
  onClose: () => void;
  onChanged: () => void;
}

const STATUS_TONE: Record<SmartBinStatus, 'success' | 'warn' | 'danger' | 'neutral' | 'info'> = {
  Normal: 'success',
  Attention: 'warn',
  Critical: 'danger',
  Offline: 'neutral',
  Maintenance: 'info',
};

function FillSparkline({ values }: { values: number[] }) {
  if (values.length < 2) {
    return (
      <div className="flex h-20 items-center justify-center rounded-lg border border-dashed border-border bg-surface-muted/40 text-xs text-muted">
        Record 2+ telemetry readings to view fill trend
      </div>
    );
  }

  const w = 480;
  const h = 84;
  const pad = 8;
  const points = values
    .map((val, idx) => {
      const x = pad + (idx / (values.length - 1)) * (w - pad * 2);
      const y = h - pad - (Math.max(0, Math.min(100, val)) / 100) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="rounded-lg border border-border bg-surface-muted/40 p-2">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-20 w-full" role="img" aria-label="Fill level trend">
        <line x1={pad} y1={pad + (h - pad * 2) * 0.15} x2={w - pad} y2={pad + (h - pad * 2) * 0.15} stroke="#a62b2b" strokeDasharray="4 4" strokeWidth="1" opacity="0.5" />
        <polyline fill="none" stroke="#0f6b4f" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={points} />
        {values.map((val, idx) => {
          const x = pad + (idx / (values.length - 1)) * (w - pad * 2);
          const y = h - pad - (Math.max(0, Math.min(100, val)) / 100) * (h - pad * 2);
          return <circle key={idx} cx={x} cy={y} r="3" fill={val >= 85 ? '#a62b2b' : val >= 65 ? '#9a5b0a' : '#0f6b4f'} />;
        })}
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-muted">
        <span>Oldest</span>
        <span className="text-danger">Dashed line: 85% critical threshold</span>
        <span>Latest</span>
      </div>
    </div>
  );
}

export function BinDetailModal({
  binId,
  authToken,
  currentUser,
  onClose,
  onChanged,
}: BinDetailModalProps) {
  const [bin, setBin] = useState<SmartBinDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [fillInput, setFillInput] = useState('50');
  const [batteryInput, setBatteryInput] = useState('85');
  const [tempInput, setTempInput] = useState('29');
  const [onlineInput, setOnlineInput] = useState(true);

  const [rotatedKey, setRotatedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const role = currentUser?.role;
  const isStaff = Boolean(authToken && (role === 'admin' || role === 'operator' || role === 'worker'));
  const isManager = Boolean(authToken && (role === 'admin' || role === 'operator'));
  const isAdmin = Boolean(authToken && role === 'admin');

  const loadDetail = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchBinDetail(binId, signal);
        if (!signal?.aborted) {
          setBin(res.bin);
          setFillInput(String(res.bin.fillPercent));
          setBatteryInput(String(res.bin.batteryPercent));
          setTempInput(res.bin.temperatureC !== null ? String(res.bin.temperatureC) : '');
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load bin details.');
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [binId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadDetail(controller.signal);
    return () => controller.abort();
  }, [loadDetail]);

  const handleRecordTelemetry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authToken || !bin) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await recordBinTelemetry(authToken, bin.id, {
        fillPercent: Number(fillInput),
        batteryPercent: Number(batteryInput),
        temperatureC: tempInput.trim() !== '' ? Number(tempInput) : null,
        online: onlineInput,
      });
      setBin(res.bin);
      setNotice('Telemetry reading saved and alerts refreshed.');
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record telemetry.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmpty = async () => {
    if (!authToken || !bin) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await markBinEmptied(authToken, bin.id);
      setBin(res.bin);
      setFillInput('0');
      setNotice('Bin marked emptied. Fill alerts resolved automatically.');
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark bin emptied.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMaintenance = async () => {
    if (!authToken || !bin) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const nextMaintenance = bin.status !== 'Maintenance';
      await updateSmartBin(authToken, bin.id, { maintenanceMode: nextMaintenance });
      await loadDetail();
      setNotice(
        nextMaintenance ? 'Bin placed in Maintenance mode.' : 'Bin restored to active monitoring.',
      );
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update maintenance mode.');
    } finally {
      setBusy(false);
    }
  };

  const handleRotateKey = async () => {
    if (!authToken || !bin) return;
    if (!window.confirm(`Rotate IoT sensor key for ${bin.binCode}? The previous key will stop working immediately.`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await rotateBinSensorKey(authToken, bin.id);
      setRotatedKey(res.sensorKey);
      setCopiedKey(false);
      setNotice('New IoT sensor key generated. Copy it now — it will not be shown again.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rotate sensor key.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!authToken || !bin) return;
    if (!window.confirm(`Delete smart bin ${bin.binCode} and all its telemetry/alert history?`)) {
      return;
    }
    setBusy(true);
    try {
      await deleteSmartBin(authToken, bin.id);
      onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete bin.');
      setBusy(false);
    }
  };

  const handleAck = async (alertId: number) => {
    if (!authToken) return;
    try {
      await acknowledgeBinAlert(authToken, alertId);
      await loadDetail();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to acknowledge alert.');
    }
  };

  const handleResolve = async (alertId: number) => {
    if (!authToken) return;
    try {
      await resolveBinAlert(authToken, alertId);
      await loadDetail();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve alert.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border bg-surface p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-lg font-bold text-on-surface">
                {bin?.binCode ?? 'Loading...'}
              </h2>
              {bin && <StatusBadge label={bin.status} tone={STATUS_TONE[bin.status]} />}
            </div>
            {bin && (
              <p className="mt-0.5 text-xs text-muted">
                {bin.location} · {bin.zone} · {bin.stream} · {bin.capacityLiters} L
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-surface-muted hover:text-on-surface"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading && !bin ? (
          <p className="py-10 text-center text-sm text-muted">Loading telemetry history...</p>
        ) : bin ? (
          <div className="mt-4 space-y-5">
            {error && (
              <p className="rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
                {error}
              </p>
            )}
            {notice && (
              <p className="flex items-center gap-1.5 rounded-lg border border-primary/25 bg-primary-soft px-3 py-2 text-xs font-medium text-primary">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{notice}</span>
              </p>
            )}
            {rotatedKey && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 font-mono text-xs text-warn">
                <span className="truncate">{rotatedKey}</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(rotatedKey);
                    setCopiedKey(true);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded bg-white px-2 py-1 text-[11px] font-semibold text-on-surface"
                >
                  {copiedKey ? <Check className="h-3 w-3 text-primary" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedKey ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            )}

            {/* Live Metrics */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-border bg-background/50 p-3">
                <p className="text-[11px] text-muted">Fill Level</p>
                <p className="mt-1 font-mono text-xl font-bold text-on-surface">{bin.fillPercent}%</p>
              </div>
              <div className="rounded-lg border border-border bg-background/50 p-3">
                <p className="text-[11px] text-muted">Battery</p>
                <p className="mt-1 font-mono text-xl font-bold text-on-surface">{bin.batteryPercent}%</p>
              </div>
              <div className="rounded-lg border border-border bg-background/50 p-3">
                <p className="text-[11px] text-muted">Temperature</p>
                <p className="mt-1 font-mono text-xl font-bold text-on-surface">
                  {bin.temperatureC !== null ? `${bin.temperatureC}°C` : '—'}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-background/50 p-3">
                <p className="text-[11px] text-muted">Last Emptied</p>
                <p className="mt-1 font-mono text-xs font-semibold text-on-surface">
                  {formatRelativeTime(bin.lastEmptiedAt)}
                </p>
              </div>
            </div>

            {/* Trend Sparkline */}
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-on-surface">
                <Activity className="h-3.5 w-3.5 text-primary" />
                <span>Fill-Level Telemetry History ({bin.telemetryHistory.length})</span>
              </h3>
              <FillSparkline values={bin.telemetryHistory.map((t) => t.fillPercent)} />
            </div>

            {/* Staff Actions */}
            {isStaff ? (
              <form
                onSubmit={handleRecordTelemetry}
                className="space-y-3 rounded-xl border border-border bg-background/50 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-on-surface">
                    Record Sensor Reading (Operator / Worker)
                  </h3>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleEmpty()}
                    className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60"
                  >
                    Mark Emptied (0%)
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className="text-[11px] font-medium text-muted">
                    Fill %
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      required
                      value={fillInput}
                      onChange={(e) => setFillInput(e.target.value)}
                      className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-on-surface"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-muted">
                    Battery %
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      required
                      value={batteryInput}
                      onChange={(e) => setBatteryInput(e.target.value)}
                      className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-on-surface"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-muted">
                    Temp °C
                    <input
                      type="number"
                      min="-20"
                      max="100"
                      step="0.1"
                      value={tempInput}
                      onChange={(e) => setTempInput(e.target.value)}
                      className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-on-surface"
                    />
                  </label>
                  <div className="flex flex-col justify-end">
                    <label className="mb-1 flex items-center gap-1.5 text-[11px] text-on-surface">
                      <input
                        type="checkbox"
                        checked={onlineInput}
                        onChange={(e) => setOnlineInput(e.target.checked)}
                        className="rounded border-border accent-primary"
                      />
                      Sensor online
                    </label>
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-md bg-info-soft px-3 py-1.5 text-xs font-semibold text-info hover:bg-info hover:text-white disabled:opacity-60"
                    >
                      Save Reading
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <p className="rounded-lg border border-border bg-surface-muted/50 px-3.5 py-2.5 text-xs text-muted">
                Sign in as <strong>admin</strong>, <strong>operator</strong>, or <strong>worker</strong> in{' '}
                <strong>Account &amp; Users</strong> to record telemetry, mark bins emptied, or manage alerts.
              </p>
            )}

            {/* Alerts */}
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-on-surface">
                <AlertTriangle className="h-3.5 w-3.5 text-warn" />
                <span>Bin Alerts ({bin.alerts.length})</span>
              </h3>
              {bin.alerts.length === 0 ? (
                <p className="text-xs text-muted">No alerts recorded for this bin.</p>
              ) : (
                <ul className="space-y-2">
                  {bin.alerts.map((alert) => (
                    <li
                      key={alert.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/40 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-on-surface">
                            {alert.alertType}
                          </span>
                          <StatusBadge
                            label={alert.status}
                            tone={
                              alert.status === 'resolved'
                                ? 'success'
                                : alert.status === 'acknowledged'
                                  ? 'info'
                                  : alert.severity === 'high'
                                    ? 'danger'
                                    : 'warn'
                            }
                          />
                        </div>
                        <p className="mt-0.5 text-muted">{alert.message}</p>
                      </div>
                      {isStaff && alert.status !== 'resolved' && (
                        <div className="flex shrink-0 gap-1.5">
                          {alert.status === 'open' && (
                            <button
                              type="button"
                              onClick={() => void handleAck(alert.id)}
                              className="rounded border border-border bg-surface px-2 py-1 text-[11px] font-medium hover:bg-surface-muted"
                            >
                              Acknowledge
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleResolve(alert.id)}
                            className="rounded bg-primary-soft px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary hover:text-on-primary"
                          >
                            Resolve
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Admin / Manager Actions */}
            {isManager && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleToggleMaintenance()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-on-surface hover:bg-surface-muted disabled:opacity-60"
                >
                  <Wrench className="h-3.5 w-3.5" />
                  <span>
                    {bin.status === 'Maintenance' ? 'Exit Maintenance' : 'Set Maintenance Mode'}
                  </span>
                </button>

                {isAdmin && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRotateKey()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-on-surface hover:bg-surface-muted disabled:opacity-60"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Rotate Sensor Key</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-danger/30 bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger hover:bg-danger hover:text-white disabled:opacity-60"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
