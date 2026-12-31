import { RefreshCw, Send, Zap } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { API_PREFIX, DISPLAY_BACKEND_TARGET, probeEndpoint } from '../lib/api.ts';
import type { BackendConnectionState, ProbeResult } from '../types/waste.ts';

interface SystemStatusViewProps {
  connection: BackendConnectionState;
  isRefreshing: boolean;
  onRefresh: () => void;
}

const MODULE_PROBES: Array<{ label: string; path: string }> = [
  { label: 'Bins Summary', path: `${API_PREFIX}/bins/summary` },
  { label: 'Complaints Summary', path: `${API_PREFIX}/complaints/summary` },
  { label: 'Dispatch Summary', path: `${API_PREFIX}/dispatch/summary` },
  { label: 'Recycling Summary', path: `${API_PREFIX}/recycling/summary` },
  { label: 'AI Status', path: `${API_PREFIX}/ai/status` },
  { label: 'Unknown Route (404 envelope)', path: `${API_PREFIX}/status` },
];

function ProbeCard({ title, result }: { title: string; result: ProbeResult | null }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-mono text-sm font-semibold text-on-surface">{title}</h3>
          <p className="text-xs text-muted">
            {result ? `${result.durationMs}ms · X-Request-Id: ${result.requestId ?? 'none'}` : 'Not checked yet'}
          </p>
        </div>
        <StatusBadge
          label={
            !result
              ? 'Pending'
              : result.status === 0
                ? 'Network Error'
                : `HTTP ${result.status}`
          }
          tone={
            !result
              ? 'neutral'
              : result.ok
                ? 'success'
                : result.status >= 500 || result.status === 0
                  ? 'danger'
                  : 'warn'
          }
        />
      </div>

      <pre className="mt-3 max-h-56 overflow-auto rounded-lg bg-[#14201a] p-3 font-mono text-xs text-[#d6ebe0]">
        {result
          ? result.body
            ? JSON.stringify(result.body, null, 2)
            : result.networkError ?? 'Empty response body'
          : 'Waiting for probe...'}
      </pre>
    </div>
  );
}

export function SystemStatusView({
  connection,
  isRefreshing,
  onRefresh,
}: SystemStatusViewProps) {
  const [probePath, setProbePath] = useState(`${API_PREFIX}/status`);
  const [customResult, setCustomResult] = useState<ProbeResult | null>(null);
  const [probing, setProbing] = useState(false);

  const handleProbe = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!probePath.trim()) {
      return;
    }
    setProbing(true);
    try {
      const result = await probeEndpoint(probePath.trim());
      setCustomResult(result);
    } finally {
      setProbing(false);
    }
  };

  const handleQuickProbe = async (path: string) => {
    setProbePath(path);
    setProbing(true);
    try {
      const result = await probeEndpoint(path);
      setCustomResult(result);
    } finally {
      setProbing(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-surface p-5 shadow-xs sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-semibold text-on-surface">Backend Target</h2>
            <StatusBadge
              label={connection.status.toUpperCase()}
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
          <p className="mt-1 font-mono text-xs text-muted">{DISPLAY_BACKEND_TARGET}</p>
          {connection.lastCheckedAt && (
            <p className="mt-0.5 text-xs text-muted">
              Last checked: {new Date(connection.lastCheckedAt).toLocaleTimeString()}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-on-primary transition-colors hover:bg-primary-hover disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>Run Health Checks</span>
        </button>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <ProbeCard title="GET /health" result={connection.health} />
        <ProbeCard title="GET /health/ready" result={connection.readiness} />
      </div>

      <section className="rounded-xl border border-border bg-surface p-5 shadow-xs">
        <h3 className="text-sm font-semibold text-on-surface">Module Endpoint Quick Probes</h3>
        <p className="mt-1 text-xs text-muted">
          One-click live GET requests against every backend module summary route plus the
          centralized 404 envelope for unknown paths.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {MODULE_PROBES.map((probe) => (
            <button
              key={probe.path}
              type="button"
              onClick={() => void handleQuickProbe(probe.path)}
              disabled={probing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-on-surface hover:border-primary/40 hover:bg-surface-muted disabled:opacity-60"
            >
              <Zap className="h-3.5 w-3.5 text-primary" />
              <span>{probe.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-border bg-surface p-5 shadow-xs">
        <h3 className="text-sm font-semibold text-on-surface">
          Endpoint Probe ({API_PREFIX})
        </h3>
        <p className="mt-1 text-xs text-muted">
          Send a live GET request to inspect the backend response envelope and{' '}
          <code className="font-mono">X-Request-Id</code>. Unimplemented routes return the
          centralized 404 <code className="font-mono">NOT_FOUND</code> JSON envelope.
        </p>

        <form onSubmit={handleProbe} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={probePath}
            onChange={(e) => setProbePath(e.target.value)}
            className="flex-1 rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface focus:border-primary focus:outline-none"
            placeholder="/api/v1/status"
          />
          <button
            type="submit"
            disabled={probing}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary transition-colors hover:bg-primary-hover disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{probing ? 'Sending...' : 'Send GET'}</span>
          </button>
        </form>

        {customResult && (
          <div className="mt-4">
            <ProbeCard title={`GET ${probePath.trim()}`} result={customResult} />
          </div>
        )}
      </section>
    </div>
  );
}
