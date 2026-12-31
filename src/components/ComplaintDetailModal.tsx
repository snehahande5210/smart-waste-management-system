import {
  CheckCircle2,
  MessageSquareWarning,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  addComplaintNote,
  assignComplaint,
  complaintSeverityTone,
  complaintStatusTone,
  deleteComplaint,
  fetchAssignableStaff,
  fetchComplaintDetail,
  formatRelativeTime,
  isComplaintTerminal,
  triageComplaint,
} from '../lib/complaintsApi.ts';
import type {
  AssignableStaffMember,
  AuthUser,
  ComplaintEventRecord,
  ComplaintSeverity,
  ComplaintTicketStatus,
  PublicComplaintDetail,
  StaffComplaintDetail,
} from '../types/waste.ts';
import { StatusBadge } from './StatusBadge.tsx';

interface ComplaintDetailModalProps {
  complaintId: number;
  authToken: string | null;
  currentUser: AuthUser | null;
  onClose: () => void;
  onChanged: () => void;
}

const STATUS_OPTIONS: ComplaintTicketStatus[] = [
  'Open',
  'Triaged',
  'Dispatched',
  'Resolved',
  'Rejected',
];
const SEVERITY_OPTIONS: ComplaintSeverity[] = ['High', 'Medium', 'Low'];

function isStaffDetail(
  detail: StaffComplaintDetail | PublicComplaintDetail,
): detail is StaffComplaintDetail {
  return 'reporterContact' in detail;
}

function ComplaintTimeline({ events }: { events: ComplaintEventRecord[] }) {
  if (events.length === 0) {
    return <p className="text-xs text-muted">No timeline events recorded yet.</p>;
  }
  return (
    <ol className="space-y-2 border-l border-border/80 pl-4">
      {events.map((event) => (
        <li key={event.id} className="relative text-xs">
          <span className="absolute top-1.5 -left-[21px] h-2 w-2 rounded-full bg-primary" />
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[11px] font-semibold text-on-surface">
              {event.eventType}
            </span>
            {event.actorName && (
              <span className="text-[11px] text-muted">by {event.actorName}</span>
            )}
            <span className="text-[11px] text-muted">· {formatRelativeTime(event.createdAt)}</span>
          </div>
          <p className="mt-0.5 text-muted">{event.message}</p>
        </li>
      ))}
    </ol>
  );
}

export function ComplaintDetailModal({
  complaintId,
  authToken,
  currentUser,
  onClose,
  onChanged,
}: ComplaintDetailModalProps) {
  const [detail, setDetail] = useState<StaffComplaintDetail | PublicComplaintDetail | null>(null);
  const [staff, setStaff] = useState<AssignableStaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [statusInput, setStatusInput] = useState<ComplaintTicketStatus>('Open');
  const [severityInput, setSeverityInput] = useState<ComplaintSeverity>('Medium');
  const [resolutionInput, setResolutionInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [assigneeInput, setAssigneeInput] = useState('');

  const role = currentUser?.role;
  const isStaff = Boolean(
    authToken && (role === 'admin' || role === 'operator' || role === 'worker'),
  );
  const isManager = Boolean(authToken && (role === 'admin' || role === 'operator'));
  const isAdmin = Boolean(authToken && role === 'admin');

  const loadDetail = useCallback(
    async (signal?: AbortSignal) => {
      if (!authToken) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetchComplaintDetail(authToken, complaintId, signal);
        if (!signal?.aborted) {
          setDetail(res.complaint);
          setStatusInput(res.complaint.status);
          setSeverityInput(res.complaint.severity);
          setResolutionInput(res.complaint.resolutionNote ?? '');
          setAssigneeInput(
            isStaffDetail(res.complaint) && res.complaint.assignedToUserId
              ? String(res.complaint.assignedToUserId)
              : '',
          );
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load complaint details.');
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [authToken, complaintId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadDetail(controller.signal);
    return () => controller.abort();
  }, [loadDetail]);

  useEffect(() => {
    if (!authToken || !isManager) return;
    const controller = new AbortController();
    fetchAssignableStaff(authToken, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setStaff(res.staff);
        }
      })
      .catch(() => {
        // Assignment dropdown simply stays empty on failure.
      });
    return () => controller.abort();
  }, [authToken, isManager]);

  const handleTriage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authToken || !detail) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const patch: Parameters<typeof triageComplaint>[2] = {};
      if (statusInput !== detail.status) patch.status = statusInput;
      if (severityInput !== detail.severity) patch.severity = severityInput;
      const trimmedResolution = resolutionInput.trim();
      if (trimmedResolution !== (detail.resolutionNote ?? '')) {
        patch.resolutionNote = trimmedResolution || null;
      }
      if (Object.keys(patch).length === 0) {
        setNotice('No triage changes to save.');
        return;
      }
      const res = await triageComplaint(authToken, detail.id, patch);
      setDetail(res.complaint);
      setStatusInput(res.complaint.status);
      setSeverityInput(res.complaint.severity);
      setResolutionInput(res.complaint.resolutionNote ?? '');
      setNotice('Triage update saved and added to the ticket timeline.');
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save triage update.');
    } finally {
      setBusy(false);
    }
  };

  const handleAssign = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authToken || !detail || !assigneeInput) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await assignComplaint(authToken, detail.id, Number(assigneeInput));
      setDetail(res.complaint);
      setNotice(`Assigned to ${res.complaint.assignedToName ?? 'staff member'}.`);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign staff member.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authToken || !detail) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await addComplaintNote(authToken, detail.id, noteInput.trim());
      setDetail(res.complaint);
      setNoteInput('');
      setNotice('Internal note appended to the ticket timeline.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to append note.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!authToken || !detail) return;
    if (
      !window.confirm(
        `Delete ticket ${detail.ticketNo} and its full event history? This cannot be undone.`,
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await deleteComplaint(authToken, detail.id);
      onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete complaint.');
      setBusy(false);
    }
  };

  const terminal = detail ? isComplaintTerminal(detail.status) : false;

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
                {detail?.ticketNo ?? 'Loading...'}
              </h2>
              {detail && (
                <>
                  <StatusBadge
                    label={detail.status}
                    tone={complaintStatusTone(detail.status)}
                  />
                  <StatusBadge
                    label={detail.severity}
                    tone={complaintSeverityTone(detail.severity)}
                  />
                </>
              )}
            </div>
            {detail && (
              <p className="mt-0.5 text-xs text-muted">
                {detail.category} · {detail.location} · {detail.zone}
                {detail.binCode ? ` · BIN ${detail.binCode}` : ''} · via {detail.reportedVia}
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

        {loading && !detail ? (
          <p className="py-10 text-center text-sm text-muted">Loading ticket details...</p>
        ) : detail ? (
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

            <div className="rounded-xl border border-border bg-background/50 p-4">
              <h3 className="text-xs font-semibold text-on-surface">Citizen Report</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-on-surface">{detail.summary}</p>
              {isStaffDetail(detail) && (detail.reportedByName || detail.reporterContact) && (
                <p className="mt-2 text-xs text-muted">
                  Reported by{' '}
                  <strong className="text-on-surface">{detail.reportedByName ?? 'anonymous citizen'}</strong>
                  {detail.reporterContact ? ` · contact: ${detail.reporterContact}` : ''}
                </p>
              )}
              {isStaffDetail(detail) && detail.assignedToName && (
                <p className="mt-1 text-xs text-muted">
                  Assigned to{' '}
                  <strong className="text-on-surface">{detail.assignedToName}</strong>
                </p>
              )}
              {detail.resolutionNote && (
                <p className="mt-2 rounded-lg border border-primary/20 bg-primary-soft/50 px-3 py-2 text-xs text-primary">
                  Resolution: {detail.resolutionNote}
                </p>
              )}
              <dl className="mt-3 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                <div>
                  <dt className="text-muted">Submitted</dt>
                  <dd className="font-medium text-on-surface">
                    {formatRelativeTime(detail.createdAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Triaged</dt>
                  <dd className="font-medium text-on-surface">
                    {formatRelativeTime(detail.triagedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Dispatched</dt>
                  <dd className="font-medium text-on-surface">
                    {formatRelativeTime(detail.dispatchedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Resolved</dt>
                  <dd className="font-medium text-on-surface">
                    {formatRelativeTime(detail.resolvedAt)}
                  </dd>
                </div>
              </dl>
            </div>

            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-on-surface">
                <MessageSquareWarning className="h-3.5 w-3.5 text-primary" />
                <span>Ticket Timeline ({detail.events.length})</span>
              </h3>
              <ComplaintTimeline events={detail.events} />
            </div>

            {isStaff ? (
              <div className="space-y-4">
                <form
                  onSubmit={handleTriage}
                  className="space-y-3 rounded-xl border border-border bg-background/50 p-4"
                >
                  <h3 className="text-xs font-semibold text-on-surface">
                    Triage Status &amp; Severity (Admin / Operator / Worker)
                  </h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="text-[11px] font-medium text-muted">
                      Status
                      <select
                        value={statusInput}
                        onChange={(e) => setStatusInput(e.target.value as ComplaintTicketStatus)}
                        className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface"
                      >
                        {STATUS_OPTIONS.map((status) => (
                          <option key={status} value={status} disabled={terminal && status !== detail.status}>
                            {status}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[11px] font-medium text-muted">
                      Severity
                      <select
                        value={severityInput}
                        onChange={(e) => setSeverityInput(e.target.value as ComplaintSeverity)}
                        className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface"
                      >
                        {SEVERITY_OPTIONS.map((severity) => (
                          <option key={severity} value={severity}>
                            {severity}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[11px] font-medium text-muted">
                      Resolution note
                      <input
                        type="text"
                        value={resolutionInput}
                        onChange={(e) => setResolutionInput(e.target.value)}
                        placeholder="Required context for Resolved / Rejected"
                        className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface"
                      />
                    </label>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60"
                    >
                      {busy ? 'Saving...' : 'Save Triage Update'}
                    </button>
                  </div>
                </form>

                {isManager && !terminal && (
                  <form
                    onSubmit={handleAssign}
                    className="space-y-3 rounded-xl border border-border bg-background/50 p-4"
                  >
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold text-on-surface">
                      <UserCheck className="h-3.5 w-3.5 text-primary" />
                      <span>Assign Staff (Admin / Operator)</span>
                    </h3>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <select
                        value={assigneeInput}
                        onChange={(e) => setAssigneeInput(e.target.value)}
                        className="flex-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface"
                      >
                        <option value="">Select staff member...</option>
                        {staff.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.fullName} ({member.role}
                            {member.zone ? ` · ${member.zone}` : ''})
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        disabled={busy || !assigneeInput}
                        className="rounded-lg bg-info-soft px-4 py-2 text-xs font-semibold text-info hover:bg-info hover:text-white disabled:opacity-60"
                      >
                        Assign Ticket
                      </button>
                    </div>
                  </form>
                )}

                <form
                  onSubmit={handleAddNote}
                  className="space-y-2 rounded-xl border border-border bg-background/50 p-4"
                >
                  <h3 className="text-xs font-semibold text-on-surface">Append Internal Note</h3>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={400}
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="e.g., Cleared debris with Ward 4 tipper"
                      className="flex-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-on-surface"
                    />
                    <button
                      type="submit"
                      disabled={busy || noteInput.trim().length < 2}
                      className="rounded-lg bg-primary-soft px-4 py-2 text-xs font-semibold text-primary hover:bg-primary hover:text-on-primary disabled:opacity-60"
                    >
                      Add Note
                    </button>
                  </div>
                </form>

                {isAdmin && (
                  <div className="flex justify-end border-t border-border/70 pt-4">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-danger/30 bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger hover:bg-danger hover:text-white disabled:opacity-60"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete Ticket</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p className="rounded-lg border border-border bg-surface-muted/50 px-3.5 py-2.5 text-xs text-muted">
                This is your submitted ticket. Sign in as ward staff in{' '}
                <strong>Account &amp; Users</strong> to triage, assign, or resolve complaints.
              </p>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {error && (
              <p className="rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
                {error}
              </p>
            )}
            {!authToken && (
              <p className="text-xs text-muted">
                Sign in from <strong>Account &amp; Users</strong> to inspect complaint details.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
