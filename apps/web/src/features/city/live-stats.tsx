'use client';
import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui';
import { api } from '@/lib/api';

export function LiveStats() {
  const q = useQuery({ queryKey: ['public-stats'], queryFn: () => api<{ reports: number; resolved: number; wards: number; citizens: number; demoReports: number }>('/public/stats') });
  if (q.isPending) return <Skeleton className="h-28" />;
  if (q.isError) return <p className="text-muted">Live figures are unavailable right now.</p>;
  const d = q.data;
  const pct = d.reports ? Math.round((100 * d.resolved) / d.reports) : 0;
  const n = (x: number) => x.toLocaleString('en-IN');
  return (
    <div>
      <p className="max-w-4xl text-3xl font-semibold leading-snug sm:text-4xl">
        {n(d.reports)} reports from {n(d.citizens)} accounts across {n(d.wards)} wards. {n(d.resolved)} have been fixed, which is {pct}%.
      </p>
      <div className="mt-6 flex h-3 max-w-4xl gap-0.5 overflow-hidden rounded" role="img" aria-label={`${pct}% fixed`}>
        <div className="bg-[var(--series-2)]" style={{ width: `${pct}%` }} /><div className="flex-1 bg-[var(--series-1)]" />
      </div>
      {d.demoReports > 0 && <p className="mt-3 text-muted">{d.demoReports === d.reports ? 'All' : n(d.demoReports)} of these reports are synthetic demo data.</p>}
    </div>
  );
}
