'use client';
import { type ReactNode, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card } from '@/components/ui';

type Cell = string | number;
/** Every chart ships with its numbers, so nothing depends on colour or on being able to hover. */
export function Figure({ title, note, head, rows, children }: { title: string; note?: string; head: string[]; rows: Cell[][]; children: ReactNode }) {
  const [table, setTable] = useState(false);
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3"><h2 className="text-xl">{title}</h2><button type="button" className="shrink-0 py-1 font-semibold underline" aria-pressed={table} onClick={() => setTable(!table)}>{table ? 'Show chart' : 'Show table'}</button></div>
      {table ? (
        <div className="max-h-80 overflow-auto" tabIndex={0} role="region" aria-label={`${title}, table`}><table className="w-full tabular"><thead><tr>{head.map((h, i) => <th key={h} scope="col" className={i ? 'py-1 text-right' : 'py-1 text-left'}>{h}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={String(r[0])} className="border-t">{r.map((c, i) => <td key={i} className={i ? 'py-1 text-right' : 'py-1'}>{c}</td>)}</tr>)}</tbody></table></div>
      ) : children}
      {note && <p className="text-muted">{note}</p>}
    </Card>
  );
}
const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export function Trend({ data }: { data: { date: string; created: number; resolved: number }[] }) {
  return (
    <Figure title="New and fixed per day" head={['Day', 'New', 'Fixed']} rows={data.map((d) => [day(d.date), d.created, d.resolved])}>
      <div className="flex gap-5" aria-hidden>{[['--series-1', 'New'], ['--series-2', 'Fixed']].map(([c, l]) => <span key={l} className="flex items-center gap-2"><i className="h-0.5 w-5" style={{ background: `var(${c})` }} />{l}</span>)}</div>
      <div className="min-h-64 flex-1" role="img" aria-label={`Line chart. ${data.reduce((s, d) => s + d.created, 0)} new and ${data.reduce((s, d) => s + d.resolved, 0)} fixed in ${data.length} days.`}>
        <ResponsiveContainer width="100%" height="100%" minHeight={256}>
          <LineChart data={data} margin={{ top: 8, right: 8, left: -22, bottom: 0 }} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="date" tickFormatter={day} tick={{ fill: 'var(--muted)', fontSize: 14 }} tickLine={false} axisLine={{ stroke: 'var(--line)' }} minTickGap={34} />
            <YAxis allowDecimals={false} tick={{ fill: 'var(--muted)', fontSize: 14 }} tickLine={false} axisLine={false} />
            <Tooltip labelFormatter={(l) => day(String(l))} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, color: 'var(--ink)' }} itemStyle={{ color: 'var(--ink)' }} cursor={{ stroke: 'var(--muted)' }} />
            <Line type="linear" dataKey="created" name="New" stroke="var(--series-1)" strokeWidth={2} dot={false} activeDot={{ r: 5 }} isAnimationActive={false} />
            <Line type="linear" dataKey="resolved" name="Fixed" stroke="var(--series-2)" strokeWidth={2} dot={false} activeDot={{ r: 5 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Figure>
  );
}

/** Horizontal bars in plain HTML: long category names stay readable and values sit at the bar end. */
export function Bars({ title, unit, rows, note }: { title: string; unit: string; rows: { label: string; value: number; extra?: number }[]; note?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Figure title={title} note={note} head={['', unit]} rows={rows.map((r) => [r.label, r.value])}>
      <ul className="grid gap-2.5">
        {rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[minmax(0,12.5rem)_1fr] items-center gap-3" title={`${r.label}: ${r.value} ${unit.toLowerCase()}`}>
            <span className="truncate">{r.label}</span>
            <span className="flex items-center gap-2"><i className="h-4 rounded-r" style={{ width: `calc((100% - 3rem) * ${r.value / max})`, minWidth: r.value ? 3 : 0, background: 'var(--series-1)' }} /><span className="tabular">{r.value}</span></span>
          </li>
        ))}
      </ul>
    </Figure>
  );
}
