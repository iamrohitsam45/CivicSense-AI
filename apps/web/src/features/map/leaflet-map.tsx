'use client';
import { CATEGORY_LABELS, type MapPointDto, STATUS_LABELS } from '@civicsense/shared-types';
import L from 'leaflet';
import { HeatLayer } from 'leaflet.heat';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import { useEffect, useRef } from 'react';

export type HeatCell = { lat: number; lng: number; count: number; weight: number };
export interface LeafletMapProps {
  center?: [number, number];
  zoom?: number;
  points?: MapPointDto[];
  wards?: GeoJSON.FeatureCollection | null;
  heat?: HeatCell[] | null;
  /** When set, a draggable pin is shown and clicks move it. */
  picked?: { lat: number; lng: number } | null;
  onPick?: (p: { lat: number; lng: number }) => void;
  onOpen?: (id: string) => void;
  focus?: { lat: number; lng: number } | null;
  className?: string;
  label: string;
}
const TILES = process.env.NEXT_PUBLIC_TILE_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const LETTER = { LOW: 'L', MEDIUM: 'M', HIGH: 'H', CRITICAL: '!' } as const;
/** The plugins' own types target Leaflet 2, so they do not line up with the Leaflet 1.9 types. */
const asLayer = (l: object) => l as L.Layer;
const BENGALURU: [number, number] = [12.975, 77.605];

export default function LeafletMap({ center = BENGALURU, zoom = 12, points, wards, heat, picked, onPick, onOpen, focus, className, label }: LeafletMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const handlers = useRef({ onPick, onOpen });
  useEffect(() => {
    handlers.current = { onPick, onOpen };
  });

  useEffect(() => {
    const m = L.map(box.current!, { center, zoom, scrollWheelZoom: true });
    L.tileLayer(TILES, { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(m);
    m.on('click', (e) => handlers.current.onPick?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current!);
    map.current = m;
    return () => {
      ro.disconnect();
      m.remove();
      map.current = null;
    };
    // The view is only initialised once; later moves come through `focus`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!map.current || !wards) return;
    const layer = L.geoJSON(wards, {
      style: { color: '#5b8cff', weight: 1.5, fillColor: '#5b8cff', fillOpacity: 0.05 },
      onEachFeature: (f, l) => l.bindTooltip(document.createTextNode(String(f.properties?.name ?? '')) as unknown as HTMLElement, { sticky: true }),
      interactive: !onPick,
    }).addTo(map.current);
    return () => void layer.remove();
  }, [wards, onPick]);

  useEffect(() => {
    if (!map.current || !points) return;
    const group = new MarkerClusterGroup({
      maxClusterRadius: 46, showCoverageOnHover: false,
      iconCreateFunction: (c) => {
        const n = c.getChildCount();
        const s = n < 10 ? 36 : n < 50 ? 44 : 54;
        return L.divIcon({ html: `<div class="cluster" style="width:${s}px;height:${s}px">${n}</div>`, className: '', iconSize: [s, s] });
      },
    });
    for (const p of points) {
      const mk = L.marker([p.lat, p.lng], {
        icon: L.divIcon({ html: `<div class="pin ${p.resolved ? 'pin-done' : `pin-${p.severity}`}" style="width:30px;height:30px"><span>${p.resolved ? '✓' : LETTER[p.severity]}</span></div>`, className: '', iconSize: [30, 30], iconAnchor: [15, 34], popupAnchor: [0, -32] }),
        title: `${p.title}, ${STATUS_LABELS[p.status]}`, alt: p.title, keyboard: true,
      });
      // Built from DOM nodes, never HTML strings: titles are written by the public.
      const el = document.createElement('div');
      const h = Object.assign(document.createElement('strong'), { textContent: p.title });
      const s = Object.assign(document.createElement('div'), { textContent: `${CATEGORY_LABELS[p.category]}, ${STATUS_LABELS[p.status].toLowerCase()}` });
      const b = Object.assign(document.createElement('button'), { textContent: `Open ${p.ticket}`, type: 'button', onclick: () => handlers.current.onOpen?.(p.id) });
      b.style.cssText = 'margin-top:8px;font-weight:700;text-decoration:underline;min-height:32px';
      el.append(h, s, b);
      group.addLayer(mk.bindPopup(el));
    }
    const layer = asLayer(group).addTo(map.current);
    return () => void layer.remove();
  }, [points]);

  useEffect(() => {
    if (!heat?.length || !map.current) return;
    const max = Math.max(...heat.map((c) => c.weight));
    const layer = asLayer(new HeatLayer(
      heat.map((c): [number, number, number] => [c.lat, c.lng, 0.35 + (0.65 * c.weight) / max]),
      { radius: 34, blur: 26, maxZoom: 13, minOpacity: 0.3, gradient: { 0.3: '#9ec0ff', 0.6: '#3b78f2', 1: '#0b2f9c' } },
    )).addTo(map.current);
    return () => void layer.remove();
  }, [heat]);

  useEffect(() => {
    if (!map.current || !picked) return;
    const mk = L.marker([picked.lat, picked.lng], {
      draggable: Boolean(onPick), title: 'Selected location', alt: 'Selected location',
      icon: L.divIcon({ html: '<div class="pin pin-HIGH" style="width:38px;height:38px"><span>●</span></div>', className: '', iconSize: [38, 38], iconAnchor: [19, 44] }),
    }).addTo(map.current);
    mk.on('dragend', () => {
      const p = mk.getLatLng();
      handlers.current.onPick?.({ lat: p.lat, lng: p.lng });
    });
    return () => void mk.remove();
  }, [picked, onPick]);

  useEffect(() => {
    if (focus) map.current?.setView([focus.lat, focus.lng], 16);
  }, [focus]);

  return <div ref={box} role="application" aria-label={label} className={className} />;
}
