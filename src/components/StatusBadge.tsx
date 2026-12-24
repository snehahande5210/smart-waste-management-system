import { Info } from 'lucide-react';

export type BadgeTone = 'neutral' | 'success' | 'info' | 'warn' | 'danger';

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-muted text-muted border-border',
  success: 'bg-primary-soft text-primary border-primary/20',
  info: 'bg-info-soft text-info border-info/20',
  warn: 'bg-warn-soft text-warn border-warn/20',
  danger: 'bg-danger-soft text-danger border-danger/20',
};

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
}

export function StatusBadge({ label, tone = 'neutral' }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_CLASSES[tone]}`}
    >
      {label}
    </span>
  );
}

interface PreviewNoticeProps {
  moduleName: string;
}

export function PreviewNotice({ moduleName }: PreviewNoticeProps) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-info/25 bg-info-soft/70 px-4 py-3 text-xs text-info">
      <Info className="mt-0.5 h-4 w-4 shrink-0" />
      <p>
        <strong className="font-semibold">Local preview data:</strong> the{' '}
        <span className="font-medium">{moduleName}</span> backend module under{' '}
        <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-[11px]">/api/v1</code>{' '}
        is not implemented yet. Live backend health and SQLite status are verified in{' '}
        <span className="font-medium">System &amp; API</span>.
      </p>
    </div>
  );
}
