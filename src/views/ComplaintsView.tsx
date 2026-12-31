import {
  AlertTriangle,
  CheckCircle2,
  MessageSquareWarning,
  RefreshCw,
  Search,
  ShieldCheck,
  Ticket,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ComplaintDetailModal } from '../components/ComplaintDetailModal.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import {
  ComplaintsApiError,
  complaintSeverityTone,
  complaintStatusTone,
  fetchMyComplaints,
  fetchStaffComplaints,
  formatRelativeTime,
  isComplaintTerminal,
  nextComplaintStatus,
  trackComplaintTicket,
  triageComplaint,
} from '../lib/complaintsApi.ts';
import type {
  AuthUser,
  ComplaintSeverity,
  ComplaintsSummary,
  ComplaintTicketRecord,
  ComplaintTicketStatus,
  PublicComplaintDetail,
  StaffComplaintRecord,
} from '../types/waste.ts';

interface ComplaintsViewProps {
  authToken: string | null;
  currentUser: AuthUser | null;
  recentTickets: ComplaintTicketRecord[];
  complaintsSummary: ComplaintsSummary | null;
  onRefreshComplaints: () => void;
}

const STATUS_FILTERS: Array<'All' | ComplaintTicketStatus> = [
  'All',
  'Open',
  'Triaged',
  'Dispatched',
  'Resolved',
  'Rejected',
];

const SEVERITY_FILTERS: Array<'All' | ComplaintSeverity> = ['All', 'High', 'Medium', 'Low'];

function StaffQueue({
  authToken,
  currentUser,
  onRefreshComplaints,
  openDetail,
}: {
  authToken: string;
  currentUser: AuthUser;
  onRefreshComplaints: () => void;
  openDetail: (complaintId: number) => void;
}) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ComplaintTicketStatus>('All');
  const [severityFilter, setSeverityFilter] = useState<'All' | ComplaintSeverity>('All');
  const [complaints, setComplaints] = useState<StaffComplaintRecord[]>([]);
  const [summary, setSummary] = useState<ComplaintsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const role = currentUser.role;

  const loadComplaints = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchStaffComplaints(
          authToken,
          {
            search: query,
            status: statusFilter,
            severity: severityFilter,
          },
          signal,
        );
        if (!signal?.aborted) {
          setComplaints(res.complaints);
          setSummary(res.summary);
        }
      } catch (err) {
        if (!signal?.aborted) {
          if (err instanceof ComplaintsApiError && err.status === 401) {
            setError('Your session expired. Sign in again from Account & Users.');
          } else {
            setError(err instanceof Error ? err.message : 'Unable to load the triage queue.');
          }
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [authToken, query, statusFilter, severityFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void loadComplaints(controller.signal), 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadComplaints]);

  const handleQuickAdvance = async (complaint: StaffComplaintRecord) => {
    const next = nextComplaintStatus(complaint.status);
    if (!next) return;
    setBusyId(complaint.id);
    setError(null);
    try {
      await triageComplaint(authToken, complaint.id, { status: next });
      onRefreshComplaints();
      void loadComplaints();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update ticket status.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ticket no, location, summary..."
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
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SEVERITY_FILTERS.map((severity) => (
            <button
              key={severity}
              type="button"
              onClick={() => setSeverityFilter(severity)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                severityFilter === severity
                  ? 'border-info bg-info text-white'
                  : 'border-border bg-surface text-muted hover:bg-surface-muted hover:text-on-surface'
              }`}
            >
              {severity}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void loadComplaints()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface hover:bg-surface-muted disabled:opacity-60"
            title="Reload triage queue"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {summary && (
        <div className="grid grid-cols-2 gap-2 font-mono text-xs sm:grid-cols-4 lg:grid-cols-7">
          <span className="rounded-lg border border-border bg-surface-muted/60 px-3 py-2 text-on-surface">
            Total: <strong>{summary.total}</strong>
          </span>
          <span className="rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-danger">
            Open: <strong>{summary.open}</strong>
          </span>
          <span className="rounded-lg border border-warn/20 bg-warn-soft px-3 py-2 text-warn">
            Triaged: <strong>{summary.triaged}</strong>
          </span>
          <span className="rounded-lg border border-info/20 bg-info-soft px-3 py-2 text-info">
            Dispatched: <strong>{summary.dispatched}</strong>
          </span>
          <span className="rounded-lg border border-primary/20 bg-primary-soft px-3 py-2 text-primary">
            Resolved: <strong>{summary.resolved}</strong>
          </span>
          <span className="rounded-lg border border-border bg-surface-muted/60 px-3 py-2 text-muted">
            Rejected: <strong>{summary.rejected}</strong>
          </span>
          <span className="rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-danger">
            High Unresolved: <strong>{summary.highSeverityOpen}</strong>
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-danger/25 bg-danger-soft px-3.5 py-2 text-xs font-medium text-danger">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {complaints.map((item) => {
          const next = nextComplaintStatus(item.status);
          const terminal = isComplaintTerminal(item.status);
          return (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-xl border border-border bg-surface p-4 shadow-xs"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-on-surface">
                      {item.ticketNo}
                    </span>
                    <StatusBadge label={item.severity} tone={complaintSeverityTone(item.severity)} />
                  </div>
                  <StatusBadge label={item.status} tone={complaintStatusTone(item.status)} />
                </div>

                <h3 className="mt-2.5 text-sm font-semibold text-on-surface">
                  {item.category} — {item.location}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">{item.summary}</p>
                <p className="mt-2 font-mono text-[11px] text-muted">
                  {item.zone}
                  {item.binCode ? ` · BIN ${item.binCode}` : ''} · {item.reportedVia} ·{' '}
                  {formatRelativeTime(item.createdAt)}
                  {item.assignedToName ? ` · assigned: ${item.assignedToName}` : ''}
                </p>
                {(role === 'admin' || role === 'operator') && item.reporterContact && (
                  <p className="mt-1 font-mono text-[11px] text-primary">
                    contact: {item.reporterContact}
                  </p>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/70 pt-3">
                <button
                  type="button"
                  onClick={() => openDetail(item.id)}
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary-soft"
                >
                  Inspect
                </button>

                {next && !terminal && (
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleQuickAdvance(item)}
                    className="rounded-lg bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-on-primary disabled:opacity-60"
                  >
                    {busyId === item.id ? 'Updating...' : `Mark ${next}`}
                  </button>
                )}
              </div>
            </article>
          );
        })}

        {complaints.length === 0 && (
          <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted lg:col-span-2">
            {loading
              ? 'Loading triage queue from SQLite...'
              : 'No complaints match your current filters.'}
          </div>
        )}
      </div>
    </section>
  );
}

function CitizenTicketTools({
  authToken,
  currentUser,
}: {
  authToken: string | null;
  currentUser: AuthUser | null;
}) {
  const [ticketInput, setTicketInput] = useState('');
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [tracked, setTracked] = useState<PublicComplaintDetail | null>(null);

  const [mine, setMine] = useState<ComplaintTicketRecord[]>([]);
  const [mineLoading, setMineLoading] = useState(false);
  const [mineError, setMineError] = useState<string | null>(null);

  const isCitizen = Boolean(authToken && currentUser?.role === 'citizen');

  const loadMine = useCallback(
    async (signal?: AbortSignal) => {
      if (!authToken || !isCitizen) return;
      setMineLoading(true);
      setMineError(null);
      try {
        const res = await fetchMyComplaints(authToken, signal);
        if (!signal?.aborted) {
          setMine(res.complaints);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setMineError(err instanceof Error ? err.message : 'Unable to load your complaints.');
        }
      } finally {
        if (!signal?.aborted) {
          setMineLoading(false);
        }
      }
    },
    [authToken, isCitizen],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadMine(controller.signal);
    return () => controller.abort();
  }, [loadMine]);

  const handleTrack = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = ticketInput.trim();
    if (!trimmed) return;
    setTracking(true);
    setTrackError(null);
    setTracked(null);
    try {
      const res = await trackComplaintTicket(trimmed);
      setTracked(res.ticket);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Unable to track that ticket.');
    } finally {
      setTracking(false);
    }
  };

  return (
    <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <form
        onSubmit={handleTrack}
        className="space-y-3 rounded-xl border border-border bg-surface p-5 shadow-xs"
      >
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Ticket className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-on-surface">Track Any Ticket</h2>
            <p className="mt-0.5 text-xs text-muted">
              Enter the <code className="font-mono">CMP-…</code> number from your submission receipt.
              Ticket status and timeline are public; reporter contact details never are.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            required
            value={ticketInput}
            onChange={(e) => setTicketInput(e.target.value)}
            placeholder="CMP-4091"
            className="flex-1 rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-on-surface focus:border-primary focus:outline-none"
          />
          <button
            type="submit"
            disabled={tracking}
            className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60"
          >
            {tracking ? 'Tracking...' : 'Track Status'}
          </button>
        </div>

        {trackError && (
          <p className="rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
            {trackError}
          </p>
        )}

        {tracked && (
          <div className="rounded-lg border border-border bg-background/50 p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold text-on-surface">
                {tracked.ticketNo}
              </span>
              <div className="flex gap-1.5">
                <StatusBadge label={tracked.severity} tone={complaintSeverityTone(tracked.severity)} />
                <StatusBadge label={tracked.status} tone={complaintStatusTone(tracked.status)} />
              </div>
            </div>
            <p className="mt-1.5 font-medium text-on-surface">
              {tracked.category} — {tracked.location}
            </p>
            <p className="mt-0.5 text-muted">{tracked.summary}</p>
            {tracked.resolutionNote && (
              <p className="mt-2 rounded-md border border-primary/20 bg-primary-soft/50 px-2.5 py-1.5 text-primary">
                Resolution: {tracked.resolutionNote}
              </p>
            )}
            {tracked.events.length > 0 && (
              <ol className="mt-2.5 space-y-1.5 border-l border-border/80 pl-3">
                {tracked.events.map((event) => (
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

      <div className="space-y-3 rounded-xl border border-border bg-surface p-5 shadow-xs">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-info-soft text-info">
            <MessageSquareWarning className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-on-surface">
              {isCitizen ? 'My Submitted Complaints' : 'Submit a Complaint'}
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              {isCitizen
                ? 'Tickets linked to your signed-in citizen account.'
                : 'Open the Citizen Portal to report overflowing bins, missed pickups, or illegal dumping and receive a tracking number.'}
            </p>
          </div>
        </div>

        {isCitizen ? (
          <>
            {mineError && (
              <p className="rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
                {mineError}
              </p>
            )}
            {mineLoading ? (
              <p className="py-6 text-center text-xs text-muted">
                Loading your submitted complaints...
              </p>
            ) : mine.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border bg-surface-muted/40 px-3 py-6 text-center text-xs text-muted">
                You have not submitted any complaints yet. Use the Citizen Portal to file one.
              </p>
            ) : (
              <ul className="space-y-2">
                {mine.map((ticket) => (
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
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <div className="space-y-2">
            <p className="flex items-start gap-1.5 rounded-lg border border-primary/20 bg-primary-soft/50 px-3 py-2 text-xs text-primary">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Anonymous submissions are supported; signing in as a citizen links tickets to your
                account for follow-up here.
              </span>
            </p>
            <p className="text-xs text-muted">
              Ward staff (admin, operator, worker) see the full triage queue instead of this panel.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

export function ComplaintsView({
  authToken,
  currentUser,
  recentTickets,
  complaintsSummary,
  onRefreshComplaints,
}: ComplaintsViewProps) {
  const [selectedComplaintId, setSelectedComplaintId] = useState<number | null>(null);

  const role = currentUser?.role;
  const isStaff = Boolean(
    authToken && (role === 'admin' || role === 'operator' || role === 'worker'),
  );

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-12">
          <div className="flex flex-col justify-center p-5 md:col-span-8">
            <h2 className="text-base font-semibold tracking-tight text-on-surface">
              Complaints Triage &amp; Citizen Reporting
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Live SQLite-backed ticket intake from the Citizen Portal, QR scans, helpline, and field
              supervisors, with RBAC-protected triage, staff assignment, notes, and resolution audit
              trail under <code className="font-mono">/api/v1/complaints</code>.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5 font-mono text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-primary/20 bg-primary-soft px-3 py-1.5 text-primary">
                <ShieldCheck className="h-3.5 w-3.5" />
                {isStaff
                  ? `Staff queue · signed in as ${role}`
                  : authToken
                    ? 'Citizen ticket tools'
                    : 'Public tracker active'}
              </span>
              {complaintsSummary && (
                <>
                  <span className="rounded-lg border border-border bg-surface-muted/60 px-3 py-1.5 text-on-surface">
                    Total: <strong>{complaintsSummary.total}</strong>
                  </span>
                  <span className="rounded-lg border border-danger/20 bg-danger-soft px-3 py-1.5 text-danger">
                    Open: <strong>{complaintsSummary.open}</strong>
                  </span>
                  <span className="rounded-lg border border-warn/20 bg-warn-soft px-3 py-1.5 text-warn">
                    High Unresolved: <strong>{complaintsSummary.highSeverityOpen}</strong>
                  </span>
                  <span className="rounded-lg border border-primary/20 bg-primary-soft px-3 py-1.5 text-primary">
                    Resolved: <strong>{complaintsSummary.resolved}</strong>
                  </span>
                </>
              )}
            </div>
          </div>
          <div className="flex flex-col justify-center gap-2 border-t border-border/70 p-5 md:col-span-4 md:border-t-0 md:border-l md:pl-5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-on-surface">
              <AlertTriangle className="h-3.5 w-3.5 text-warn" />
              <span>Latest Ward Tickets</span>
            </h3>
            {recentTickets.length === 0 ? (
              <p className="text-xs text-muted">
                Waiting for live complaint data from the backend.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {recentTickets.slice(0, 4).map((ticket) => (
                  <li
                    key={ticket.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-background/50 px-2.5 py-1.5"
                  >
                    <span className="font-mono text-[11px] font-semibold text-on-surface">
                      {ticket.ticketNo}
                    </span>
                    <StatusBadge
                      label={ticket.status}
                      tone={complaintStatusTone(ticket.status)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {isStaff && authToken && currentUser ? (
        <StaffQueue
          authToken={authToken}
          currentUser={currentUser}
          onRefreshComplaints={onRefreshComplaints}
          openDetail={setSelectedComplaintId}
        />
      ) : (
        <CitizenTicketTools authToken={authToken} currentUser={currentUser} />
      )}

      {selectedComplaintId !== null && authToken && (
        <ComplaintDetailModal
          complaintId={selectedComplaintId}
          authToken={authToken}
          currentUser={currentUser}
          onClose={() => setSelectedComplaintId(null)}
          onChanged={onRefreshComplaints}
        />
      )}
    </div>
  );
}
