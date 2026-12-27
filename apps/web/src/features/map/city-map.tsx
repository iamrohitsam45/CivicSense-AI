'use client';
import { CATEGORIES, CATEGORY_LABELS, type MapPointDto } from '@civicsense/shared-types';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { LocateFixed, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useState } from 'react';
import { toast } from 'sonner';
import { SeverityBadge, StatusBadge } from '@/components/badges';
import { Button, ErrorNote, Input, Select } from '@/components/ui';
import { api, qs } from '@/lib/api';
import { locate } from '@/lib/geolocate';
import { cn, plural } from '@/lib/utils';
import { LeafletMap } from './index';
import type { HeatCell } from './leaflet-map';

const RANGES = { '': 'Any time', 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 90 days' };
export function CityMap({ detailBase = '/app/complaints' }: { detailBase?: string }) {
  const router = useRouter();
  const [f, setF] = useState({ category: '', severity: '', resolved: '', days: '', ward: '', q: '' });
  const [view, setView] = useState<'pins' | 'heat'>('pins');
  const [focus, setFocus] = useState<{ lat: number; lng: number } | null>(null);
  const [near, setNear] = useState(false);
  const q = useDeferredValue(f.q);
  const query = qs({
    ...f, q, days: undefined, from: f.days ? new Date(new Date().setHours(0, 0, 0, 0) - Number(f.days) * 86_400_000).toISOString() : undefined,
    ...(near && focus ? { lat: focus.lat, lng: focus.lng, radius: 1500 } : {}),
  });
  const wards = useQuery({ queryKey: ['wards'], queryFn: () => api<GeoJSON.FeatureCollection>('/map/wards'), staleTime: Infinity });
  const points = useQuery({ queryKey: ['map', query], queryFn: () => api<MapPointDto[]>(`/map/complaints${query}`), placeholderData: keepPreviousData });
  const heat = useQuery({ queryKey: ['heat', query], queryFn: () => api<HeatCell[]>(`/map/heatmap${query}`), enabled: view === 'heat', placeholderData: keepPreviousData });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  const goNear = async () => {
    if (near) return setNear(false);
    try {
      setFocus(await locate());
      setNear(true);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8" role="group" aria-label="Map filters">
        <div className="relative col-span-2">
          <Search className="pointer-events-none absolute left-3 top-3 size-5 text-muted" aria-hidden />
          <Input aria-label="Search by title or ticket" placeholder="Title or ticket" className="pl-10" value={f.q} onChange={set('q')} />
        </div>
        <Select aria-label="Category" value={f.category} onChange={set('category')}><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</Select>
        <Select aria-label="Severity" value={f.severity} onChange={set('severity')}><option value="">Any severity</option><option value="CRITICAL">Critical</option><option value="HIGH">High</option><option value="MEDIUM">Medium</option><option value="LOW">Low</option></Select>
        <Select aria-label="State" value={f.resolved} onChange={set('resolved')}><option value="">Open and fixed</option><option value="false">Open</option><option value="true">Fixed</option></Select>
        <Select aria-label="Date range" value={f.days} onChange={set('days')}>{Object.entries(RANGES).sort((a, b) => Number(a[0]) - Number(b[0])).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Select aria-label="Ward" value={f.ward} onChange={set('ward')}><option value="">All wards</option>{wards.data?.features.map((w) => <option key={w.properties!.id} value={w.properties!.id}>{w.properties!.name}</option>)}</Select>
        <Button variant={near ? 'primary' : 'secondary'} aria-pressed={near} onClick={goNear}><LocateFixed aria-hidden />Near me</Button>
      </div>
      {points.isError && <ErrorNote error={points.error} retry={() => points.refetch()} />}
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="relative h-[62dvh] min-h-96 overflow-hidden rounded-xl border">
          <LeafletMap className="size-full" label="Map of civic reports" points={view === 'pins' ? points.data : []} heat={view === 'heat' ? heat.data : null} wards={wards.data} focus={focus} onOpen={(id) => router.push(`${detailBase}/${id}`)} />
          <div className="absolute right-3 top-3 z-[500] flex rounded-lg border bg-surface p-1" role="group" aria-label="Map view">
            {(['pins', 'heat'] as const).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={cn('h-9 rounded-md px-3 font-semibold', view === v && 'bg-brand text-brand-ink')}>{v === 'pins' ? 'Reports' : 'Density'}</button>)}
          </div>
        </div>
        <div className="max-h-[62dvh] overflow-y-auto rounded-xl border bg-surface" tabIndex={0} role="region" aria-label="Matching reports">
          <p className="sticky top-0 border-b bg-surface px-4 py-3 font-semibold" aria-live="polite">{points.isPending ? 'Loading reports' : plural(points.data?.length ?? 0, 'report')}{near && ' within 1.5 km'}</p>
          <ul className="divide-y">
            {points.data?.slice(0, 60).map((p) => (
              <li key={p.id}><Link href={`${detailBase}/${p.id}`} className="grid gap-1.5 px-4 py-3 hover:bg-raised"><span className="font-semibold">{p.title}</span><span className="flex flex-wrap gap-1.5"><StatusBadge status={p.status} /><SeverityBadge severity={p.severity} /></span></Link></li>
            ))}
          </ul>
          {points.data?.length === 0 && <p className="p-4 text-muted">No reports match these filters.</p>}
        </div>
      </div>
      <p className="text-muted">Positions are rounded to about 110 metres. Ward shapes are samples, not official boundaries.</p>
    </div>
  );
}
