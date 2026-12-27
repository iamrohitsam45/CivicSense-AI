import type { NextConfig } from 'next';
import path from 'node:path';

const api = process.env.API_ORIGIN ?? 'http://localhost:4000';
const socket = process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:4000';
const tiles = new URL((process.env.NEXT_PUBLIC_TILE_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png').replace(/\{.*?\}/g, 'x'));
const images = process.env.IMAGE_ORIGIN ?? '';
const dev = process.env.NODE_ENV !== 'production';

const csp = [
  "default-src 'self'",
  // Next.js injects inline bootstrap scripts. Moving to nonces would make every page dynamic.
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${tiles.origin} ${images}`,
  `connect-src 'self' ${socket} ${socket.replace(/^http/, 'ws')}${dev ? ' ws:' : ''}`,
  "font-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const config: NextConfig = {
  transpilePackages: ['@civicsense/shared-types', '@civicsense/validation'],
  poweredByHeader: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  // The browser talks to one origin, so the refresh cookie can stay SameSite=Strict.
  rewrites: async () => [{ source: '/api/:path*', destination: `${api}/api/:path*` }],
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: csp },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self)' },
      ],
    },
  ],
};
export default config;
