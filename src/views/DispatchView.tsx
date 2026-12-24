import { Clock, MapPin, Truck } from 'lucide-react';
import garbageTruckImg from '../assets/images/garbage-truck.jpg';
import { SparkBar } from '../components/SparkBar.tsx';
import { PreviewNotice, StatusBadge } from '../components/StatusBadge.tsx';
import type { DispatchRoute } from '../types/waste.ts';

interface DispatchViewProps {
  routes: DispatchRoute[];
}

export function DispatchView({ routes }: DispatchViewProps) {
  const activeCount = routes.filter((r) => r.status === 'En Route').length;
  const totalStops = routes.reduce((sum, r) => sum + r.stopsCount, 0);
  const doneStops = routes.reduce((sum, r) => sum + r.completedStops, 0);

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-12">
          <div className="flex flex-col justify-center p-5 md:col-span-7">
            <h2 className="text-base font-semibold tracking-tight text-on-surface">
              Ward 4 Collection Fleet &amp; Shift Dispatch
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Monitor scheduled collection trucks, live shift completion across zones,
              and route progress for daily pickups.
            </p>
            <div className="mt-4 flex flex-wrap gap-3 font-mono text-xs">
              <span className="rounded-lg border border-info/20 bg-info-soft px-3 py-1.5 text-info">
                Active Trucks: <strong>{activeCount}</strong>
              </span>
              <span className="rounded-lg border border-primary/20 bg-primary-soft px-3 py-1.5 text-primary">
                Stops Done: <strong>{doneStops}/{totalStops}</strong>
              </span>
              <span className="rounded-lg border border-border bg-surface-muted/60 px-3 py-1.5 text-on-surface">
                Routes: <strong>{routes.length}</strong>
              </span>
            </div>
          </div>
          <div className="relative aspect-16/9 w-full overflow-hidden bg-surface-muted md:col-span-5 md:aspect-auto md:min-h-[180px]">
            <img
              src={garbageTruckImg}
              alt="Modern white and green municipal waste collection garbage truck on a clean street"
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      <PreviewNotice moduleName="collection dispatch & routes" />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {routes.map((route) => {
          const pct = Math.round((route.completedStops / route.stopsCount) * 100);
          return (
            <article
              key={route.id}
              className="rounded-xl border border-border bg-surface p-5 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-xs font-semibold text-primary">
                    {route.routeCode}
                  </p>
                  <h3 className="mt-1 text-sm font-semibold text-on-surface">
                    {route.zone}
                  </h3>
                </div>
                <StatusBadge
                  label={route.status}
                  tone={
                    route.status === 'Completed'
                      ? 'success'
                      : route.status === 'En Route'
                        ? 'info'
                        : 'neutral'
                  }
                />
              </div>

              <div className="mt-4 space-y-2 text-xs text-muted">
                <p className="flex items-center gap-2">
                  <Truck className="h-3.5 w-3.5 shrink-0" />
                  <span className="font-mono text-on-surface">{route.vehicle}</span>
                  <span>· {route.driver}</span>
                </p>
                <p className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {route.completedStops} / {route.stopsCount} stops completed
                  </span>
                </p>
                <p className="flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>ETA: {route.eta}</span>
                </p>
              </div>

              <div className="mt-4 border-t border-border/70 pt-3">
                <SparkBar percent={pct} label={`${pct}%`} />
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
