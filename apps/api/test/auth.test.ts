import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { AuditLog, Complaint, Session as SessionModel, User } from '../src/db/models';
import { api, as, PASSWORD, report, signIn } from './helpers';

const reg = (over = {}) => ({ name: 'Asha Test', email: `u${Math.random().toString(36).slice(2)}@test.example`, password: 'a-good-pass-1', ...over });
const cookieOf = (r: { headers: Record<string, unknown> }) => (r.headers['set-cookie'] as unknown as string[])[0]!;

describe('registration and login', () => {
  it('registers a citizen, never returning the hash or a browser-readable refresh token', async () => {
    const r = await api().post('/api/v1/auth/register').send(reg()).expect(201);
    expect(r.body.data.user.role).toBe('CITIZEN');
    expect(r.body.data.refreshToken).toBeUndefined();
    expect(JSON.stringify(r.body)).not.toContain('argon2');
    expect(cookieOf(r)).toMatch(/HttpOnly/);
    expect(cookieOf(r)).toMatch(/SameSite=Strict/);
    const stored = await User.findById(r.body.data.user.id).select('+passwordHash');
    expect(stored!.passwordHash).toMatch(/^\$argon2id\$/);
  });
  it('refuses to let a caller pick their own role', async () => {
    await api().post('/api/v1/auth/register').send(reg({ role: 'SUPER_ADMIN' })).expect(400);
  });
  it('rejects weak passwords and duplicate emails', async () => {
    await api().post('/api/v1/auth/register').send(reg({ password: 'short1' })).expect(400);
    const u = reg();
    await api().post('/api/v1/auth/register').send(u).expect(201);
    expect((await api().post('/api/v1/auth/register').send({ ...u, email: u.email.toUpperCase() }).expect(409)).body.error.code).toBe('EMAIL_IN_USE');
  });
  it('gives the same answer for a wrong password and an unknown account', async () => {
    const s = await signIn();
    const a = await api().post('/api/v1/auth/login').send({ email: s.email, password: 'nope-nope-1' }).expect(401);
    const b = await api().post('/api/v1/auth/login').send({ email: 'ghost@test.example', password: 'nope-nope-1' }).expect(401);
    expect(a.body.error).toEqual(b.body.error);
  });
  it('locks out after repeated failures, even with the right password', async () => {
    const s = await signIn();
    for (let i = 0; i < 5; i++) await api().post('/api/v1/auth/login').send({ email: s.email, password: 'wrong-pass-1' }).expect(401);
    const r = await api().post('/api/v1/auth/login').send({ email: s.email, password: PASSWORD }).expect(429);
    expect(r.body.error.details.retryAfterSeconds).toBeGreaterThan(0);
  });
  it('rejects operator injection in credentials', async () => {
    await api().post('/api/v1/auth/login').send({ email: { $ne: null }, password: { $ne: null } }).expect(400);
  });
});

describe('sessions', () => {
  const refresh = (t: string) => api().post('/api/v1/auth/refresh').set('X-Client', 'ios').send({ refreshToken: t });

  it('rotates refresh tokens and treats late reuse as theft', async () => {
    const s = await signIn();
    const next = (await refresh(s.refresh).expect(200)).body.data;
    expect(next.refreshToken).not.toBe(s.refresh);
    expect((await refresh(s.refresh).expect(409)).body.error.code).toBe('REFRESH_IN_PROGRESS');
    await SessionModel.updateMany({ user: s.id, rotatedAt: { $ne: null } }, { rotatedAt: new Date(Date.now() - 60_000) });
    await refresh(s.refresh).expect(401);
    await refresh(next.refreshToken).expect(401);
    await api().get('/api/v1/users/me').set('Authorization', `Bearer ${next.accessToken}`).expect(401);
    expect(await AuditLog.countDocuments({ action: 'auth.refresh_reuse_detected', entityId: s.id })).toBe(1);
  });
  it('lets exactly one of several simultaneous refreshes win', async () => {
    const s = await signIn();
    const codes = (await Promise.all([1, 2, 3, 4].map(() => refresh(s.refresh)))).map((r) => r.status).sort();
    expect(codes).toEqual([200, 409, 409, 409]);
  });
  it('works through the browser cookie', async () => {
    const u = reg();
    const r = await api().post('/api/v1/auth/register').send(u).expect(201);
    await api().post('/api/v1/auth/refresh').set('Cookie', cookieOf(r).split(';')[0]!).send({}).expect(200);
    await api().post('/api/v1/auth/refresh').send({}).expect(401);
  });
  it('revokes access tokens at logout', async () => {
    const s = await signIn();
    await as(s, 'post', '/auth/logout').send({}).expect(200);
    await as(s, 'get', '/users/me').expect(401);
    await refresh(s.refresh).expect(401);
  });
  it('rejects missing, malformed, foreign-signed and unsigned tokens', async () => {
    const s = await signIn();
    await api().get('/api/v1/users/me').expect(401);
    await api().get('/api/v1/users/me').set('Authorization', 'Bearer nonsense').expect(401);
    const forged = await new SignJWT({ fam: 'x' }).setProtectedHeader({ alg: 'HS256' }).setSubject(s.id).setIssuer('civicsense-api').setAudience('civicsense').setExpirationTime('1h').sign(new TextEncoder().encode('attacker-secret-attacker-secret-0'));
    await api().get('/api/v1/users/me').set('Authorization', `Bearer ${forged}`).expect(401);
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${s.token.split('.')[1]}.`;
    await api().get('/api/v1/users/me').set('Authorization', `Bearer ${none}`).expect(401);
    // An invalid token is an error even where signing in is optional.
    await api().get('/api/v1/complaints').set('Authorization', 'Bearer nonsense').expect(401);
  });
  it('ends other sessions when the password changes', async () => {
    const s = await signIn();
    const other = (await api().post('/api/v1/auth/login').send({ email: s.email, password: PASSWORD }).expect(200)).body.data.accessToken;
    await as(s, 'patch', '/users/me').send({ newPassword: 'brand-new-pass-2' }).expect(400);
    await as(s, 'patch', '/users/me').send({ currentPassword: 'wrong-pass-1', newPassword: 'brand-new-pass-2' }).expect(401);
    await as(s, 'patch', '/users/me').send({ currentPassword: PASSWORD, newPassword: 'brand-new-pass-2' }).expect(200);
    await as(s, 'get', '/users/me').expect(200);
    await api().get('/api/v1/users/me').set('Authorization', `Bearer ${other}`).expect(401);
  });
});

describe('privacy controls', () => {
  it('exports only the caller’s data', async () => {
    const [a, b] = [await signIn(), await signIn()];
    await report(a);
    await report(b, { title: 'Someone else’s report' });
    const r = await as(a, 'get', '/users/me/export').expect(200);
    expect(r.body.data.complaints).toHaveLength(1);
    expect(JSON.stringify(r.body)).not.toContain('Someone else');
    expect(JSON.stringify(r.body)).not.toContain('passwordHash');
  });
  it('deletes the account and anonymises its reports', async () => {
    const s = await signIn();
    const sent = await report(s, { address: '12 Private Lane' });
    const draft = await report(s, { asDraft: true });
    await as(s, 'delete', '/users/me').send({ password: 'wrong-pass-1' }).expect(401);
    await as(s, 'delete', '/users/me').send({ password: PASSWORD }).expect(200);
    await as(s, 'get', '/users/me').expect(401);
    const left = await Complaint.findById(sent.id).lean();
    expect(left!.reporter).toBeNull();
    expect(left!.address).toBeUndefined();
    expect(await Complaint.findById(draft.id)).toBeNull();
    expect(await User.findOne({ email: s.email })).toBeNull();
  });
});
