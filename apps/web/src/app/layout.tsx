import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'CivicSense AI', template: '%s | CivicSense AI' },
  description: 'Report civic issues in Bengaluru with a photo, your voice or a few words, and follow them until they are fixed. An independent project, not a government service.',
};
export const viewport: Viewport = { themeColor: [{ media: '(prefers-color-scheme: dark)', color: '#0a1330' }, { media: '(prefers-color-scheme: light)', color: '#eef2fa' }] };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
