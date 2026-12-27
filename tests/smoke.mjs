// Checks a running deployment end to end over the network: health, sign-in, background AI job, live events, limits.
// Usage: API_URL=http://localhost:4000 SEED_PASSWORD=... node tests/smoke.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { io } from 'socket.io-client';

const base = process.env.API_URL ?? 'http://localhost:4000';
const password = process.env.SEED_PASSWORD ?? 'CivicDemo2026';
const call = async (method, path, { token, json, form } = {}) => {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'x-client': 'ios', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(json ? { 'content-type': 'application/json' } : {}) },
    body: json ? JSON.stringify(json) : form,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const login = async (u) => (await call('POST', '/api/v1/auth/login', { json: { email: `${u}@demo.civicsense.example`, password } })).body.data.accessToken;
const ok = (m) => console.log(`ok  ${m}`);

const ready = await call('GET', '/ready');
assert.equal(ready.status, 200);
ok(`ready: ${JSON.stringify(ready.body)}`);

const [citizen, admin] = [await login('citizen01'), await login('admin01')];
const form = new FormData();
form.set('image', new Blob([await readFile(new URL('../datasets/sample-images/pothole.jpg', import.meta.url))], { type: 'image/jpeg' }), 'pothole.jpg');
form.set('hint', 'Deep pothole near the bus stop');
form.set('lat', '12.9691');
form.set('lng', '77.5352');
const job = (await call('POST', '/api/v1/ai/analyze-image', { token: citizen, form })).body.data;
let done;
for (let i = 0; i < 50 && done?.status !== 'COMPLETED'; i++) {
  await new Promise((r) => setTimeout(r, 200));
  done = (await call('GET', `/api/v1/ai/jobs/${job.id}`, { token: citizen })).body.data;
}
assert.equal(done.status, 'COMPLETED');
assert.equal(done.result.category, 'ROAD_DAMAGE');
ok(`background analysis finished (simulated: ${done.simulated})`);

const socket = io(base, { auth: { token: citizen }, transports: ['websocket'] });
await new Promise((r, x) => socket.on('connect', r).on('connect_error', x));
const { requiresHumanReview: _r, suggestedDepartment: _d, confidence: _c, ...draft } = done.result;
const c = (await call('POST', '/api/v1/complaints', { token: citizen, json: { ...draft, lat: 12.9691, lng: 77.5352, photoIds: [done.photo.id], analysisId: job.id } })).body.data;
const event = new Promise((r) => socket.on('notification:new', (n) => n.title.includes('Under review') && r(n)));
await call('PATCH', `/api/v1/complaints/${c.id}/status`, { token: admin, json: { status: 'UNDER_REVIEW' } });
await Promise.race([event, new Promise((_, x) => setTimeout(() => x(new Error('no live event')), 5000))]);
socket.disconnect();
ok(`${c.ticket} created and status change delivered live`);

if (process.env.CHECK_LIMITS) {
  let limited = 0;
  for (let i = 0; i < 40; i++) if ((await call('POST', '/api/v1/auth/login', { json: { email: `x${i}@none.example`, password: 'x' } })).status === 429) limited++;
  assert.ok(limited > 0);
  ok(`sign-in flood limited (${limited} of 40 refused)`);
}
process.exit(0);
