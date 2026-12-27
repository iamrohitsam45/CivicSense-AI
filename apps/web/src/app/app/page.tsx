'use client';
import { CATEGORY_LABELS, type NotificationDto } from '@civicsense/shared-types';
import { useQuery } from '@tanstack/react-query';
import { LocateFixed, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { StatusBadge } from '@/components/badges';
import { Button, Card, Empty, ErrorNote, Skeleton } from '@/components/ui';
import { AssistantPanel } from '@/features/assistant/assistant-panel';
import { ComplaintList, useComplaints } from '@/features/complaints/complaint-list';
import { useNotifications } from '@/features/shell/app-shell';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { locate } from '@/lib/geolocate';
import { ago } from '@/lib/utils';

const OPEN = 'SUBMITTED,UNDER_REVIEW,VERIFIED,ASSIGNED,IN_PROGRESS,RESOLUTION_SUBMITTED,RESOLVED,REOPENED,ESCALATED,DRAFT';
export default function Home() {
  const user = useAuth((s) => s.user)!;
  const stats = useQuery({ queryKey: ['complaints', 'stats'], queryFn: () => api<{ reported: number; resolved: number; open: number; supportGiven: number; supportReceived: number }>('/users/me/stats') });
  const s = stats.data;
  const news = useNotifications().data?.data.slice(0, 4) ?? [];
  return (
    <div className="grid gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-3xl">Hello, {user.name.split(' ')[0]}</h1>
          {s ? <p className="mt-1 text-lg text-muted">{s.reported === 0 ? 'You have not reported anything yet.' : `You have reported ${s.reported}, ${s.resolved} of them fixed. You supported ${s.supportGiven} other${s.supportGiven === 1 ? '' : 's'}, and ${s.supportReceived} supported yours.`}</p> : <Skeleton className="mt-2 h-6 w-80" />}
        </div>
        <Button asChild size="lg"><Link href="/app/report"><Plus aria-hidden />Report an issue</Link></Button>
      </header>
      <div className="grid items-start gap-8 lg:grid-cols-[1.5fr_1fr]">
        <section aria-labelledby="active"><div className="mb-3 flex items-baseline justify-between"><h2 id="active" className="text-2xl">Active reports</h2><Link href="/app/complaints" className="font-semibold underline">All activity</Link></div>
          <ComplaintList params={{ scope: 'mine', status: OPEN, limit: 4 }} empty={<Empty title="Nothing open" action={<Button asChild><Link href="/app/report">Report an issue</Link></Button>}>When you report something, you can follow it here.</Empty>} />
        </section>
        <div className="grid gap-8">
          <Nearby />
          <section aria-labelledby="news"><h2 id="news" className="mb-3 text-2xl">Latest updates</h2>
            {news.length ? <Card className="p-0"><ul className="divide-y">{news.map((n: NotificationDto) => <li key={n.id}><Link className="block px-4 py-3 hover:bg-raised" href={n.complaintId ? `/app/complaints/${n.complaintId}` : '/app/notifications'}><strong>{n.title}</strong><br /><span className="text-muted">{ago(n.createdAt)}</span></Link></li>)}</ul></Card> : <p className="text-muted">No updates yet.</p>}
          </section>
          <section aria-labelledby="ask"><h2 id="ask" className="mb-3 text-2xl">Ask the assistant</h2><AssistantPanel compact /></section>
        </div>
      </div>
    </div>
  );
}

function Nearby() {
  const [at, setAt] = useState<{ lat: number; lng: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const q = useComplaints({ scope: 'public', lat: at?.lat, lng: at?.lng, radius: 2000, limit: 5, status: 'SUBMITTED,UNDER_REVIEW,VERIFIED,ASSIGNED,IN_PROGRESS' }, Boolean(at));
  return (
    <section aria-labelledby="near"><h2 id="near" className="mb-3 text-2xl">Near you</h2>
      {!at ? <Card><p className="text-muted">See open reports within 2 km. Your location is used for this search and not stored.</p><Button variant="secondary" className="mt-3" onClick={() => locate().then(setAt, (e: Error) => setError(e.message))}><LocateFixed aria-hidden />Use my location</Button>{error && <p role="alert" className="mt-2">{error} <Link className="font-semibold underline" href="/app/map">Open the map</Link></p>}</Card>
        : q.isError ? <ErrorNote error={q.error} /> : q.isPending ? <Skeleton className="h-32" /> : q.data.data.length === 0 ? <p className="text-muted">No open reports within 2 km.</p>
          : <Card className="p-0"><ul className="divide-y">{q.data.data.map((c) => <li key={c.id}><Link href={`/app/complaints/${c.id}`} className="grid gap-1 px-4 py-3 hover:bg-raised"><strong>{c.title}</strong><span className="flex flex-wrap items-center gap-2 text-muted"><StatusBadge status={c.status} />{CATEGORY_LABELS[c.category]}, {c.distanceMeters} m</span></Link></li>)}</ul></Card>}
    </section>
  );
}
