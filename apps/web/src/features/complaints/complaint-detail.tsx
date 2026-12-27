'use client';
import { CATEGORIES, CATEGORY_LABELS, type ComplaintDetailDto, type ComplaintStatus, type DuplicateCandidateDto, type PhotoDto, SEVERITIES, STATUS_LABELS } from '@civicsense/shared-types';
import { requiresNote } from '@civicsense/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Star, ThumbsUp } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { DemoBadge, SeverityBadge, SimulatedBadge, SlaBadge, StatusBadge } from '@/components/badges';
import { Button, Card, Dialog, ErrorNote, Field, Input, Select, Skeleton, Textarea } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useComplaintRoom } from '@/lib/live';
import { cn, plural, when } from '@/lib/utils';
import { LeafletMap } from '../map';
import { PhotoInput } from './photo-input';

const VERB: Partial<Record<ComplaintStatus, string>> = {
  SUBMITTED: 'Send report', UNDER_REVIEW: 'Start review', VERIFIED: 'Verify', REJECTED: 'Reject', ESCALATED: 'Escalate', IN_PROGRESS: 'Start work', RESOLVED: 'Confirm resolved', CLOSED: 'Close', REOPENED: 'Reopen',
};
const verb = (from: ComplaintStatus, to: ComplaintStatus) => (from === 'RESOLUTION_SUBMITTED' && to === 'IN_PROGRESS' ? 'Send back' : ['REJECTED', 'DUPLICATE'].includes(from) && to === 'UNDER_REVIEW' ? 'Restore' : (VERB[to] ?? STATUS_LABELS[to]));
const person = (role: string) => ({ CITIZEN: 'Citizen', ADMIN: 'Administrator', SUPER_ADMIN: 'Administrator', FIELD_WORKER: 'Field worker' })[role] ?? 'System';

const Photos = ({ items, label }: { items: PhotoDto[]; label: string }) => (
  <div className="flex flex-wrap gap-3">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {items.map((p, i) => <a key={p.id} href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={`${label} ${i + 1}`} width={p.width} height={p.height} className="h-44 w-auto rounded-lg object-cover" /></a>)}
  </div>
);
const Section = ({ title, children }: { title: string; children: ReactNode }) => <Card><h2 className="mb-3 text-xl">{title}</h2>{children}</Card>;

export function ComplaintDetail({ id }: { id: string }) {
  const user = useAuth((s) => s.user);
  const status = useAuth((s) => s.status);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['complaint', id], queryFn: () => api<ComplaintDetailDto>(`/complaints/${id}`), enabled: status !== 'loading' });
  useComplaintRoom(id);
  const act = useMutation({
    mutationFn: ({ path, json, method = 'POST' }: { path: string; json?: unknown; method?: string; done: string }) => api<unknown>(`/complaints/${id}${path}`, { json: json ?? {}, method }),
    onSuccess: (_r, v) => {
      toast.success(v.done);
      for (const k of ['complaints', 'dashboard', 'notifications']) void qc.invalidateQueries({ queryKey: [k] });
      return qc.invalidateQueries({ queryKey: ['complaint', id] });
    },
    onError: (e) => {
      toast.error(e.message);
      void qc.invalidateQueries({ queryKey: ['complaint', id] });
    },
  });
  const [ask, setAsk] = useState<ComplaintStatus | null>(null);
  const [panel, setPanel] = useState<'assign' | 'resolve' | 'override' | 'merge' | null>(null);
  if (q.isPending) return <div className="grid gap-4" aria-busy="true"><Skeleton className="h-12 w-2/3" /><Skeleton className="h-72" /></div>;
  if (q.isError) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  const c = q.data;
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';
  const move = (to: ComplaintStatus, note?: string) => act.mutate({ path: '/status', method: 'PATCH', json: { status: to, note }, done: `Now ${STATUS_LABELS[to].toLowerCase()}` }, { onSuccess: () => setAsk(null) });
  const step = (to: ComplaintStatus) => (requiresNote(c.status, to) ? setAsk(to) : move(to));
  const canMerge = isAdmin && ['SUBMITTED', 'UNDER_REVIEW', 'VERIFIED'].includes(c.status);
  const canOverride = isAdmin && !['DRAFT', 'CLOSED', 'REJECTED', 'DUPLICATE'].includes(c.status);
  const canSupport = user?.role === 'CITIZEN' && !c.viewer.isOwner && !['RESOLVED', 'CLOSED', 'REJECTED', 'DUPLICATE', 'DRAFT'].includes(c.status);
  const negative = (s: ComplaintStatus) => ['REJECTED', 'ESCALATED', 'REOPENED'].includes(s) || (c.status === 'RESOLUTION_SUBMITTED' && s === 'IN_PROGRESS');

  return (
    <article className="grid gap-5">
      <header>
        <p className="text-muted tabular">{c.ticket}, reported {when(c.createdAt)}</p>
        <h1 className="mt-1 text-3xl">{c.title}</h1>
        <div className="mt-3 flex flex-wrap gap-2"><StatusBadge status={c.status} /><SeverityBadge severity={c.severity} /><SlaBadge state={c.slaState} />{c.isDemo && <DemoBadge />}</div>
        {c.duplicateOf && <p className="mt-3">Linked to <Link className="font-semibold underline" href={`/app/complaints/${c.duplicateOf.id}`}>{c.duplicateOf.ticket}</Link>.</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {c.viewer.canSubmitResolution && <Button onClick={() => setPanel('resolve')}>Submit finished work</Button>}
          {c.viewer.canAssign && <Button onClick={() => setPanel('assign')}>{c.status === 'ASSIGNED' || c.status === 'IN_PROGRESS' ? 'Reassign' : 'Assign worker'}</Button>}
          {c.viewer.allowedTransitions.map((to, i) => <Button key={to} variant={negative(to) || (i > 0 && !negative(to)) ? 'secondary' : 'primary'} disabled={act.isPending} onClick={() => step(to)}>{verb(c.status, to)}</Button>)}
          {canOverride && <Button variant="secondary" onClick={() => setPanel('override')}>Change classification</Button>}
          {canMerge && <Button variant="secondary" onClick={() => setPanel('merge')}>Link as duplicate</Button>}
          {canSupport && <Button variant={c.viewer.hasSupported ? 'primary' : 'secondary'} aria-pressed={c.viewer.hasSupported} disabled={act.isPending} onClick={() => act.mutate({ path: '/support', done: c.viewer.hasSupported ? 'Support removed' : 'Support added' })}><ThumbsUp aria-hidden />{c.viewer.hasSupported ? 'Supported' : 'Support'}</Button>}
        </div>
      </header>

      {c.escalationRecommendation && <div role="note" className="rounded-xl border border-serious p-4"><strong>{c.escalationRecommendation.level === 'ESCALATE' ? 'Escalation recommended.' : 'Keep an eye on this.'}</strong> {c.escalationRecommendation.reason}.</div>}
      {c.viewer.canGiveFeedback && <Rate onSend={(rating, comment) => act.mutate({ path: '/feedback', json: { rating, comment: comment || undefined }, done: 'Thanks for rating the work' })} busy={act.isPending} />}

      <div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="grid gap-5">
          <Section title="Report">
            <p className="max-w-prose whitespace-pre-wrap">{c.description}</p>
            {c.photos.length > 0 && <div className="mt-4"><Photos items={c.photos} label="Photo of the issue" /></div>}
            <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
              <dt className="text-muted">Category</dt><dd>{CATEGORY_LABELS[c.category]}</dd>
              <dt className="text-muted">Department</dt><dd>{c.department?.name ?? 'Not set'}</dd>
              <dt className="text-muted">Ward</dt><dd>{c.ward?.name ?? 'Outside configured wards'}</dd>
              {c.slaDueAt && <><dt className="text-muted">Target</dt><dd>{when(c.slaDueAt)}</dd></>}
              <dt className="text-muted">Support</dt><dd>{plural(c.supportCount, 'person', 'people')}</dd>
              {c.reporter && <><dt className="text-muted">Reporter</dt><dd>{c.reporter.name}</dd></>}
              {c.feedback && <><dt className="text-muted">Rating</dt><dd>{c.feedback.rating} out of 5{c.feedback.comment && `: ${c.feedback.comment}`}</dd></>}
            </dl>
          </Section>

          {c.evidence.map((e) => (
            <Section key={e.id} title="Repair evidence">
              <p>{e.notes}</p><p className="text-muted">{e.submittedByName}, {when(e.createdAt)}</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {e.before.length > 0 && <div><h3 className="mb-2">Before</h3><Photos items={e.before} label="Before" /></div>}
                <div><h3 className="mb-2">After</h3><Photos items={e.after} label="After" /></div>
              </div>
              {e.verification && (
                <div className="mt-4 rounded-lg bg-raised p-4">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">Automatic comparison: {e.verification.status === 'PENDING' ? 'running' : e.verification.outcome?.replaceAll('_', ' ').toLowerCase()}{e.verification.simulated && <SimulatedBadge />}</p>
                  {e.verification.summary && <p className="mt-1">{e.verification.summary}</p>}
                  {!!e.verification.inconsistencies?.length && <ul className="mt-2 list-disc pl-5">{e.verification.inconsistencies.map((x) => <li key={x}>{x}</li>)}</ul>}
                  <p className="mt-2 text-muted">This is advice. You decide whether the work is complete.</p>
                </div>
              )}
            </Section>
          ))}

          {(c.viewer.isOwner || isAdmin || user?.role === 'FIELD_WORKER') && user && c.status !== 'DRAFT' && <Conversation c={c} staff={user.role !== 'CITIZEN'} busy={act.isPending} onSend={(body, internal, done) => act.mutate({ path: '/comments', json: { body, internal }, done: internal ? 'Internal note added' : 'Comment added' }, { onSuccess: done })} />}
        </div>

        <div className="grid gap-5">
          <Section title="Timeline">
            <ol>
              {c.timeline.map((t, i) => (
                <li key={t.id} className="grid grid-cols-[14px_1fr] gap-3 pb-4 last:pb-0">
                  <span className="-mb-4 flex flex-col items-center"><i className={cn('mt-1.5 size-3.5 shrink-0 rounded-full', i === c.timeline.length - 1 ? 'bg-[var(--series-1)]' : 'border-2 border-[var(--series-1)]')} />{i < c.timeline.length - 1 && <i className="mt-1 w-0.5 flex-1 bg-line" />}</span>
                  <span><strong>{STATUS_LABELS[t.to]}</strong><br /><span className="text-muted">{t.actorName ?? person(t.actorRole)}, {when(t.at)}</span>{t.note && <span className="block">{t.note}</span>}</span>
                </li>
              ))}
            </ol>
          </Section>
          <Section title="Location">
            <div className="h-56 overflow-hidden rounded-lg"><LeafletMap className="size-full" label="Location of the report" center={[c.location.lat, c.location.lng]} zoom={c.location.approximate ? 14 : 16} picked={c.location} /></div>
            <p className="mt-3 flex gap-2"><MapPin className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />{c.location.approximate ? 'Approximate position, rounded to protect the reporter.' : (c.location.address ?? `${c.location.lat.toFixed(5)}, ${c.location.lng.toFixed(5)}`)}</p>
            {!c.location.approximate && <a className="mt-2 inline-block font-semibold underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${c.location.lat}&mlon=${c.location.lng}#map=18/${c.location.lat}/${c.location.lng}`}>Open in OpenStreetMap</a>}
          </Section>
          {c.ai && (
            <Section title="AI suggestion">
              <p className="mb-2 flex flex-wrap gap-2">{c.ai.simulated && <SimulatedBadge />}{c.ai.overridden && <span className="font-semibold text-warn">Changed by a person</span>}</p>
              <p>{CATEGORY_LABELS[c.ai.category]}, {c.ai.severity.toLowerCase()} severity, {Math.round(c.ai.confidence * 100)}% confident.</p>
            </Section>
          )}
          {!!c.assignments?.length && <Section title="Assignments"><ul className="grid gap-3">{c.assignments.map((a) => <li key={a.id}><strong>{a.worker.name}</strong>{a.active && ' (current)'}<br /><span className="text-muted">By {a.assignedByName}, {when(a.createdAt)}</span>{a.note && <span className="block">{a.note}</span>}</li>)}</ul></Section>}
        </div>
      </div>

      <NoteDialog open={ask !== null} title={ask ? verb(c.status, ask) : ''} busy={act.isPending} onClose={() => setAsk(null)} onSend={(note) => ask && move(ask, note)} />
      {panel === 'assign' && <AssignDialog current={c.assignments?.find((a) => a.active)?.worker.id} department={c.department?.name} busy={act.isPending} onClose={() => setPanel(null)} onSend={(json) => act.mutate({ path: '/assign', json, done: 'Worker assigned' }, { onSuccess: () => setPanel(null) })} />}
      {panel === 'resolve' && <ResolveDialog busy={act.isPending} onClose={() => setPanel(null)} onSend={(json) => act.mutate({ path: '/resolve', json, done: 'Work submitted for checking' }, { onSuccess: () => setPanel(null) })} />}
      {panel === 'override' && <OverrideDialog c={c} busy={act.isPending} onClose={() => setPanel(null)} onSend={(json) => act.mutate({ path: '/classification', method: 'PATCH', json, done: 'Classification changed' }, { onSuccess: () => setPanel(null) })} />}
      {panel === 'merge' && <MergeDialog id={id} busy={act.isPending} onClose={() => setPanel(null)} onSend={(targetId) => act.mutate({ path: '/merge', json: { targetId }, done: 'Linked as duplicate' }, { onSuccess: () => setPanel(null) })} />}
    </article>
  );
}

function Conversation({ c, staff, busy, onSend }: { c: ComplaintDetailDto; staff: boolean; busy: boolean; onSend: (body: string, internal: boolean, done: () => void) => void }) {
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  return (
    <Section title="Comments">
      {c.comments.length === 0 && <p className="text-muted">No comments yet.</p>}
      <ul className="grid gap-3">{c.comments.map((x) => <li key={x.id} className={cn('rounded-lg p-3', x.internal ? 'border border-dashed border-warn' : 'bg-raised')}><p className="text-muted"><strong className="text-ink">{x.authorName}</strong>, {when(x.createdAt)}{x.internal && ', internal note'}</p><p className="whitespace-pre-wrap">{x.body}</p></li>)}</ul>
      <form className="mt-4 grid gap-3" onSubmit={(e) => { e.preventDefault(); if (body.trim()) onSend(body, internal, () => setBody('')); }}>
        <Field label="Add a comment">{(a) => <Textarea {...a} className="min-h-20" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />}</Field>
        <div className="flex flex-wrap items-center gap-4"><Button type="submit" busy={busy} disabled={!body.trim()}>{internal ? 'Add internal note' : 'Add comment'}</Button>{staff && <label className="flex items-center gap-2"><input type="checkbox" className="size-5 accent-[var(--brand)]" checked={internal} onChange={(e) => setInternal(e.target.checked)} />Staff only</label>}</div>
      </form>
    </Section>
  );
}
function Rate({ onSend, busy }: { onSend: (n: number, c: string) => void; busy: boolean }) {
  const [n, setN] = useState(0);
  const [text, setText] = useState('');
  return (
    <Section title="How was the repair?">
      <fieldset className="flex gap-1"><legend className="sr-only">Rating out of 5</legend>
        {[1, 2, 3, 4, 5].map((i) => <label key={i} className="cursor-pointer rounded p-1 focus-within:outline-3 focus-within:outline-[var(--series-1)]"><input type="radio" name="rating" className="sr-only" checked={n === i} onChange={() => setN(i)} /><span className="sr-only">{i} out of 5</span><Star aria-hidden className={cn('size-8', i <= n ? 'fill-[#f59e0b] text-[#f59e0b]' : 'text-muted')} /></label>)}
      </fieldset>
      <div className="mt-3 grid gap-3"><Input aria-label="Comment (optional)" placeholder="Anything to add? (optional)" value={text} onChange={(e) => setText(e.target.value)} /><Button className="justify-self-start" disabled={!n} busy={busy} onClick={() => onSend(n, text)}>Send rating</Button></div>
    </Section>
  );
}
function NoteDialog({ open, title, busy, onClose, onSend }: { open: boolean; title: string; busy: boolean; onClose: () => void; onSend: (n: string) => void }) {
  const [note, setNote] = useState('');
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setNote(''); onClose(); } }} title={title} description="Explain why. The citizen can read this.">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (note.trim()) { onSend(note); setNote(''); } }}><Field label="Reason">{(a) => <Textarea {...a} required maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />}</Field><Button type="submit" busy={busy} disabled={!note.trim()}>{title}</Button></form>
    </Dialog>
  );
}
function AssignDialog({ current, department, busy, onClose, onSend }: { current?: string; department?: string; busy: boolean; onClose: () => void; onSend: (j: { workerId: string; note?: string }) => void }) {
  const q = useQuery({ queryKey: ['workers'], queryFn: () => api<{ id: string; name: string; active: number; department?: string }[]>('/admin/workers') });
  const [workerId, setWorker] = useState('');
  const [note, setNote] = useState('');
  const list = (q.data ?? []).filter((w) => w.id !== current).sort((a, b) => Number(b.department === department) - Number(a.department === department) || a.active - b.active);
  return (
    <Dialog open onOpenChange={onClose} title="Assign a field worker" description={department ? `${department} staff are listed first, least busy at the top.` : undefined}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); onSend({ workerId, note: note || undefined }); }}>
        {q.isError && <ErrorNote error={q.error} />}
        <Field label="Worker">{(a) => <Select {...a} required value={workerId} onChange={(e) => setWorker(e.target.value)}><option value="">{q.isPending ? 'Loading' : 'Choose a worker'}</option>{list.map((w) => <option key={w.id} value={w.id}>{w.name}, {w.department ?? 'no department'}, {w.active} active</option>)}</Select>}</Field>
        <Field label="Instructions (optional)">{(a) => <Textarea {...a} className="min-h-20" value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <Button type="submit" disabled={!workerId} busy={busy}>Assign worker</Button>
      </form>
    </Dialog>
  );
}
function ResolveDialog({ busy, onClose, onSend }: { busy: boolean; onClose: () => void; onSend: (j: object) => void }) {
  const [before, setBefore] = useState<PhotoDto[]>([]);
  const [after, setAfter] = useState<PhotoDto[]>([]);
  const [notes, setNotes] = useState('');
  return (
    <Dialog open onOpenChange={onClose} title="Submit finished work" description="An administrator checks this before the complaint is resolved.">
      <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); onSend({ notes, beforePhotoIds: before.map((p) => p.id), afterPhotoIds: after.map((p) => p.id) }); }}>
        <PhotoInput label="Before photos (optional)" photos={before} onChange={setBefore} />
        <PhotoInput label="After photos" photos={after} onChange={setAfter} />
        <Field label="What was done" hint="At least 10 characters.">{(a) => <Textarea {...a} required minLength={10} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
        <Button type="submit" busy={busy} disabled={!after.length || notes.trim().length < 10}>Submit finished work</Button>
      </form>
    </Dialog>
  );
}
function OverrideDialog({ c, busy, onClose, onSend }: { c: ComplaintDetailDto; busy: boolean; onClose: () => void; onSend: (j: object) => void }) {
  const [v, setV] = useState({ category: c.category, severity: c.severity, reason: '' });
  return (
    <Dialog open onOpenChange={onClose} title="Change classification" description="The old values, new values and your reason go into the audit log. The target is recalculated.">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); onSend(v); }}>
        <Field label="Category">{(a) => <Select {...a} value={v.category} onChange={(e) => setV({ ...v, category: e.target.value as typeof v.category })}>{CATEGORIES.map((x) => <option key={x} value={x}>{CATEGORY_LABELS[x]}</option>)}</Select>}</Field>
        <Field label="Severity">{(a) => <Select {...a} value={v.severity} onChange={(e) => setV({ ...v, severity: e.target.value as typeof v.severity })}>{SEVERITIES.map((x) => <option key={x} value={x}>{x[0] + x.slice(1).toLowerCase()}</option>)}</Select>}</Field>
        <Field label="Reason">{(a) => <Textarea {...a} required minLength={5} className="min-h-20" value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} />}</Field>
        <Button type="submit" busy={busy} disabled={v.reason.trim().length < 5}>Change classification</Button>
      </form>
    </Dialog>
  );
}
function MergeDialog({ id, busy, onClose, onSend }: { id: string; busy: boolean; onClose: () => void; onSend: (t: string) => void }) {
  const q = useQuery({ queryKey: ['duplicates', id], queryFn: () => api<DuplicateCandidateDto[]>(`/complaints/${id}/duplicates`) });
  return (
    <Dialog open onOpenChange={onClose} title="Link as duplicate" description="Choose the main report. This one is kept, and its reporter counts as a supporter.">
      {q.isPending ? <Skeleton className="h-24" /> : q.isError ? <ErrorNote error={q.error} /> : q.data.length === 0 ? <p>No similar reports within 250 metres.</p> : (
        <ul className="divide-y">{q.data.map((d) => <li key={d.complaint.id} className="grid gap-2 py-3"><p className="font-semibold">{d.complaint.ticket}: {d.complaint.title}</p><p className="flex flex-wrap items-center gap-2 text-muted"><StatusBadge status={d.complaint.status} />{d.distanceMeters} m away, {Math.round(d.score * 100)}% match</p><Button size="sm" variant="secondary" className="justify-self-start" busy={busy} onClick={() => onSend(d.complaint.id)}>Use as main report</Button></li>)}</ul>
      )}
    </Dialog>
  );
}
