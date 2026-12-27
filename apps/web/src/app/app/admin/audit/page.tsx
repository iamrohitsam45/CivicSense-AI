'use client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorNote, Select, Skeleton } from '@/components/ui';
import { Pager } from '@/features/complaints/complaint-list';
import { apiFull, qs } from '@/lib/api';
import { when } from '@/lib/utils';

interface Entry { id: string; at: string; actor: string | null; actorRole: string; action: string; entity: string; entityId?: string; before?: unknown; after?: unknown; reason?: string }
const show = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
export default function Page() {
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const query = qs({ action, page, limit: 25 });
  const q = useQuery({ queryKey: ['audit', query], queryFn: () => apiFull<Entry[]>(`/admin/audit-logs${query}`), placeholderData: keepPreviousData });
  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl">Audit log</h1><Select className="w-auto" aria-label="Type of action" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}><option value="">Every action</option><option value="complaint.">Complaints</option><option value="auth.">Sign-in security</option><option value="user.">Accounts</option><option value="settings.">Settings</option><option value="sla.">Targets</option><option value="report.">Exports</option></Select></header>
      {q.isPending ? <Skeleton className="h-96" /> : q.isError ? <ErrorNote error={q.error} /> : !q.data.data.length ? <p className="text-muted">Nothing recorded for this filter.</p> : <>
        <div className="relative overflow-x-auto rounded-xl border bg-surface" tabIndex={0} role="region" aria-label="Audit entries"><table className="w-full min-w-[820px]"><thead className="text-left text-muted"><tr>{['When', 'Who', 'Action', 'Change', 'Reason'].map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead><tbody>{q.data.data.map((a) => <tr key={a.id} className="border-t align-top"><td className="whitespace-nowrap px-4 py-3 text-muted">{when(a.at)}</td><td className="px-4 py-3">{a.actor ?? 'System'}</td><td className="px-4 py-3 font-semibold">{a.action}</td><td className="max-w-md break-words px-4 py-3">{[show(a.before), show(a.after)].filter(Boolean).join(' to ')}</td><td className="px-4 py-3">{a.reason}</td></tr>)}</tbody></table></div>
        <Pager page={page} pages={q.data.meta?.totalPages ?? 1} onPage={setPage} /></>}
    </div>
  );
}
