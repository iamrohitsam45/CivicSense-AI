'use client';
import { useMemo, useState } from 'react';
import { Empty } from '@/components/ui';
import { ComplaintList, useComplaints } from '@/features/complaints/complaint-list';
import { LeafletMap } from '@/features/map';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';

const TABS = [['To do', 'ASSIGNED,IN_PROGRESS'], ['Being checked', 'RESOLUTION_SUBMITTED'], ['Finished', 'RESOLVED,CLOSED']] as const;
export default function Tasks() {
  const [tab, setTab] = useState(0);
  const [page, setPage] = useState(1);
  const router = useRouter();
  const todo = useComplaints({ scope: 'assigned', status: TABS[0][1], limit: 100 });
  const points = useMemo(() => (todo.data?.data ?? []).map((c) => ({ ...c, resolved: false, lat: c.location.lat, lng: c.location.lng })), [todo.data]);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1.2fr_1fr]">
      <div>
        <h1 className="text-3xl">Your tasks</h1>
        <div className="my-4 flex gap-2" role="group" aria-label="Task state">{TABS.map(([l], i) => <button key={l} type="button" aria-pressed={tab === i} onClick={() => { setTab(i); setPage(1); }} className={cn('h-11 rounded-lg border px-4 font-semibold', tab === i ? 'border-brand bg-brand text-brand-ink' : 'bg-surface')}>{l}</button>)}</div>
        <ComplaintList params={{ scope: 'assigned', status: TABS[tab]![1], sort: 'sla', limit: 10 }} page={page} onPage={setPage} empty={<Empty title="Nothing here">{tab === 0 ? 'New assignments appear here as soon as an administrator sends them.' : undefined}</Empty>} />
      </div>
      <div className="h-[60dvh] overflow-hidden rounded-xl border lg:sticky lg:top-20"><LeafletMap className="size-full" label="Your task locations" points={points} onOpen={(id) => router.push(`/app/complaints/${id}`)} /></div>
    </div>
  );
}
