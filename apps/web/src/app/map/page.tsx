import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui';
import { CityMap } from '@/features/map/city-map';
import { Logo, ThemeToggle } from '@/features/shell/theme-toggle';

export const metadata: Metadata = { title: 'City map' };
export default function Page() {
  return (
    <div className="mx-auto max-w-7xl px-5 py-4">
      <header className="mb-6 flex items-center justify-between"><Link href="/"><Logo /></Link><div className="flex gap-1"><ThemeToggle /><Button asChild><Link href="/app/report">Report an issue</Link></Button></div></header>
      <main><h1 className="mb-5 text-3xl">City map</h1><CityMap detailBase="/reports" /></main>
    </div>
  );
}
