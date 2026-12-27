import type { ClientToServerEvents, ServerToClientEvents } from '@civicsense/shared-types';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Attachment, Complaint, Feedback, StatusHistory, User } from '../src/db/models';
import { dashboard } from '../src/modules/analytics.service';
import { evaluateMedians, fitMedians, forecastVolume, median, type Row } from '../src/modules/predictions';
import { csvCell } from '../src/modules/routes.admin';
import { cleanupUploads } from '../src/queue/handlers';
import { closeRealtime, startRealtime } from '../src/realtime';
import { seedDemo, wipe } from '../src/seed';
import { illustration } from '../src/seed/illustrations';
import { advance, api, app, as, PASSWORD, report, type Session, setStatus, signIn } from './helpers';

describe('uploads', () => {
  const send = (s: Session, b: Buffer, name = 'a.jpg') => as(s, 'post', '/uploads').attach('image', b, name);

  it('strips EXIF including GPS, and serves only through a valid signature', async () => {
    const s = await signIn();
    const withGps = await sharp(await illustration('GARBAGE', 1)).withExif({ IFD0: { Make: 'SecretCam' }, IFD3: { GPSLatitude: '12/1 58/1 0/1' } }).jpeg().toBuffer();
    expect((await sharp(withGps).metadata()).exif).toBeTruthy();
    const { url } = (await send(s, withGps).expect(201)).body.data;
    const got = await api().get(url).expect(200);
    expect(got.headers['x-content-type-options']).toBe('nosniff');
    expect((await sharp(got.body).metadata()).exif).toBeUndefined();
    expect(got.body.includes('SecretCam')).toBe(false);
    await api().get(url.replace(/sig=.{4}/, 'sig=AAAA')).expect(404);
    await api().get(url.replace(/exp=\d+/, 'exp=1000000000')).expect(404);
    await api().get(url.split('?')[0]!).expect(404);
    await api().get('/api/v1/files/..%2F..%2Fpackage.json?exp=9999999999&sig=x').expect(404);
  });
  it('rejects anything that is not really an image', async () => {
    const s = await signIn();
    for (const bad of [
      Buffer.from('<?php system($_GET["c"]); ?>'), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'),
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), Buffer.from('GIF89a'), Buffer.alloc(0),
    ]) {
      const r = await send(s, bad);
      expect([400, 415]).toContain(r.status);
    }
    await send(s, Buffer.alloc(9 * 1024 * 1024)).expect(413);
    await api().post('/api/v1/uploads').attach('image', await illustration('GARBAGE', 1), 'a.jpg').expect(401);
    await as(s, 'post', '/uploads').expect(400);
  });
  it('drops data hidden after the image', async () => {
    const s = await signIn();
    const poly = Buffer.concat([await illustration('GARBAGE', 2), Buffer.from('<script>alert(1)</script>')]);
    const { url } = (await send(s, poly).expect(201)).body.data;
    expect((await api().get(url)).body.includes('<script>')).toBe(false);
  });
  it('removes photos that were never attached', async () => {
    const s = await signIn();
    const { id } = (await send(s, await illustration('GARBAGE', 3)).expect(201)).body.data;
    expect(await cleanupUploads()).toBe(0);
    await cleanupUploads(Date.now() + 25 * 3_600_000);
    expect(await Attachment.findById(id)).toBeNull();
  });
});

describe('map', () => {
  it('filters by distance, box, category and state, and rounds positions', async () => {
    const [s, admin, worker] = [await signIn(), await signIn('ADMIN'), await signIn('FIELD_WORKER')];
    const a = await report(s, { lat: 13.05123, lng: 77.59123 });
    await report(s, { lat: 13.09, lng: 77.6, category: 'GARBAGE' });
    const near = (q: string) => api().get(`/api/v1/map/complaints?lat=13.051&lng=77.591&radius=500${q}`).expect(200);
    expect((await near('')).body.data).toEqual([expect.objectContaining({ id: a.id, lat: 13.051, lng: 77.591, resolved: false })]);
    expect((await near('&category=GARBAGE')).body.data).toEqual([]);
    expect((await api().get('/api/v1/map/complaints?bbox=77.58,13.04,77.61,13.1').expect(200)).body.data).toHaveLength(2);
    await advance(a.id, admin, worker, 'RESOLVED');
    expect((await near('&resolved=false')).body.data).toEqual([]);
    expect((await near('&resolved=true')).body.data).toHaveLength(1);
    await api().get('/api/v1/map/complaints?lat=13').expect(400);
    expect((await api().get('/api/v1/map/heatmap?bbox=77.58,13.04,77.61,13.1').expect(200)).body.data).toHaveLength(2);
    expect((await api().get('/api/v1/map/wards').expect(200)).body.data.features).toHaveLength(12);
    const list = await as(s, 'get', '/complaints?scope=public&lat=13.051&lng=77.591&radius=500').expect(200);
    expect(list.body.data[0].distanceMeters).toBeLessThan(100);
  });
  it('treats search text literally', async () => {
    await api().get('/api/v1/map/complaints?q=%28a%2B%29%2B%24').expect(200);
    await api().get('/api/v1/complaints?scope=public&q[$ne]=x').expect((r) => expect(r.status).toBeLessThan(500));
  });
});

describe('real time', () => {
  let url: string;
  const http = createServer(app);
  const sockets: Socket[] = [];
  beforeAll(async () => {
    startRealtime(http);
    await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    sockets.forEach((s) => s.disconnect());
    await closeRealtime();
  });
  const open = (token?: string) =>
    new Promise<Socket<ServerToClientEvents, ClientToServerEvents>>((ok, no) => {
      const s: Socket<ServerToClientEvents, ClientToServerEvents> = connect(url, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true });
      sockets.push(s as unknown as Socket);
      s.on('connect', () => ok(s));
      s.on('connect_error', no);
    });
  const join = (s: Socket<ServerToClientEvents, ClientToServerEvents>, id: string) => new Promise<boolean>((r) => s.emit('complaint:join', id, r));

  it('needs a valid token, and permission for each room', async () => {
    await expect(open()).rejects.toThrow('UNAUTHENTICATED');
    await expect(open('junk')).rejects.toThrow('INVALID_TOKEN');
    const [owner, other] = [await signIn(), await signIn()];
    const draft = await report(owner, { asDraft: true });
    expect(await join(await open(owner.token), draft.id)).toBe(true);
    const o = await open(other.token);
    expect(await join(o, draft.id)).toBe(false);
    expect(await join(o, { $ne: null } as never)).toBe(false);
  });
  it('delivers status changes and notifications live, and disconnects on logout', async () => {
    const [owner, admin] = [await signIn(), await signIn('ADMIN')];
    const c = await report(owner);
    const s = await open(owner.token);
    await join(s, c.id);
    const updated = new Promise((r) => s.once('complaint:updated', r));
    const note = new Promise<{ title: string }>((r) => s.once('notification:new', r));
    await setStatus(admin, c.id, 'UNDER_REVIEW').expect(200);
    expect(await updated).toMatchObject({ id: c.id, status: 'UNDER_REVIEW' });
    expect((await note).title).toContain('Under review');
    const gone = new Promise((r) => s.once('disconnect', r));
    await as(owner, 'post', '/auth/logout').send({}).expect(200);
    await gone;
  });
});

describe('administration', () => {
  it('keeps admin and super-admin endpoints apart', async () => {
    const [c, a, w, su] = [await signIn(), await signIn('ADMIN'), await signIn('FIELD_WORKER'), await signIn('SUPER_ADMIN')];
    for (const path of ['/admin/dashboard', '/admin/analytics', '/admin/reports/complaints.csv', '/admin/workers']) {
      await api().get(`/api/v1${path}`).expect(401);
      await as(c, 'get', path).expect(403);
      await as(w, 'get', path).expect(403);
      await as(a, 'get', path).expect(200);
    }
    for (const path of ['/admin/audit-logs', '/admin/users', '/admin/settings']) {
      await as(a, 'get', path).expect(403);
      await as(su, 'get', path).expect(200);
    }
  });
  it('manages users, applying role changes at once', async () => {
    const [su, target] = [await signIn('SUPER_ADMIN'), await signIn()];
    await as(su, 'patch', `/admin/users/${target.id}`).send({ role: 'FIELD_WORKER' }).expect(400);
    await as(su, 'patch', `/admin/users/${target.id}`).send({ role: 'ADMIN' }).expect(200);
    await as(target, 'get', '/users/me').expect(401);
    await as(su, 'patch', `/admin/users/${su.id}`).send({ role: 'CITIZEN' }).expect(409);
    const r = await as(su, 'post', '/admin/users').send({ name: 'New Admin', email: 'new.admin@test.example', password: PASSWORD, role: 'ADMIN' }).expect(201);
    await as(su, 'patch', `/admin/users/${r.body.data.id}`).send({ isActive: false }).expect(200);
    await api().post('/api/v1/auth/login').send({ email: 'new.admin@test.example', password: PASSWORD }).expect(401);
    const log = await as(su, 'get', '/admin/audit-logs?action=user.').expect(200);
    expect(log.body.data.map((l: { action: string }) => l.action)).toContain('user.create');
  });
  it('changes targets, wards, departments and flags', async () => {
    const [su, s] = [await signIn('SUPER_ADMIN'), await signIn()];
    const hours = { LOW: 10, MEDIUM: 8, HIGH: 6, CRITICAL: 2 };
    await as(su, 'put', '/admin/sla/PUBLIC_SPACE').send({ hours }).expect(200);
    const c = await report(s, { category: 'PUBLIC_SPACE', lat: 20.005, lng: 80.005 });
    expect(new Date(c.slaDueAt!).getTime() - Date.now()).toBeLessThan(6.1 * 3_600_000);
    expect(c.ward).toBeNull();
    const ring = [[80, 20], [80.01, 20], [80.01, 20.01], [80, 20.01], [80, 20]];
    const w = await as(su, 'put', '/admin/wards').send({ number: 99, name: 'New ward', boundary: { type: 'Polygon', coordinates: [ring] } }).expect(200);
    expect(w.body.data.complaintsMapped).toBe(1);
    await as(su, 'put', '/admin/wards').send({ number: 98, name: 'Bow tie', boundary: { type: 'Polygon', coordinates: [[[0, 0], [1, 1], [1, 0], [0, 1], [0, 0]]] } }).expect(400);
    const [d] = (await api().get('/api/v1/public/departments')).body.data;
    await as(su, 'patch', `/admin/departments/${d.id}`).send({ name: 'Renamed Department' }).expect(200);
    await as(su, 'patch', '/admin/settings').send({ flags: { civic_assistant: false } }).expect(200);
    expect((await api().post('/api/v1/ai/chat').send({ message: 'hello there' }).expect(503)).body.error.code).toBe('FEATURE_DISABLED');
    await as(su, 'patch', '/admin/settings').send({ flags: { civic_assistant: true } }).expect(200);
    await as(su, 'patch', '/admin/settings').send({ flags: { made_up: true } }).expect(400);
  });
  it('defuses spreadsheet formulas in exports', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('plain')).toBe('"plain"');
  });
});

describe('service basics', () => {
  it('reports health and readiness, documents itself, and hides internals', async () => {
    await api().get('/health').expect(200);
    expect((await api().get('/ready').expect(200)).body.mongodb).toBe(true);
    const doc = (await api().get('/openapi.json').expect(200)).body;
    expect(doc.paths['/api/v1/complaints/{id}/status'].patch.security).toEqual([{ bearer: [] }]);
    const r = await api().get('/api/v1/nope').expect(404);
    expect(r.body).toMatchObject({ success: false, error: { code: 'NOT_FOUND' }, requestId: expect.any(String) });
    expect(r.headers['x-powered-by']).toBeUndefined();
    expect(r.headers['strict-transport-security']).toBeTruthy();
    await api().post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{bad').expect(400);
    await api().get('/api/v1/complaints/not-an-id').expect(400);
    const evil = await api().get('/health').set('Origin', 'https://evil.example');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('models', () => {
  const rows = (n: number): Row[] => Array.from({ length: n }, (_, i) => ({ category: 'GARBAGE', severity: i % 2 ? 'HIGH' : 'LOW', hours: i % 2 ? 10 : 100 }));
  it('medians beat the overall baseline when groups differ, and need enough data', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(evaluateMedians(rows(10))).toBeNull();
    const e = evaluateMedians(rows(100))!;
    expect(e.maeHours).toBe(0);
    expect(e.baselineMaeHours).toBeGreaterThan(0);
    expect(fitMedians(rows(100))({ category: 'ROAD_DAMAGE', severity: 'HIGH' })!.basis).toBe('*|HIGH');
  });
  it('picks the forecaster with the lowest backtest error', () => {
    const weekly = Array.from({ length: 90 }, (_, i) => (i % 7 === 0 ? 20 : 2));
    const f = forecastVolume(weekly)!;
    expect(f.method).toBe('Same weekday last week');
    expect(f.evaluation.candidates[0]!.mae).toBe(0);
    expect(forecastVolume([1, 2, 3])).toBeNull();
  });
});

describe('demo data and metrics', () => {
  beforeAll(async () => {
    await wipe();
    await seedDemo({ password: PASSWORD, complaints: 160, photos: false });
  });
  it('meets the required sizes and uses only synthetic people', async () => {
    expect(await Complaint.countDocuments()).toBe(160);
    expect(await User.countDocuments({ role: 'CITIZEN' })).toBe(20);
    expect(await User.countDocuments({ role: 'ADMIN' })).toBe(5);
    expect(await User.countDocuments({ role: 'FIELD_WORKER' })).toBe(10);
    expect(await User.countDocuments({ email: { $not: /@demo\.civicsense\.example$/ } })).toBe(0);
    expect(await Complaint.countDocuments({ isDemo: false })).toBe(0);
    expect(await StatusHistory.countDocuments()).toBeGreaterThan(400);
  });
  it('shows exactly what is stored', async () => {
    const d = await dashboard();
    const all = await Complaint.find().lean();
    const open = all.filter((c) => !['RESOLVED', 'CLOSED', 'REJECTED', 'DUPLICATE'].includes(c.status));
    const fixed = all.filter((c) => ['RESOLVED', 'CLOSED'].includes(c.status));
    expect(d.totals).toMatchObject({
      total: 160, open: open.length, resolved: fixed.length, critical: open.filter((c) => c.severity === 'CRITICAL').length,
      slaBreached: open.filter((c) => c.slaDueAt! < new Date()).length, feedbackCount: await Feedback.countDocuments(),
    });
    const avg = fixed.reduce((s, c) => s + (c.resolvedAt!.getTime() - c.submittedAt!.getTime()) / 3_600_000, 0) / fixed.length;
    expect(d.totals.avgResolutionHours).toBeCloseTo(avg, 0);
    expect(d.byCategory.reduce((s, c) => s + c.count, 0)).toBe(160);
    expect(d.departments.reduce((s, c) => s + c.total, 0)).toBe(160);
    expect(d.trend).toHaveLength(30);
    expect(d.demoShare).toBe(1);
  });
  it('serves analytics, exports and login for demo accounts', async () => {
    const r = await api().post('/api/v1/auth/login').set('X-Client', 'ios').send({ email: 'super01@demo.civicsense.example', password: PASSWORD }).expect(200);
    const s = { token: r.body.data.accessToken } as Session;
    const a = (await as(s, 'get', '/admin/analytics').expect(200)).body.data;
    expect(a.predictions.notice).toMatch(/100% of the history is synthetic/);
    expect(a.predictions.resolutionTime.evaluation.testSize).toBeGreaterThan(5);
    expect(a.repeatLocations.length).toBeGreaterThan(0);
    const csv = await as(s, 'get', '/admin/reports/complaints.csv').expect(200);
    expect(csv.text.split('\r\n')).toHaveLength(161);
    await as(s, 'get', '/admin/ai-performance').expect(200);
    const sorted = (await as(s, 'get', '/complaints?sort=severity&limit=100').expect(200)).body.data.map((c: { severity: string }) => ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].indexOf(c.severity));
    expect(sorted).toEqual([...sorted].sort((x, y) => y - x));
  });
});
