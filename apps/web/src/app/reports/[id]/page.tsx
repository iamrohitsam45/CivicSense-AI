import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui';
import { ComplaintDetail } from '@/features/complaints/complaint-detail';
import { Logo, ThemeToggle } from '@/features/shell/theme-toggle';

export const metadata: Metadata = { title: 'Report' };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto max-w-6xl px-5 py-4">
      <header className="mb-6 flex items-center justify-between"><Link href="/"><Logo /></Link><div className="flex gap-1"><ThemeToggle /><Button asChild variant="secondary"><Link href="/map">City map</Link></Button></div></header>
      <main><ComplaintDetail id={(await params).id} /></main>
    </div>
  );
}
