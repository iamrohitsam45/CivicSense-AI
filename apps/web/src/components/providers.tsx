'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { ThemeProvider } from 'next-themes';
import { type ReactNode, useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { ApiError, refreshSession } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({
      defaultOptions: {
        queries: { staleTime: 20_000, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) },
      },
    }),
  );
  useEffect(() => {
    if (useAuth.getState().status !== 'loading') return;
    refreshSession().catch(() => useAuth.getState().signOut());
  }, []);
  const userId = useAuth((s) => s.user?.id);
  // One person's cached data must never be visible to the next person who signs in.
  useEffect(() => () => client.clear(), [client, userId]);
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={client}>
        <MotionConfig reducedMotion="user">{children}</MotionConfig>
        <Toaster position="top-right" richColors closeButton />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
