import { useState } from 'react';
import { PreviewNotice, StatusBadge } from '../components/StatusBadge.tsx';
import type { ComplaintItem, ComplaintStatus } from '../types/waste.ts';

interface ComplaintsViewProps {
  complaints: ComplaintItem[];
  onUpdateStatus: (id: string, status: ComplaintStatus) => void;
}

const NEXT_STATUS: Record<ComplaintStatus, ComplaintStatus | null> = {
  Open: 'Triaged',
  Triaged: 'Dispatched',
  Dispatched: 'Resolved',
  Resolved: null,
};

export function ComplaintsView({ complaints, onUpdateStatus }: ComplaintsViewProps) {
  const [filter, setFilter] = useState<'All' | ComplaintStatus>('All');

  const visible = complaints.filter(
    (item) => filter === 'All' || item.status === filter,
  );

  return (
    <div className="space-y-5">
      <PreviewNotice moduleName="complaints triage" />

      <div className="flex flex-wrap gap-1.5">
        {(['All', 'Open', 'Triaged', 'Dispatched', 'Resolved'] as const).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilter(status)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === status
                ? 'border-primary bg-primary text-on-primary'
                : 'border-border bg-surface text-muted hover:bg-surface-muted hover:text-on-surface'
            }`}
          >
            {status}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {visible.map((item) => {
          const next = NEXT_STATUS[item.status];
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
                    <StatusBadge
                      label={item.severity}
                      tone={
                        item.severity === 'High'
                          ? 'danger'
                          : item.severity === 'Medium'
                            ? 'warn'
                            : 'neutral'
                      }
                    />
                  </div>
                  <StatusBadge
                    label={item.status}
                    tone={
                      item.status === 'Resolved'
                        ? 'success'
                        : item.status === 'Dispatched'
                          ? 'info'
                          : item.status === 'Triaged'
                            ? 'warn'
                            : 'danger'
                    }
                  />
                </div>

                <h3 className="mt-2.5 text-sm font-semibold text-on-surface">
                  {item.category} — {item.location}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">{item.summary}</p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-border/70 pt-3">
                <p className="text-xs text-muted">
                  {item.reportedBy} · {item.reportedAt}
                </p>

                {next && (
                  <button
                    type="button"
                    onClick={() => onUpdateStatus(item.id, next)}
                    className="rounded-lg bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-on-primary"
                    title="Updates local preview state only until complaints API is implemented"
                  >
                    Mark {next}
                  </button>
                )}
              </div>
            </article>
          );
        })}

        {visible.length === 0 && (
          <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted lg:col-span-2">
            No complaints in this status.
          </div>
        )}
      </div>
    </div>
  );
}
