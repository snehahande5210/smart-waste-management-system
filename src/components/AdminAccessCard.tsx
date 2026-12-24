import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { CollectionsApiError, createAdminSession } from '../lib/collectionsApi.ts';

interface AdminAccessCardProps {
  title: string;
  description: string;
  onAuthenticated: (token: string) => void;
}

export function AdminAccessCard({
  title,
  description,
  onAuthenticated,
}: AdminAccessCardProps) {
  const [accessKey, setAccessKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accessKey.trim()) {
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const session = await createAdminSession(accessKey.trim());
      setAccessKey('');
      onAuthenticated(session.token);
    } catch (err) {
      setError(
        err instanceof CollectionsApiError
          ? err.message
          : 'Unable to verify admin access key.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-5 shadow-xs">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <Lock className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-on-surface">{title}</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">{description}</p>

          <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:max-w-xs">
              <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                type="password"
                value={accessKey}
                onChange={(e) => setAccessKey(e.target.value)}
                placeholder="Enter admin access key"
                autoComplete="current-password"
                required
                className="w-full rounded-lg border border-border bg-surface py-2 pr-3 pl-9 text-sm text-on-surface placeholder:text-muted focus:border-primary focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary transition-colors hover:bg-primary-hover disabled:opacity-60"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{submitting ? 'Verifying...' : 'Unlock Admin View'}</span>
            </button>
          </form>

          {error && (
            <p className="mt-2.5 rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
              {error}
            </p>
          )}

          <p className="mt-2.5 text-[11px] text-muted">
            Configured via <code className="rounded bg-surface-muted px-1 py-0.5 font-mono">ADMIN_ACCESS_KEY</code>{' '}
            in <code className="rounded bg-surface-muted px-1 py-0.5 font-mono">backend/.env</code>{' '}
            (local dev default: <code className="rounded bg-surface-muted px-1 py-0.5 font-mono">ward4-admin</code>).
          </p>
        </div>
      </div>
    </div>
  );
}
