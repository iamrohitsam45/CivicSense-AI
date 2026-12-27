'use client';
import { CATEGORY_LABELS, type DashboardDto } from '@civicsense/shared-types';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { DemoBadge, StatusBadge } from '@/components/badges';
import { Card, ErrorNote, Select, Skeleton } from '@/components/ui';
import { Bars, Trend } from '@/features/admin/charts';
import { LeafletMap } from '@/features/map';
import type { HeatCell } from '@/features/map/leaflet-map';
import { api } from '@/lib/api';
import { ago, cn, duration } from '@/lib/utils';

export default function Dashboard() {
  const [days, setDays] = useState(30);
  const router = useRouter();
  const q = useQuery({ queryKey: ['dashboard', days], queryFn: () => api<DashboardDto>(`/admin/dashboard?days=${days}`), placeholderData: keepPreviousData, refetchInterval: 60_000 });
  const heat = useQuery({ queryKey: ['heat', 'admin'], queryFn: () => api<HeatCell[]>('/map/heatmap?resolved=false') });
  const wards = useQuery({ queryKey: ['wards'], queryFn: () => api<GeoJSON.FeatureCollection>('/map/wards'), staleTime: Infinity });
  if (q.isPending) return <div className="grid gap-4" aria-busy="true"><Skeleton className="h-28" /><Skeleton className="h-80" /></div>;
  if (q.isError) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  const d = q.data;
  const t = d.totals;
  const act: [string, number, string, string][] = [
    ['Waiting for review', t.awaitingReview, '/app/admin/queue?status=SUBMITTED,REOPENED', ''],
    ['Past their target', t.slaBreached, '/app/admin/queue?slaState=BREACHED', 'text-critical'],
    ['Critical and open', t.critical, '/app/admin/queue?severity=CRITICAL', 'text-serious'],
  ];
  const facts: [string, string][] = [
    ['All complaints', t.total.toLocaleString('en-IN')], ['Open', String(t.open)], ['Resolved', String(t.resolved)], ['Average first response', duration(t.avgFirstResponseHours)],
    ['Average time to fix', duration(t.avgResolutionHours)], ['Fixed within target', t.slaCompliancePct === null ? 'No data' : `${t.slaCompliancePct}%`],
    ['Citizen rating', t.satisfaction === null ? 'No ratings' : `${t.satisfaction} of 5 (${t.feedbackCount})`],
  ];
  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3"><h1 className="text-3xl">Dashboard</h1>{d.demoShare > 0 && <span className="flex items-center gap-2"><DemoBadge />{Math.round(d.demoShare * 100)}% of complaints</span>}</div>
        <Select aria-label="Trend period" className="w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></Select>
      </header>

      <section aria-label="Needs action" className="grid gap-3 sm:grid-cols-3">
        {act.map(([l, n, href, tone]) => <Link key={l} href={href} className="group flex items-end justify-between rounded-xl border bg-surface p-5 hover:bg-raised"><span><span className={cn('block text-5xl font-bold leading-none', n > 0 && tone)}>{n}</span>{" "}<span className="mt-2 block text-lg">{l}</span></span><ArrowUpRight className="size-6 text-muted" aria-hidden /></Link>)}
      </section>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y py-5 sm:grid-cols-4 xl:grid-cols-7">{facts.map(([k, v]) => <div key={k}><dt className="text-muted">{k}</dt><dd className="text-xl font-semibold">{v}</dd></div>)}</dl>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]"><Trend data={d.trend} /><Bars title="Complaints by category" unit="Complaints" rows={d.byCategory.map((c) => ({ label: CATEGORY_LABELS[c.category], value: c.count }))} /></div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card className="flex flex-col"><h2 className="mb-3 text-xl">Where open complaints cluster</h2><div className="min-h-80 flex-1 overflow-hidden rounded-lg"><LeafletMap className="size-full" label="Density of open complaints" heat={heat.data} wards={wards.data} zoom={11} /></div></Card>
        <Card><h2 className="mb-3 text-xl">Recommended escalations</h2>
          {d.recommendations.length ? <ul className="divide-y">{d.recommendations.slice(0, 5).map((r) => <li key={r.complaintId}><Link href={`/app/complaints/${r.complaintId}`} className="block py-2.5 hover:underline"><strong>{r.ticket}</strong> <span className={r.level === 'ESCALATE' ? 'font-semibold text-serious' : 'text-muted'}>{r.level === 'ESCALATE' ? 'Escalate' : 'Watch'}</span><span className="block text-muted">{r.reason}</span></Link></li>)}</ul> : <p className="text-muted">Nothing to escalate. The check runs every five minutes.</p>}
        </Card>
      </div>

      <Card><h2 className="mb-3 text-xl">Department performance</h2>
        <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Department performance"><table className="w-full min-w-[640px] tabular"><thead><tr className="text-muted">{['Department', 'Open', 'Resolved', 'Past target', 'Average time to fix'].map((h, i) => <th key={h} scope="col" className={cn('pb-2 font-semibold', i ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
          <tbody>{d.departments.map((x) => <tr key={x.id} className="border-t"><th scope="row" className="py-2.5 text-left font-semibold">{x.name}</th><td className="text-right">{x.open}</td><td className="text-right">{x.resolved}</td><td className={cn('text-right', x.breached > 0 && 'font-semibold text-critical')}>{x.breached}</td><td className="text-right">{duration(x.avgResolutionHours)}</td></tr>)}</tbody></table></div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-3">
        <Bars title="Open by ward" unit="Open" rows={[...d.wards].sort((a, b) => b.open - a.open).slice(0, 8).map((w) => ({ label: w.name.replace(' (sample)', ''), value: w.open }))} />
        <Bars title="Worker load" unit="Active tasks" rows={d.workers.slice(0, 8).map((w) => ({ label: w.name, value: w.active }))} />
        <Card><h2 className="mb-3 text-xl">Recent activity</h2><ul className="grid gap-2.5">{d.recentActivity.slice(0, 8).map((a, i) => <li key={i} className="flex flex-wrap items-center gap-2"><button type="button" className="font-semibold underline" onClick={() => router.push(`/app/complaints/${a.complaintId}`)}>{a.ticket}</button><StatusBadge status={a.to} /><span className="text-muted">{ago(a.at)}</span></li>)}</ul></Card>
      </div>
    </div>
  );
}
