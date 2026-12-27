'use client';
import { type AiAnalysisResult, type AnalysisJobDto, CATEGORIES, CATEGORY_LABELS, type ComplaintDetailDto, type DuplicateCandidateDto, type Language, type PhotoDto, type RoutingSuggestionDto, SEVERITIES } from '@civicsense/shared-types';
import { createComplaintSchema } from '@civicsense/validation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ImagePlus, LocateFixed, Mic, MicOff, Sparkles, ThumbsUp } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { SimulatedBadge, StatusBadge } from '@/components/badges';
import { Button, Card, Field, Input, Select, Textarea } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { locate } from '@/lib/geolocate';
import { cn } from '@/lib/utils';
import { LeafletMap } from '../map';
import { useDictation } from './use-dictation';

interface Draft { result: AiAnalysisResult; routing?: RoutingSuggestionDto; duplicates: DuplicateCandidateDto[]; simulated: boolean; notice?: string; analysisId?: string; photo?: PhotoDto }
type Step = 'describe' | 'place' | 'check';
const STEPS: [Step, string][] = [['describe', 'What is wrong'], ['place', 'Where it is'], ['check', 'Check and send']];

export function ReportFlow() {
  const [step, setStep] = useState<Step>('describe');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [spoken, setSpoken] = useState(false);
  const [lang, setLang] = useState<Language | null>(null);
  const saved = useAuth((s) => s.user?.language);
  const language = lang ?? saved ?? 'en';
  const [place, setPlace] = useState<{ lat: number; lng: number } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const go = (s: Step) => { moved.current = true; setStep(s); };
  useEffect(() => { if (moved.current) heading.current?.focus(); }, [step]);

  const analyze = async () => {
    if (!place) return;
    setBusy(true);
    try {
      if (file) {
        const form = new FormData();
        form.set('image', file);
        if (text.trim()) form.set('hint', text.trim());
        form.set('language', language);
        form.set('lat', String(place.lat));
        form.set('lng', String(place.lng));
        let job = await api<AnalysisJobDto>('/ai/analyze-image', { form });
        const until = Date.now() + 60_000;
        while (job.status === 'QUEUED' || job.status === 'PROCESSING') {
          if (Date.now() > until) throw new Error('The analysis is taking too long. Try again, or continue without the photo.');
          await new Promise((r) => setTimeout(r, 700));
          job = await api<AnalysisJobDto>(`/ai/jobs/${job.id}`);
        }
        if (!job.result) throw new Error(job.error ?? 'The analysis failed. Try again.');
        setDraft({ result: job.result, routing: job.routing, duplicates: job.duplicates ?? [], simulated: job.simulated, notice: job.notice, analysisId: job.id, photo: job.photo });
      } else {
        const r = await api<{ result: AiAnalysisResult; simulated: boolean; notice?: string }>('/ai/analyze-text', { json: { text: text.trim(), language } });
        const duplicates = await api<DuplicateCandidateDto[]>('/ai/detect-duplicates', { json: { ...place, category: r.result.category, text: text.trim() } });
        setDraft({ ...r, duplicates });
      }
      go('check');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const index = STEPS.findIndex(([s]) => s === step);
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-3xl">Report an issue</h1>
      <ol className="mt-4 grid grid-cols-3 gap-2">
        {STEPS.map(([s, label], i) => <li key={s} aria-current={s === step ? 'step' : undefined} className={cn('border-t-4 pt-2', i <= index ? 'border-brand font-semibold' : 'text-muted')}>{i + 1}. {label}</li>)}
      </ol>
      <h2 ref={heading} tabIndex={-1} className="mt-8 text-2xl outline-none">{STEPS[index]![1]}</h2>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.18 }} className="mt-4">
          {step === 'describe' && <Describe {...{ file, setFile, text, setText, language, setLang, setSpoken }} onNext={() => go('place')} />}
          {step === 'place' && <Place {...{ place, setPlace, busy }} onBack={() => go('describe')} onNext={analyze} />}
          {step === 'check' && draft && place && <Check draft={draft} place={place} channel={spoken ? 'VOICE' : 'WEB'} onBack={() => go('place')} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function Describe({ file, setFile, text, setText, language, setLang, setSpoken, onNext }: { file: File | null; setFile: (f: File | null) => void; text: string; setText: (f: (t: string) => string) => void; language: Language; setLang: (l: Language) => void; setSpoken: (b: boolean) => void; onNext: () => void }) {
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const mic = useDictation(language, (t) => { setSpoken(true); setText((s) => `${s} ${t}`.trim()); });
  const ready = Boolean(file) || text.trim().length >= 5;
  return (
    <div className="grid gap-6">
      <label className="relative grid min-h-52 cursor-pointer place-items-center overflow-hidden rounded-xl border-2 border-dashed bg-surface focus-within:border-brand hover:bg-raised">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview ? <img src={preview} alt="Selected photo" className="max-h-80 w-full object-contain" /> : <span className="grid justify-items-center gap-2 p-6 text-center"><ImagePlus className="size-9 text-muted" aria-hidden /><span className="text-lg font-semibold">Take or choose a photo</span><span className="text-muted">JPEG, PNG or WebP, up to 8 MB. Avoid faces and number plates.</span></span>}
        <input type="file" aria-label="Photo of the issue" accept="image/jpeg,image/png,image/webp" className="absolute inset-0 cursor-pointer opacity-0" onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && f.size > 8 * 1024 * 1024) return void toast.error('That photo is larger than 8 MB. Choose a smaller one.');
          if (f) setFile(f);
        }} />
      </label>
      {file && <Button variant="secondary" size="sm" className="justify-self-start" onClick={() => setFile(null)}>Remove photo</Button>}
      <Field label="Describe it" hint={file ? 'Optional, but it helps the draft.' : 'A sentence is enough if you have no photo.'}>
        {(a) => <Textarea {...a} lang={language} maxLength={2000} placeholder="Deep pothole near the bus stop, bikes swerve around it" value={text} onChange={(e) => { const v = e.target.value; setText(() => v); }} />}
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant={mic.listening ? 'danger' : 'secondary'} aria-pressed={mic.listening} onClick={mic.toggle}>{mic.listening ? <MicOff aria-hidden /> : <Mic aria-hidden />}{mic.listening ? 'Stop listening' : 'Speak instead'}</Button>
        <Select aria-label="Language" className="w-auto" value={language} onChange={(e) => setLang(e.target.value as Language)}><option value="en">English</option><option value="kn">ಕನ್ನಡ</option><option value="hi">हिन्दी</option></Select>
        <p role="status" className="text-muted">{mic.error ?? (mic.listening ? 'Listening' : '')}</p>
      </div>
      <Button size="lg" disabled={!ready} onClick={onNext}>Choose the location</Button>
    </div>
  );
}

function Place({ place, setPlace, busy, onBack, onNext }: { place: { lat: number; lng: number } | null; setPlace: (p: { lat: number; lng: number }) => void; busy: boolean; onBack: () => void; onNext: () => void }) {
  const [focus, setFocus] = useState<{ lat: number; lng: number } | null>(place);
  const [note, setNote] = useState('Tap the map, or use your current location.');
  const [finding, setFinding] = useState(false);
  const wards = useQuery({ queryKey: ['wards'], queryFn: () => api<GeoJSON.FeatureCollection>('/map/wards'), staleTime: Infinity });
  const find = async () => {
    setFinding(true);
    try {
      const p = await locate();
      setPlace(p);
      setFocus(p);
      setNote(`Found you to within ${Math.round(p.accuracy)} m. Drag the pin to adjust.`);
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setFinding(false);
    }
  };
  const nudge = (k: 'lat' | 'lng') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = Number(e.target.value);
    if (e.target.value && Number.isFinite(v) && Math.abs(v) <= (k === 'lat' ? 90 : 180)) setPlace({ lat: place?.lat ?? 12.975, lng: place?.lng ?? 77.605, [k]: v });
  };
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3"><Button variant="secondary" busy={finding} onClick={find}><LocateFixed aria-hidden />Use my location</Button><p role="status" className="text-muted">{note}</p></div>
      <div className="h-[46dvh] min-h-72 overflow-hidden rounded-xl border"><LeafletMap className="size-full" label="Choose the location of the issue" picked={place} onPick={setPlace} focus={focus} wards={wards.data} /></div>
      <details><summary className="cursor-pointer font-semibold">Enter coordinates instead</summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label="Latitude">{(a) => <Input {...a} type="number" step="any" value={place?.lat ?? ''} onChange={nudge('lat')} />}</Field>
          <Field label="Longitude">{(a) => <Input {...a} type="number" step="any" value={place?.lng ?? ''} onChange={nudge('lng')} />}</Field>
        </div>
      </details>
      <div className="flex gap-3"><Button variant="secondary" size="lg" onClick={onBack}>Back</Button><Button size="lg" className="flex-1" disabled={!place} busy={busy} onClick={onNext}><Sparkles aria-hidden />{busy ? 'Drafting your report' : 'Draft my report'}</Button></div>
    </div>
  );
}

const formSchema = createComplaintSchema.pick({ title: true, description: true, category: true, severity: true, address: true, photosPublic: true });
type Form = z.input<typeof formSchema>;
function Check({ draft, place, channel, onBack }: { draft: Draft; place: { lat: number; lng: number }; channel: 'WEB' | 'VOICE'; onBack: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  const { register, handleSubmit, formState, watch } = useForm<Form>({
    resolver: zodResolver(formSchema) as never,
    defaultValues: { title: draft.result.title, description: draft.result.description, category: draft.result.category, severity: draft.result.severity, address: '', photosPublic: false },
  });
  const e = formState.errors;
  const send = (asDraft: boolean) => handleSubmit(async (v) => {
    try {
      const c = await api<ComplaintDetailDto>('/complaints', { json: { ...v, address: v.address || undefined, lat: place.lat, lng: place.lng, photoIds: draft.photo ? [draft.photo.id] : [], analysisId: draft.analysisId, channel, asDraft, clientRequestId: requestId.current } });
      void qc.invalidateQueries({ queryKey: ['complaints'] });
      toast.success(asDraft ? `Draft saved as ${c.ticket}` : `Sent. Your ticket is ${c.ticket}`);
      router.push(`/app/complaints/${c.id}`);
    } catch (err) {
      toast.error((err as Error).message);
    }
  })();
  const support = async (id: string) => {
    try {
      await api(`/complaints/${id}/support`, { method: 'POST' });
      toast.success('Your support was added');
      router.push(`/app/complaints/${id}`);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };
  const other = watch('category') === 'OTHER';
  return (
    <div className="grid gap-6">
      {draft.duplicates.length > 0 && (
        <Card className="border-warn">
          <h3 className="text-xl">Is it one of these?</h3>
          <p className="text-muted">Supporting an existing report is faster than filing a second one.</p>
          <ul className="mt-3 divide-y">
            {draft.duplicates.map((d) => (
              <li key={d.complaint.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-48 flex-1"><p className="font-semibold">{d.complaint.title}</p><p className="flex flex-wrap items-center gap-2 text-muted"><StatusBadge status={d.complaint.status} />about {d.distanceMeters} m away, {Math.round(d.score * 100)}% match</p></div>
                <Button size="sm" variant="secondary" onClick={() => support(d.complaint.id)}><ThumbsUp aria-hidden />Support this one</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {draft.simulated ? <SimulatedBadge /> : <span className="font-semibold">AI draft</span>}
        <p>{Math.round(draft.result.confidence * 100)}% confident. {draft.notice}</p>
      </div>
      <form className="grid gap-5" onSubmit={(ev) => { ev.preventDefault(); void send(false); }} noValidate>
        <Field label="Title" error={e.title?.message}>{(a) => <Input {...a} {...register('title')} />}</Field>
        <Field label="Description" error={e.description?.message}>{(a) => <Textarea {...a} {...register('description')} />}</Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Category" error={e.category?.message} hint={other ? 'Pick a category if one fits.' : undefined}>{(a) => <Select {...a} {...register('category')}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</Select>}</Field>
          <Field label="Severity" error={e.severity?.message}>{(a) => <Select {...a} {...register('severity')}>{SEVERITIES.map((s) => <option key={s} value={s}>{s[0] + s.slice(1).toLowerCase()}</option>)}</Select>}</Field>
        </div>
        <Field label="Landmark (optional)" hint="Seen only by you and the people handling the report." error={e.address?.message}>{(a) => <Input {...a} {...register('address')} />}</Field>
        {draft.photo && (
          <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-5 accent-[var(--brand)]" {...register('photosPublic')} /><span><span className="font-semibold">Show my photo publicly</span><br /><span className="text-muted">Only after an administrator verifies the report. Off by default.</span></span></label>
        )}
        {draft.routing && <p className="text-muted">Suggested priority: {draft.routing.priority.toLowerCase()}. {draft.routing.ward ? `Ward: ${draft.routing.ward.name}.` : 'This place is outside the configured wards.'}</p>}
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" size="lg" onClick={onBack}>Back</Button>
          <Button variant="secondary" size="lg" disabled={formState.isSubmitting} onClick={() => void send(true)}>Save draft</Button>
          <Button type="submit" size="lg" className="flex-1" busy={formState.isSubmitting}>Send report</Button>
        </div>
      </form>
    </div>
  );
}
