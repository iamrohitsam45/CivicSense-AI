'use client';
import { CATEGORY_LABELS, type Category, SEVERITIES, type Severity } from '@civicsense/shared-types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button, Card, ErrorNote, Field, Input, Skeleton, Textarea } from '@/components/ui';
import { api } from '@/lib/api';

interface Settings { flags: Record<string, boolean>; aiConfidenceThreshold: number; aiDailyCostLimitUsd: number; reopenWindowDays: number }
interface Sla { category: Category; hours: Record<Severity, number> }
interface Dept { id: string; name: string; description: string }
const FLAGS: Record<string, [string, string]> = {
  ai_image_analysis: ['AI drafting', 'Drafts reports from photos, voice and text.'], civic_assistant: ['Civic assistant', 'The question-and-answer chat.'],
  public_map: ['Public map', 'Map and density view for everyone.'], predictive_analytics: ['Predictions', 'Experimental forecasts on Insights.'],
};
export default function Page() {
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/admin/settings') });
  const sla = useQuery({ queryKey: ['sla'], queryFn: () => api<Sla[]>('/admin/sla') });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => api<Dept[]>('/public/departments') });
  const error = settings.error ?? sla.error ?? depts.error;
  if (error) return <ErrorNote error={error} />;
  return (
    <div className="grid gap-6"><h1 className="text-3xl">Settings</h1>
      {settings.data ? <Platform s={settings.data} /> : <Skeleton className="h-64" />}
      {sla.data ? <Targets rows={sla.data} /> : <Skeleton className="h-64" />}
      {depts.data && <Departments rows={depts.data} />}
      <Wards />
    </div>
  );
}
function useSave() {
  const qc = useQueryClient();
  return async (key: string, run: () => Promise<unknown>, done: string) => {
    try { await run(); toast.success(done); await qc.invalidateQueries({ queryKey: [key] }); } catch (e) { toast.error((e as Error).message); }
  };
}
function Platform({ s }: { s: Settings }) {
  const save = useSave();
  const [n, setN] = useState({ aiConfidenceThreshold: s.aiConfidenceThreshold, aiDailyCostLimitUsd: s.aiDailyCostLimitUsd, reopenWindowDays: s.reopenWindowDays });
  const num = (k: keyof typeof n) => (e: React.ChangeEvent<HTMLInputElement>) => setN({ ...n, [k]: Number(e.target.value) });
  return (
    <Card><h2 className="mb-4 text-xl">Features and limits</h2>
      <ul className="grid gap-3 sm:grid-cols-2">{Object.entries(FLAGS).map(([k, [l, d]]) => <li key={k}><label className="flex gap-3"><input type="checkbox" role="switch" className="mt-1 size-5 accent-[var(--brand)]" checked={s.flags[k] ?? false} onChange={(e) => void save('settings', () => api('/admin/settings', { method: 'PATCH', json: { flags: { [k]: e.target.checked } } }), `${l} turned ${e.target.checked ? 'on' : 'off'}`)} /><span><strong>{l}</strong><br /><span className="text-muted">{d}</span></span></label></li>)}</ul>
      <form className="mt-6 grid items-end gap-4 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); void save('settings', () => api('/admin/settings', { method: 'PATCH', json: n }), 'Limits saved'); }}>
        <Field label="Review below confidence">{(a) => <Input {...a} type="number" min={0} max={1} step={0.05} value={n.aiConfidenceThreshold} onChange={num('aiConfidenceThreshold')} />}</Field>
        <Field label="Daily AI budget (USD)">{(a) => <Input {...a} type="number" min={0} step={0.5} value={n.aiDailyCostLimitUsd} onChange={num('aiDailyCostLimitUsd')} />}</Field>
        <Field label="Reopen window (days)">{(a) => <Input {...a} type="number" min={1} max={365} value={n.reopenWindowDays} onChange={num('reopenWindowDays')} />}</Field>
        <Button type="submit">Save limits</Button>
      </form></Card>
  );
}
function Targets({ rows }: { rows: Sla[] }) {
  const save = useSave();
  const [edit, setEdit] = useState<Record<string, Record<Severity, number>>>({});
  return (
    <Card><h2 className="mb-1 text-xl">Resolution targets, in hours</h2><p className="mb-4 text-muted">Changes apply to new and reclassified complaints.</p>
      <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Resolution targets"><table className="w-full min-w-[680px]"><thead className="text-left text-muted"><tr><th scope="col">Category</th>{SEVERITIES.map((s) => <th key={s} scope="col">{s[0] + s.slice(1).toLowerCase()}</th>)}<th scope="col"><span className="sr-only">Save</span></th></tr></thead>
        <tbody>{rows.map((r) => { const v = edit[r.category] ?? r.hours; return <tr key={r.category} className="border-t"><th scope="row" className="py-2 text-left font-semibold">{CATEGORY_LABELS[r.category]}</th>{SEVERITIES.map((s) => <td key={s} className="py-2 pr-2"><Input className="w-24" type="number" min={1} aria-label={`${CATEGORY_LABELS[r.category]}, ${s.toLowerCase()}`} value={v[s]} onChange={(e) => setEdit({ ...edit, [r.category]: { ...v, [s]: Number(e.target.value) } })} /></td>)}<td><Button size="sm" variant="secondary" disabled={!edit[r.category]} aria-label={`Save ${CATEGORY_LABELS[r.category]} targets`} onClick={() => void save('sla', () => api(`/admin/sla/${r.category}`, { method: 'PUT', json: { hours: v } }), 'Targets saved').then(() => setEdit(({ [r.category]: _, ...rest }) => rest))}>Save</Button></td></tr>; })}</tbody></table></div></Card>
  );
}
function Departments({ rows }: { rows: Dept[] }) {
  const save = useSave();
  return <Card><h2 className="mb-4 text-xl">Departments</h2><ul className="grid gap-3 md:grid-cols-2">{rows.map((d) => <li key={d.id}><form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const name = String(new FormData(e.currentTarget).get('name')); void save('departments', () => api(`/admin/departments/${d.id}`, { method: 'PATCH', json: { name } }), 'Department renamed'); }}><Input name="name" aria-label={`Name of ${d.name}`} defaultValue={d.name} minLength={2} required /><Button type="submit" variant="secondary">Rename</Button></form></li>)}</ul></Card>;
}
function Wards() {
  const save = useSave();
  const [v, setV] = useState({ number: '', name: '', json: '' });
  return (
    <Card><h2 className="mb-1 text-xl">Ward boundary</h2><p className="mb-4 max-w-prose text-muted">Paste a GeoJSON Polygon to add a ward, or reuse a number to replace a sample shape. Complaints inside it are re-mapped.</p>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); let boundary: unknown; try { boundary = JSON.parse(v.json); } catch { return void toast.error('That is not valid JSON. Paste only the Polygon geometry.'); } void save('wards', () => api('/admin/wards', { method: 'PUT', json: { number: Number(v.number), name: v.name, boundary } }), 'Ward saved'); }}>
        <div className="grid gap-4 sm:grid-cols-[140px_1fr]"><Field label="Number">{(a) => <Input {...a} type="number" min={1} required value={v.number} onChange={(e) => setV({ ...v, number: e.target.value })} />}</Field><Field label="Name">{(a) => <Input {...a} required minLength={2} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />}</Field></div>
        <Field label="Polygon">{(a) => <Textarea {...a} required value={v.json} placeholder='{"type":"Polygon","coordinates":[[[77.5,12.9],[77.6,12.9],[77.6,13.0],[77.5,12.9]]]}' onChange={(e) => setV({ ...v, json: e.target.value })} />}</Field><Button type="submit" className="justify-self-start">Save ward</Button>
      </form></Card>
  );
}
