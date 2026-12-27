'use client';
import type { ComplaintSummaryDto } from '@civicsense/shared-types';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Button, ErrorNote, Skeleton } from '@/components/ui';
import { apiFull, qs } from '@/lib/api';
import { ComplaintCard } from './complaint-card';

export function useComplaints(params: Record<string, string | number | undefined>, enabled = true) {
  const query = qs(params);
  return useQuery({ queryKey: ['complaints', query], queryFn: () => apiFull<ComplaintSummaryDto[]>(`/complaints${query}`), placeholderData: keepPreviousData, enabled });
}
export function ComplaintList({ params, empty, page, onPage }: { params: Record<string, string | number | undefined>; empty: ReactNode; page?: number; onPage?: (n: number) => void }) {
  const q = useComplaints({ ...params, page });
  if (q.isPending) return <div className="grid gap-3" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-32" />)}</div>;
  if (q.isError) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  if (!q.data.data.length) return empty;
  const pages = q.data.meta?.totalPages ?? 1;
  return (
    <>
      <ul className="grid gap-3">{q.data.data.map((c) => <li key={c.id}><ComplaintCard c={c} /></li>)}</ul>
      {onPage && pages > 1 && <Pager page={page ?? 1} pages={pages} onPage={onPage} />}
    </>
  );
}
export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (n: number) => void }) {
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-center gap-4"><Button variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button><span className="tabular">Page {page} of {pages}</span><Button variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button></nav>
  );
}
