import { CheckCircle2, Droplets, Package, XCircle } from 'lucide-react';
import dryWasteImg from '../assets/images/dry-waste.jpg';
import wetWasteImg from '../assets/images/wet-waste.jpg';
import { StatusBadge } from '../components/StatusBadge.tsx';

interface StreamGuide {
  id: 'wet' | 'dry';
  title: string;
  binLabel: string;
  badgeTone: 'success' | 'info';
  image: string;
  imageAlt: string;
  accentBorder: string;
  accentBg: string;
  accentText: string;
  description: string;
  accepted: string[];
  avoid: string[];
  outcome: string;
}

const SEGREGATION_GUIDES: StreamGuide[] = [
  {
    id: 'wet',
    title: 'Wet / Organic Waste',
    binLabel: 'Green Bin',
    badgeTone: 'success',
    image: wetWasteImg,
    imageAlt: 'Green municipal compost bin beside fresh vegetable peels, leaves, and organic scraps',
    accentBorder: 'border-primary/25',
    accentBg: 'bg-primary-soft/60',
    accentText: 'text-primary',
    description:
      'Biodegradable kitchen and garden waste collected daily for aerobic composting at the Ward 4 Compost Yard.',
    accepted: [
      'Vegetable & fruit peels, leftover food',
      'Tea leaves, coffee grounds & eggshells',
      'Fresh flowers, garden leaves & twigs',
      'Soiled paper napkins & coconut husks',
    ],
    avoid: [
      'Plastic bags or food wrappers',
      'Glass bottles or metal cans',
      'Sanitary waste & diapers',
    ],
    outcome: 'Processed into nutrient-rich compost for municipal parks and local farms.',
  },
  {
    id: 'dry',
    title: 'Dry / Recyclable Waste',
    binLabel: 'Blue Bin',
    badgeTone: 'info',
    image: dryWasteImg,
    imageAlt: 'Blue municipal recycling bin beside clean PET bottles, folded cardboard, newspaper, and aluminum cans',
    accentBorder: 'border-info/25',
    accentBg: 'bg-info-soft/60',
    accentText: 'text-info',
    description:
      'Clean, moisture-free materials sent to Sangamner MRF Unit 2 for sorting, baling, and authorized recycling.',
    accepted: [
      'Rinsed PET bottles & rigid plastic containers',
      'Folded cardboard boxes & newspapers',
      'Aluminum cans, tin containers & foil',
      'Clean office paper & packaging cartons',
    ],
    avoid: [
      'Food-contaminated greasy cartons',
      'Wet organic kitchen scraps',
      'Loose batteries or e-waste (separate drop-off)',
    ],
    outcome: 'Sorted into recovery bales to divert recyclable tonnage away from landfills.',
  },
];

export function SegregationView() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {SEGREGATION_GUIDES.map((guide) => {
          const Icon = guide.id === 'wet' ? Droplets : Package;
          return (
            <article
              key={guide.id}
              className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-xs"
            >
              <div className="relative aspect-16/9 w-full overflow-hidden bg-surface-muted">
                <img
                  src={guide.image}
                  alt={guide.imageAlt}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                />
                <div className="absolute top-3 left-3">
                  <StatusBadge label={guide.binLabel} tone={guide.badgeTone} />
                </div>
              </div>

              <div className="flex flex-1 flex-col p-5">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${guide.accentBg} ${guide.accentText}`}
                  >
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  <h2 className="text-base font-semibold tracking-tight text-on-surface">
                    {guide.title}
                  </h2>
                </div>

                <p className="mt-2.5 text-sm leading-relaxed text-muted">
                  {guide.description}
                </p>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-on-surface">
                      Put in {guide.binLabel}
                    </h3>
                    <ul className="space-y-1.5 text-xs text-muted">
                      {guide.accepted.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-on-surface">
                      Keep Out
                    </h3>
                    <ul className="space-y-1.5 text-xs text-muted">
                      {guide.avoid.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div
                  className={`mt-5 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${guide.accentBorder} ${guide.accentBg} ${guide.accentText}`}
                >
                  {guide.outcome}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <section className="rounded-xl border border-border bg-surface p-5 shadow-xs">
        <h3 className="text-sm font-semibold text-on-surface">
          Ward 4 Source-Segregation Checklist
        </h3>
        <div className="mt-3 grid grid-cols-1 gap-3 text-xs text-muted sm:grid-cols-3">
          <div className="rounded-lg border border-border/80 bg-surface-muted/40 p-3">
            <p className="font-semibold text-on-surface">1. Separate at home</p>
            <p className="mt-1">Use two covered containers so food moisture never ruins recyclables.</p>
          </div>
          <div className="rounded-lg border border-border/80 bg-surface-muted/40 p-3">
            <p className="font-semibold text-on-surface">2. Rinse &amp; flatten dry items</p>
            <p className="mt-1">Quickly rinse PET bottles and fold cartons to maximize truck capacity.</p>
          </div>
          <div className="rounded-lg border border-border/80 bg-surface-muted/40 p-3">
            <p className="font-semibold text-on-surface">3. Keep hazardous waste aside</p>
            <p className="mt-1">Hand over batteries, bulbs, and medical items separately during special drives.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
