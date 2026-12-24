import { Recycle } from 'lucide-react';
import recyclingFacilityImg from '../assets/images/recycling-facility.jpg';
import { KpiCard } from '../components/KpiCard.tsx';
import { PreviewNotice, StatusBadge } from '../components/StatusBadge.tsx';
import type { RecyclingBatch } from '../types/waste.ts';

interface RecyclingViewProps {
  batches: RecyclingBatch[];
}

export function RecyclingView({ batches }: RecyclingViewProps) {
  const totalKg = batches.reduce((sum, b) => sum + b.weightKg, 0);
  const verifiedKg = batches
    .filter((b) => b.status !== 'Pending Weigh-in')
    .reduce((sum, b) => sum + b.weightKg, 0);
  const pendingCount = batches.filter((b) => b.status === 'Pending Weigh-in').length;

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-12">
          <div className="flex flex-col justify-center p-5 md:col-span-7">
            <h2 className="text-base font-semibold tracking-tight text-on-surface">
              Material Recovery &amp; Circular Recycling
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Segregated dry recyclables and organic compost batches handed off from
              Ward 4 are weighed, sorted, and baled at authorized recovery facilities.
            </p>
          </div>
          <div className="relative aspect-16/9 w-full overflow-hidden bg-surface-muted md:col-span-5 md:aspect-auto md:min-h-[175px]">
            <img
              src={recyclingFacilityImg}
              alt="Bright modern material recovery and recycling facility with sorted plastic, cardboard, and metal bales"
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      <PreviewNotice moduleName="recycling handoff" />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          label="Total Handed Off"
          value={`${totalKg.toLocaleString()} kg`}
          detail="Across recent Ward 4 batches"
          icon={Recycle}
          tone="primary"
        />
        <KpiCard
          label="Verified / Processed"
          value={`${verifiedKg.toLocaleString()} kg`}
          detail="Confirmed at destination facility"
          icon={Recycle}
          tone="info"
        />
        <KpiCard
          label="Pending Weigh-in"
          value={String(pendingCount)}
          detail="Awaiting facility confirmation"
          icon={Recycle}
          tone={pendingCount > 0 ? 'warn' : 'primary'}
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-surface-muted/60 text-xs font-medium text-muted">
              <tr>
                <th className="px-4 py-3">Batch Code</th>
                <th className="px-4 py-3">Material</th>
                <th className="px-4 py-3">Facility</th>
                <th className="px-4 py-3">Weight</th>
                <th className="px-4 py-3">Handed Off</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {batches.map((batch) => (
                <tr key={batch.id} className="hover:bg-surface-muted/30">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-on-surface">
                    {batch.batchCode}
                  </td>
                  <td className="px-4 py-3 text-sm text-on-surface">{batch.material}</td>
                  <td className="px-4 py-3 text-xs text-muted">{batch.facility}</td>
                  <td className="px-4 py-3 font-mono text-xs font-medium text-on-surface tabular-nums">
                    {batch.weightKg} kg
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">{batch.handedOffAt}</td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      label={batch.status}
                      tone={
                        batch.status === 'Processed'
                          ? 'success'
                          : batch.status === 'Verified'
                            ? 'info'
                            : 'warn'
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
