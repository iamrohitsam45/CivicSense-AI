'use client';
import { CATEGORY_LABELS, type Category, type Severity } from '@civicsense/shared-types';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Card, ErrorNote, Skeleton } from '@/components/ui';
import { Bars } from '@/features/admin/charts';
import { api } from '@/lib/api';
import { duration } from '@/lib/utils';

interface Insights {
  repeatLocations: { category: Category; lat: number; lng: number; count: number; open: number; ward: string | null }[];
  predictions: null | {
    notice: string;
    resolutionTime: { model: string; evaluation: null | { method: string; trainSize: number; testSize: number; maeHours: number; baselineMaeHours: number; baseline: string }; items: { complaintId: string; ticket: string; title: string; category: Category; severity: Severity; expectedHours: number | null; samples: number }[] };
    volume: null | { method: string; forecast: number[]; evaluation: { method: string; candidates: { name: string; mae: number }[] } };
  };
}
interface AiStats { requests: number; cacheHits: number; failures: number; invalidOutputs: number; estimatedCostUsd: number; avgConfidence: number | null; avgLatencyMs: number | null; overrideRatePct: number | null; reviewedReports: number }

export default function Page() {
  const q = useQuery({ queryKey: ['analytics'], queryFn: () => api<Insights>('/admin/analytics') });
  const ai = useQuery({ queryKey: ['ai-performance'], queryFn: () => api<AiStats>('/admin/ai-performance') });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  const { repeatLocations, predictions: p } = q.data;
  const ev = p?.resolutionTime.evaluation;
  const tomorrow = (i: number) => new Date(Date.now() + i * 86_400_000).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' });
  return (
    <div className="grid gap-6">
      <h1 className="text-3xl">Insights</h1>
      {p ? <p role="note" className="rounded-xl border border-warn p-4"><strong>Experimental.</strong> {p.notice}</p> : <p className="text-muted">Predictions are turned off in Settings.</p>}
      <div className="grid gap-5 lg:grid-cols-2">
        {p?.volume && (new Set(p.volume.forecast).size === 1 ? (
          <Card><h2 className="mb-2 text-xl">Expected new reports, next 7 days</h2><p className="text-3xl font-semibold">About {p.volume.forecast[0]} a day</p><p className="mt-2 text-muted">Method: {p.volume.method.toLowerCase()}, which had the lowest error of {p.volume.evaluation.candidates.length} simple methods. It cannot predict which days are busier. Average miss: {p.volume.evaluation.candidates[0]!.mae} reports a day.</p></Card>
        ) : <Bars title="Expected new reports, next 7 days" unit="Reports" rows={p.volume.forecast.map((v, i) => ({ label: tomorrow(i), value: v }))} note={`Method: ${p.volume.method.toLowerCase()}, which had the lowest error of ${p.volume.evaluation.candidates.length} simple methods. Average miss: ${p.volume.evaluation.candidates[0]!.mae} reports a day.`} />)}
        <Card><h2 className="mb-3 text-xl">Places with repeat problems</h2>{repeatLocations.length ? <ul className="divide-y">{repeatLocations.map((r) => <li key={`${r.lat}${r.lng}${r.category}`} className="flex items-center justify-between gap-3 py-2.5"><span><strong>{CATEGORY_LABELS[r.category]}</strong><br /><span className="text-muted">{r.ward ?? 'No ward'}, near {r.lat}, {r.lng}</span></span><span className="text-right"><strong>{r.count} reports</strong><br /><span className="text-muted">{r.open} open</span></span></li>)}</ul> : <p className="text-muted">No place has three or more reports of one kind.</p>}<p className="mt-2 text-muted">Three or more of one category within about 110 m in 180 days.</p></Card>
      </div>
      {p && <Card><h2 className="mb-1 text-xl">Expected time to fix, oldest open complaints</h2>
        <p className="mb-3 text-muted">{p.resolutionTime.model}. {ev ? `Typical miss ${duration(ev.maeHours)}, against ${duration(ev.baselineMaeHours)} for the ${ev.baseline.toLowerCase()}. Tested on the ${ev.testSize} most recent of ${ev.trainSize + ev.testSize} fixes.` : 'Not enough history to test it.'}{ev && ev.maeHours >= ev.baselineMaeHours && ' It does not beat the simple baseline, so do not rely on it.'}</p>
        <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Expected time to fix"><table className="w-full min-w-[560px]"><thead className="text-left text-muted"><tr><th scope="col" className="pb-2">Complaint</th><th scope="col" className="pb-2">Category</th><th scope="col" className="pb-2">Severity</th><th scope="col" className="pb-2 text-right">Expected</th></tr></thead><tbody>{p.resolutionTime.items.slice(0, 10).map((x) => <tr key={x.complaintId} className="border-t"><td className="py-2.5"><Link className="font-semibold underline" href={`/app/complaints/${x.complaintId}`}>{x.ticket}</Link></td><td>{CATEGORY_LABELS[x.category]}</td><td>{x.severity.toLowerCase()}</td><td className="text-right">{duration(x.expectedHours)}</td></tr>)}</tbody></table></div></Card>}
      <Card><h2 className="mb-3 text-xl">AI performance, last 30 days</h2>
        {ai.data ? <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">{([['Model calls', ai.data.requests], ['Served from cache', ai.data.cacheHits], ['Failed calls', ai.data.failures], ['Rejected by schema', ai.data.invalidOutputs], ['Average confidence', ai.data.avgConfidence === null ? 'No data' : `${Math.round(ai.data.avgConfidence * 100)}%`], ['Average job time', ai.data.avgLatencyMs === null ? 'No data' : `${ai.data.avgLatencyMs} ms`], ['Changed by people', ai.data.overrideRatePct === null ? 'No data' : `${ai.data.overrideRatePct}% of ${ai.data.reviewedReports}`], ['Estimated cost', `$${ai.data.estimatedCostUsd}`]] as const).map(([k, v]) => <div key={k}><dt className="text-muted">{k}</dt><dd className="text-xl font-semibold">{v}</dd></div>)}</dl> : ai.isError ? <ErrorNote error={ai.error} /> : <Skeleton className="h-24" />}
      </Card>
    </div>
  );
}
