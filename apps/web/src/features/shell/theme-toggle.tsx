'use client';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Button } from '@/components/ui';

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button variant="ghost" size="icon" className={className} aria-label="Switch between light and dark" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
      <Sun className="hidden dark:block" aria-hidden /><Moon className="dark:hidden" aria-hidden />
    </Button>
  );
}
export function Logo() {
  return (
    <span className="flex items-center gap-2 text-xl font-bold [font-stretch:112%]">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden><rect width="32" height="32" rx="9" fill="#1f55e0" /><path d="M16 6a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Z" fill="#fff" /><path d="m12.7 13.2 2.3 2.3 4.3-4.6" fill="none" stroke="#047857" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      CivicSense AI
    </span>
  );
}
