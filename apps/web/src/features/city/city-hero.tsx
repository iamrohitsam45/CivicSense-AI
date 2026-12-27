'use client';
import type { MapPointDto } from '@civicsense/shared-types';
import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { api } from '@/lib/api';
import { plural } from '@/lib/utils';
import { CityFlat } from './city-flat';
import { wardCounts } from './geometry';

const City3D = dynamic(() => import('./city-3d'), { ssr: false });

function canRender3D(): boolean {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData || (nav.deviceMemory ?? 8) < 4 || navigator.hardwareConcurrency < 2) return false;
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return Boolean(gl);
}
let decided: boolean | null = null;
const subscribe = (cb: () => void) => {
  const m = matchMedia('(prefers-reduced-motion: reduce)');
  const f = () => { decided = null; cb(); };
  m.addEventListener('change', f);
  return () => m.removeEventListener('change', f);
};

export function CityHero() {
  const points = useQuery({ queryKey: ['map', 'landing'], queryFn: () => api<MapPointDto[]>('/map/complaints?limit=400') });
  const in3d = useSyncExternalStore(subscribe, () => (decided ??= canRender3D()), () => false);
  const [active, setActive] = useState<number | null>(null);
  const data = useMemo(() => points.data ?? [], [points.data]);
  const counts = useMemo(() => wardCounts(data), [data]);
  const ward = active === null ? null : counts[active];
  return (
    <figure className="relative size-full">
      <div className="size-full [mask-image:linear-gradient(90deg,transparent,#000_9%,#000_91%,transparent)]">{in3d ? <City3D points={data} active={active} onPick={setActive} /> : <CityFlat points={data} />}</div>
      <figcaption className="absolute inset-x-4 bottom-4 mx-auto flex max-w-md flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border border-white/15 bg-[#0a1330]/70 px-4 py-3 text-[#eef3ff] backdrop-blur-md">
        <p className="min-w-full font-semibold">
          {ward ? `${ward.name}: ${ward.open} open, ${ward.fixed} fixed` : points.isError ? 'Live reports are unavailable right now' : `Every beacon is a report. ${plural(data.length, 'report')} shown.`}
        </p>
        {([['#7eb0ff', 'Open'], ['#ff5f7e', 'Critical'], ['#2ee6a0', 'Fixed']] as const).map(([c, l]) => (
          <span key={l} className="flex items-center gap-2"><i className="h-4 w-1 rounded" style={{ background: c }} />{l}</span>
        ))}
      </figcaption>
    </figure>
  );
}
