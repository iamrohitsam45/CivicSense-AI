import { CATEGORY_LABELS, type ComplaintSummaryDto } from '@civicsense/shared-types';
import { ImageOff, ThumbsUp } from 'lucide-react';
import Link from 'next/link';
import { SeverityBadge, SlaBadge, StatusBadge } from '@/components/badges';
import { ago, plural } from '@/lib/utils';

export function ComplaintCard({ c, base = '/app/complaints' }: { c: ComplaintSummaryDto; base?: string }) {
  return (
    <Link href={`${base}/${c.id}`} className="grid grid-cols-[96px_1fr] gap-4 rounded-xl border bg-surface p-3 hover:bg-raised">
      {c.photo ? (
        // Signed, short-lived URLs cannot go through the Next image optimiser.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.photo.url} alt="" className="size-24 rounded-lg object-cover" loading="lazy" />
      ) : <span className="grid size-24 place-items-center rounded-lg bg-raised text-muted"><ImageOff className="size-6" aria-hidden /></span>}
      <span className="grid content-start gap-1.5">
        <span className="text-lg font-semibold leading-tight">{c.title}</span>
        <span className="text-muted">{CATEGORY_LABELS[c.category]}{c.ward && `, ${c.ward.name}`}</span>
        <span className="flex flex-wrap gap-1.5"><StatusBadge status={c.status} /><SeverityBadge severity={c.severity} /><SlaBadge state={c.slaState} /></span>
        <span className="flex flex-wrap items-center gap-x-4 text-[0.95rem] text-muted">
          <span className="tabular">{c.ticket}</span><span>{ago(c.createdAt)}</span>
          {c.supportCount > 0 && <span className="flex items-center gap-1"><ThumbsUp className="size-4" aria-hidden />{plural(c.supportCount, 'supporter')}</span>}
          {c.distanceMeters !== undefined && <span>{c.distanceMeters} m away</span>}
        </span>
      </span>
    </Link>
  );
}
