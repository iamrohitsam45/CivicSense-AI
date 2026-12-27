'use client';
import { STATUS_LABELS, STATUSES } from '@civicsense/shared-types';
import Link from 'next/link';
import { useState } from 'react';
import { Button, Empty, Select } from '@/components/ui';
import { ComplaintList } from '@/features/complaints/complaint-list';

export default function Page() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl">Your activity</h1><Select aria-label="Status" className="w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Every status</option>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}</Select></div>
      <ComplaintList params={{ scope: 'mine', status, limit: 10 }} page={page} onPage={setPage} empty={<Empty title={status ? 'No reports with this status' : 'No reports yet'} action={<Button asChild><Link href="/app/report">Report an issue</Link></Button>} />} />
    </div>
  );
}
