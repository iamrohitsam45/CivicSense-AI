'use client';
import { CATEGORIES, CATEGORY_LABELS, SEVERITIES, STATUS_LABELS, STATUSES } from '@civicsense/shared-types';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { toast } from 'sonner';
import { SeverityBadge, SlaBadge, StatusBadge } from '@/components/badges';
import { Button, Empty, ErrorNote, Input, Select, Skeleton } from '@/components/ui';
import { Pager, useComplaints } from '@/features/complaints/complaint-list';
import { api, download, qs } from '@/lib/api';
import { ago } from '@/lib/utils';

const KEYS = ['status', 'category', 'severity', 'ward', 'department', 'slaState', 'q', 'sort'] as const;
/** Filters live in the URL, so a view can be bookmarked or shared with a colleague. */
function Queue() {
  const params = useSearchParams();
  const router = useRouter();
  const f = Object.fromEntries(KEYS.map((k) => [k, params.get(k) ?? ''])) as Record<(typeof KEYS)[number], string>;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [text, setText] = useState(f.q);
  const set = (patch: Record<string, string | number>) => router.replace(`/app/admin/queue${qs({ ...f, page: undefined, ...patch })}`, { scroll: false });
  const q = useComplaints({ ...f, page, limit: 20 });
  const wards = useQuery({ queryKey: ['wards'], queryFn: () => api<GeoJSON.FeatureCollection>('/map/wards'), staleTime: Infinity });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => api<{ id: string; name: string }[]>('/public/departments'), staleTime: Infinity });
  const known = !f.status || (STATUSES as readonly string[]).includes(f.status);
  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl">Complaints</h1><Button variant="secondary" onClick={() => download(`/admin/reports/complaints.csv${qs(f)}`, 'complaints.csv').then(() => toast.success('Report downloaded'), (e: Error) => toast.error(e.message))}><Download aria-hidden />Download CSV</Button></header>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8" role="group" aria-label="Filters">
        <form className="col-span-2" onSubmit={(e) => { e.preventDefault(); set({ q: text }); }}><Input type="search" aria-label="Search title, description or ticket" placeholder="Search, then press Enter" value={text} onChange={(e) => setText(e.target.value)} /></form>
        <Select aria-label="Status" value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">Every status</option>{!known && <option value={f.status}>Waiting for review</option>}{STATUSES.filter((s) => s !== 'DRAFT').map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}</Select>
        <Select aria-label="Category" value={f.category} onChange={(e) => set({ category: e.target.value })}><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</Select>
        <Select aria-label="Severity" value={f.severity} onChange={(e) => set({ severity: e.target.value })}><option value="">Any severity</option>{SEVERITIES.map((s) => <option key={s} value={s}>{s[0] + s.slice(1).toLowerCase()}</option>)}</Select>
        <Select aria-label="Ward" value={f.ward} onChange={(e) => set({ ward: e.target.value })}><option value="">All wards</option>{wards.data?.features.map((w) => <option key={w.properties!.id} value={w.properties!.id}>{w.properties!.name}</option>)}</Select>
        <Select aria-label="Department" value={f.department} onChange={(e) => set({ department: e.target.value })}><option value="">All departments</option>{depts.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
        <Select aria-label="Target" value={f.slaState} onChange={(e) => set({ slaState: e.target.value })}><option value="">Any target state</option><option value="BREACHED">Overdue</option><option value="AT_RISK">Due soon</option></Select>
      </div>
      <div className="flex items-center justify-between gap-3"><p aria-live="polite" className="text-muted">{q.data ? `${q.data.meta?.total ?? 0} complaints` : 'Loading'}</p><Select aria-label="Sort by" className="w-auto" value={f.sort} onChange={(e) => set({ sort: e.target.value })}><option value="">Newest first</option><option value="oldest">Oldest first</option><option value="severity">Most severe</option><option value="sla">Target soonest</option><option value="support">Most supported</option></Select></div>
      {q.isPending ? <Skeleton className="h-96" /> : q.isError ? <ErrorNote error={q.error} retry={() => q.refetch()} /> : !q.data.data.length ? <Empty title="No complaints match" action={<Button variant="secondary" onClick={() => { setText(''); router.replace('/app/admin/queue'); }}>Clear filters</Button>} /> : (
        <>
          <div className="relative overflow-x-auto rounded-xl border bg-surface" tabIndex={0} role="region" aria-label="Complaints table"><table className="w-full min-w-[860px]"><thead className="text-left text-muted"><tr>{['Complaint', 'Status', 'Severity', 'Ward and department', 'Target', 'Age'].map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody>{q.data.data.map((c) => (
              <tr key={c.id} className="border-t align-top hover:bg-raised">
                <td className="max-w-80 px-4 py-3"><Link className="font-semibold hover:underline" href={`/app/complaints/${c.id}`}>{c.title}</Link><br /><span className="text-muted tabular">{c.ticket}, {CATEGORY_LABELS[c.category].toLowerCase()}</span></td>
                <td className="px-4 py-3"><StatusBadge status={c.status} /></td><td className="px-4 py-3"><SeverityBadge severity={c.severity} /></td>
                <td className="px-4 py-3">{c.ward?.name ?? 'No ward'}<br /><span className="text-muted">{c.department?.name}</span></td><td className="px-4 py-3">{c.slaState === 'ON_TRACK' ? 'On track' : <SlaBadge state={c.slaState} />}</td><td className="px-4 py-3 text-muted">{ago(c.createdAt)}</td>
              </tr>))}</tbody></table></div>
          <Pager page={page} pages={q.data.meta?.totalPages ?? 1} onPage={(n) => set({ page: n })} />
        </>
      )}
    </div>
  );
}
export default function Page() {
  return <Suspense><Queue /></Suspense>;
}
