'use client';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Empty, ErrorNote, Skeleton } from '@/components/ui';
import { markRead, useNotifications } from '@/features/shell/app-shell';
import { api } from '@/lib/api';
import { ago, cn } from '@/lib/utils';

export default function Page() {
  const q = useNotifications();
  const qc = useQueryClient();
  const router = useRouter();
  const refresh = () => qc.invalidateQueries({ queryKey: ['notifications'] });
  const open = (id: string, read: boolean, complaint?: string) => {
    if (!read) void markRead(id).then(refresh, () => undefined);
    if (complaint) router.push(`/app/complaints/${complaint}`);
  };
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-5 flex items-center justify-between"><h1 className="text-3xl">Notifications</h1><Button variant="secondary" disabled={!q.data?.meta?.unread} onClick={() => api('/notifications/read-all', { method: 'PATCH' }).then(refresh, (e: Error) => toast.error(e.message))}>Mark all read</Button></div>
      {q.isPending ? <Skeleton className="h-64" /> : q.isError ? <ErrorNote error={q.error} retry={() => q.refetch()} /> : !q.data.data.length ? <Empty title="No notifications yet">Updates about your reports and tasks appear here.</Empty> : (
        <ul className="divide-y rounded-xl border bg-surface">{q.data.data.map((n) => (
          <li key={n.id}><button type="button" className="grid w-full grid-cols-[12px_1fr] gap-3 px-4 py-3 text-left hover:bg-raised" onClick={() => open(n.id, n.read, n.complaintId)}><i className={cn('mt-2 size-2.5 rounded-full', !n.read && 'bg-[var(--series-1)]')} /><span>{!n.read && <span className="sr-only">Unread. </span>}<strong>{n.title}</strong><span className="block">{n.body}</span><span className="text-muted">{ago(n.createdAt)}</span></span></button></li>
        ))}</ul>
      )}
    </div>
  );
}
