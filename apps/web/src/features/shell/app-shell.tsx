'use client';
import type { NotificationDto, Role } from '@civicsense/shared-types';
import { useQuery } from '@tanstack/react-query';
import { Bell, Bot, ChartNoAxesCombined, ClipboardList, House, LayoutDashboard, ListChecks, type LucideIcon, Map as MapIcon, Plus, ScrollText, Settings, User, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { Skeleton } from '@/components/ui';
import { api, apiFull } from '@/lib/api';
import { homeFor, useAuth } from '@/lib/auth-store';
import { useLiveUpdates } from '@/lib/live';
import { cn } from '@/lib/utils';
import { Logo, ThemeToggle } from './theme-toggle';

type Item = [href: string, label: string, icon: LucideIcon];
const map: Item = ['/app/map', 'City map', MapIcon];
const chat: Item = ['/app/assistant', 'Assistant', Bot];
const admin: Item[] = [['/app/admin', 'Dashboard', LayoutDashboard], ['/app/admin/queue', 'Complaints', ClipboardList], ['/app/admin/insights', 'Insights', ChartNoAxesCombined], map];
const NAV: Record<Role, Item[]> = {
  CITIZEN: [['/app', 'Home', House], ['/app/report', 'Report', Plus], ['/app/complaints', 'Activity', ClipboardList], map, chat],
  FIELD_WORKER: [['/app/tasks', 'Tasks', ListChecks], map, chat],
  ADMIN: [...admin, chat],
  SUPER_ADMIN: [...admin, ['/app/admin/users', 'Users', Users], ['/app/admin/settings', 'Settings', Settings], ['/app/admin/audit', 'Audit log', ScrollText]],
};
const allowed = (path: string, role: Role) => {
  if (/^\/app\/admin\/(users|settings|audit)/.test(path)) return role === 'SUPER_ADMIN';
  if (path.startsWith('/app/admin')) return role === 'ADMIN' || role === 'SUPER_ADMIN';
  if (path.startsWith('/app/tasks')) return role === 'FIELD_WORKER';
  if (path === '/app' || path === '/app/report' || path === '/app/complaints') return role === 'CITIZEN';
  return true;
};

export const useNotifications = () => useQuery({ queryKey: ['notifications'], queryFn: () => apiFull<NotificationDto[]>('/notifications?limit=50') });
export const markRead = (id: string) => api(`/notifications/${id}/read`, { method: 'PATCH' });

/** Convenience only: the API checks every request again. */
export function AppShell({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const path = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (status === 'out') router.replace(`/login?next=${encodeURIComponent(path)}`);
    else if (user && !allowed(path, user.role)) router.replace(homeFor(user.role));
  }, [status, user, path, router]);
  if (status !== 'in' || !user || !allowed(path, user.role)) {
    return <div className="mx-auto grid max-w-5xl gap-4 p-6" aria-busy="true"><span className="sr-only">Loading</span><Skeleton className="h-10 w-52" /><Skeleton className="h-64" /></div>;
  }
  return <Frame role={user.role} name={user.name}>{children}</Frame>;
}

function Frame({ role, name, children }: { role: Role; name: string; children: ReactNode }) {
  useLiveUpdates();
  const path = usePathname();
  const unread = Number(useNotifications().data?.meta?.unread ?? 0);
  const items = NAV[role];
  const current = [...items].sort((a, b) => b[0].length - a[0].length).find(([h]) => path === h || path.startsWith(`${h}/`))?.[0];
  const link = ([href, label, Icon]: Item, bottom = false) => (
    <Link key={href} href={href} aria-current={current === href ? 'page' : undefined}
      className={cn('flex items-center gap-3 rounded-lg font-semibold', bottom ? 'min-w-16 flex-col justify-center gap-0.5 px-2 py-1.5 text-[0.85rem]' : 'px-3 py-2.5', current === href ? (bottom ? 'text-brand dark:text-[var(--series-1)]' : 'bg-brand text-brand-ink') : 'text-muted hover:text-ink')}>
      <Icon className="size-5" aria-hidden />{label}
    </Link>
  );
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[236px_1fr]">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-surface focus:p-3">Skip to content</a>
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r bg-surface p-4 lg:flex">
        <Link href="/"><Logo /></Link>
        <nav aria-label="Main" className="grid gap-1">{items.map((i) => link(i))}</nav>
        <p className="mt-auto text-[0.95rem] text-muted">Demonstration project. Not a government service.</p>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex items-center gap-1 border-b bg-page/90 px-4 py-2 backdrop-blur">
          <Link href="/" className="mr-auto lg:invisible"><Logo /></Link>
          <ThemeToggle />
          <Link href="/app/notifications" className="relative grid size-11 place-items-center rounded-lg hover:bg-raised" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
            <Bell className="size-5" aria-hidden />{unread > 0 && <span className="absolute right-1 top-1 min-w-5 rounded-full bg-[#be123c] px-1 text-center text-[0.8rem] font-bold leading-5 text-white" aria-hidden>{unread > 99 ? '99+' : unread}</span>}
          </Link>
          <Link href="/app/profile" className="grid size-11 place-items-center rounded-lg hover:bg-raised" aria-label={`Profile, ${name}`}><User className="size-5" aria-hidden /></Link>
        </header>
        <main id="content" className="mx-auto max-w-7xl px-4 pb-28 pt-6 lg:px-8 lg:pb-12">{children}</main>
      </div>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex justify-around overflow-x-auto border-t bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">{items.map((i) => link(i, true))}</nav>
    </div>
  );
}
