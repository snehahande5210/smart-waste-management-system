import L from 'leaflet';
import { useEffect, useRef } from 'react';
import type { AdminPickupRecord, LocationPoint } from '../types/waste.ts';

const SANGAMNER_CENTER: [number, number] = [19.5771, 74.2079];

interface LiveTrackingMapProps {
  pickups: AdminPickupRecord[];
  selectedPickupId: number | null;
  selectedHistory: LocationPoint[];
  onSelectPickup: (pickupId: number) => void;
}

function getMarkerColors(pickup: AdminPickupRecord): { fill: string; ring: string } {
  if (pickup.locationSharingActive) {
    return { fill: '#0f6b4f', ring: '#4ade80' };
  }
  if (pickup.status === 'pending') {
    return { fill: '#a62b2b', ring: '#f87171' };
  }
  if (pickup.status === 'accepted') {
    return { fill: '#1d5f8a', ring: '#60a5fa' };
  }
  return { fill: '#52625a', ring: '#cbd5e1' };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function LiveTrackingMap({
  pickups,
  selectedPickupId,
  selectedHistory,
  onSelectPickup,
}: LiveTrackingMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const hasFittedInitialRef = useRef(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    const map = L.map(containerRef.current, {
      center: SANGAMNER_CENTER,
      zoom: 14,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      hasFittedInitialRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) {
      return;
    }

    layerGroup.clearLayers();

    const located = pickups.filter((p) => p.latestLocation !== null);

    // Draw movement trail for selected pickup if it has 2+ points
    if (selectedPickupId !== null && selectedHistory.length >= 2) {
      const latLngs: [number, number][] = selectedHistory.map((pt) => [
        pt.latitude,
        pt.longitude,
      ]);
      L.polyline(latLngs, {
        color: '#0f6b4f',
        weight: 3,
        opacity: 0.75,
        dashArray: '6 6',
      }).addTo(layerGroup);
    }

    const bounds: [number, number][] = [];

    for (const pickup of located) {
      const loc = pickup.latestLocation!;
      const latLng: [number, number] = [loc.latitude, loc.longitude];
      bounds.push(latLng);

      const isSelected = pickup.id === selectedPickupId;
      const colors = getMarkerColors(pickup);

      if (isSelected && loc.accuracyMeters && loc.accuracyMeters > 0) {
        L.circle(latLng, {
          radius: Math.min(loc.accuracyMeters, 250),
          color: colors.fill,
          weight: 1,
          fillColor: colors.ring,
          fillOpacity: 0.18,
        }).addTo(layerGroup);
      }

      const icon = L.divIcon({
        className: 'sw-custom-pin',
        html: `<div style="
          width:${isSelected ? 22 : 16}px;
          height:${isSelected ? 22 : 16}px;
          border-radius:9999px;
          background:${colors.fill};
          border:3px solid #ffffff;
          box-shadow:0 0 0 ${pickup.locationSharingActive ? '4px' : '2px'} ${colors.ring}88, 0 2px 6px rgba(0,0,0,0.28);
        "></div>`,
        iconSize: [isSelected ? 22 : 16, isSelected ? 22 : 16],
        iconAnchor: [isSelected ? 11 : 8, isSelected ? 11 : 8],
      });

      const marker = L.marker(latLng, { icon }).addTo(layerGroup);
      const updatedTime = new Date(loc.recordedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      marker.bindPopup(`
        <div style="font-family:system-ui,sans-serif;min-width:190px;font-size:12px;line-height:1.45;">
          <div style="font-weight:700;color:#14201a;">${escapeHtml(pickup.householdCode)} · ${escapeHtml(pickup.binCode)}</div>
          <div style="color:#52625a;margin-top:2px;">${escapeHtml(pickup.residentName)}</div>
          <div style="margin-top:6px;"><strong>Status:</strong> ${escapeHtml(pickup.status.toUpperCase())}</div>
          <div><strong>Live GPS:</strong> ${pickup.locationSharingActive ? 'Sharing Active' : 'Stopped'}</div>
          ${pickup.assignedWorkerName ? `<div><strong>Worker:</strong> ${escapeHtml(pickup.assignedWorkerName)}</div>` : ''}
          <div><strong>Updated:</strong> ${escapeHtml(updatedTime)}</div>
          ${loc.accuracyMeters !== null ? `<div><strong>Accuracy:</strong> ±${loc.accuracyMeters} m</div>` : ''}
        </div>
      `);

      marker.on('click', () => {
        onSelectPickup(pickup.id);
      });

      if (isSelected) {
        marker.openPopup();
      }
    }

    if (selectedPickupId !== null) {
      const selected = located.find((p) => p.id === selectedPickupId);
      if (selected?.latestLocation) {
        map.setView(
          [selected.latestLocation.latitude, selected.latestLocation.longitude],
          Math.max(map.getZoom(), 16),
          { animate: true },
        );
        hasFittedInitialRef.current = true;
        return;
      }
    }

    if (!hasFittedInitialRef.current && bounds.length > 0) {
      if (bounds.length === 1 && bounds[0]) {
        map.setView(bounds[0], 16);
      } else {
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
      }
      hasFittedInitialRef.current = true;
    }
  }, [pickups, selectedPickupId, selectedHistory, onSelectPickup]);

  return (
    <div className="relative h-[360px] w-full overflow-hidden rounded-xl border border-border bg-surface-muted sm:h-[420px]">
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute right-3 bottom-7 z-[400] flex flex-wrap items-center gap-2 rounded-lg border border-border bg-white/95 px-2.5 py-1.5 text-[11px] font-medium text-on-surface shadow-xs">
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-[#0f6b4f]" /> Live GPS
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-[#a62b2b]" /> Pending
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-[#1d5f8a]" /> Accepted
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-[#52625a]" /> Stopped/Done
        </span>
      </div>
    </div>
  );
}
