import { writeFileSync } from 'node:fs';
import { createApp } from '../app';
import { openApiDocument } from './document';
import { registry } from './route';

createApp();
const docs = new URL('../../../../docs/api/', import.meta.url);
writeFileSync(new URL('openapi.json', docs), JSON.stringify(openApiDocument(), null, 2));

const folders = new Map<string, unknown[]>();
for (const r of registry) {
  const item = {
    name: r.summary,
    ...(r.path === '/login' || r.path === '/register'
      ? { event: [{ listen: 'test', script: { type: 'text/javascript', exec: ["const b = pm.response.json(); if (b.success) pm.collectionVariables.set('accessToken', b.data.accessToken);"] } }] }
      : {}),
    request: {
      method: r.method.toUpperCase(),
      ...(r.auth === 'none' ? { auth: { type: 'noauth' } } : {}),
      header: r.body && !r.file ? [{ key: 'Content-Type', value: 'application/json' }] : [],
      url: { raw: `{{baseUrl}}${r.fullPath}`, host: ['{{baseUrl}}'], path: r.fullPath.split('/').filter(Boolean), variable: [...r.fullPath.matchAll(/:(\w+)/g)].map((m) => ({ key: m[1], value: '' })) },
      ...(r.file
        ? { body: { mode: 'formdata', formdata: [{ key: r.file, type: 'file', src: '' }, ...(r.body ? [{ key: 'hint', type: 'text', value: 'Large pothole near the bus stop' }, { key: 'lat', type: 'text', value: '12.9716' }, { key: 'lng', type: 'text', value: '77.5946' }] : [])] } }
        : r.body ? { body: { mode: 'raw', raw: JSON.stringify(r.example ?? {}, null, 2) } } : {}),
    },
  };
  folders.set(r.tag, [...(folders.get(r.tag) ?? []), item]);
}
writeFileSync(
  new URL('civicsense.postman_collection.json', docs),
  JSON.stringify({
    info: { name: 'CivicSense AI', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
    auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{accessToken}}', type: 'string' }] },
    variable: [{ key: 'baseUrl', value: 'http://localhost:4000' }, { key: 'accessToken', value: '' }],
    item: [...folders].map(([name, item]) => ({ name, item })),
  }, null, 2),
);
console.log(`Exported ${registry.length} endpoints`);
process.exit(0);
