import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { server: 'src/server.ts', worker: 'src/worker.ts', 'seed-cli': 'src/seed/cli.ts', 'create-admin': 'src/seed/create-admin.ts' },
  format: ['esm'],
  target: 'node22',
  sourcemap: true,
  clean: true,
  // Workspace packages ship TypeScript source, so they are compiled into the bundle.
  noExternal: [/^@civicsense\//],
});
