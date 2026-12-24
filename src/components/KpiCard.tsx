import type { ComponentType } from 'react';

interface KpiCardProps {
  label: string;
  value: string;
  detail: string;
  icon: ComponentType<{ className?: string }>;
  tone?: 'primary' | 'warn' | 'danger' | 'info' | 'neutral';
}

const ICON_TONE: Record<NonNullable<KpiCardProps['tone']>, string> = {
  primary: 'bg-primary-soft text-primary',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  neutral: 'bg-surface-muted text-muted',
};

export function KpiCard({ label, value, detail, icon: Icon, tone = 'neutral' }: KpiCardProps) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-muted">{label}</p>
        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${ICON_TONE[tone]}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-on-surface tabular-nums">
        {value}
      </p>
      <p className="mt-1 text-xs text-muted">{detail}</p>
    </div>
  );
}
