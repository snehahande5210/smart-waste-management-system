interface SparkBarProps {
  percent: number;
  label?: string;
}

export function SparkBar({ percent, label }: SparkBarProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  const barColor =
    clamped >= 85 ? 'bg-danger' : clamped >= 65 ? 'bg-warn' : 'bg-primary';

  return (
    <div className="flex items-center gap-2.5">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-surface-muted">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="font-mono text-xs font-medium text-on-surface tabular-nums">
        {label ?? `${clamped}%`}
      </span>
    </div>
  );
}
