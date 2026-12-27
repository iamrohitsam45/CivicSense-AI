import type { Category, ComplaintDetailDto, Role } from '@civicsense/shared-types';
import request from 'supertest';
import { createApp } from '../src/app';
import { Department, User } from '../src/db/models';
import { hashPassword } from '../src/modules/auth.service';
import { queue } from '../src/queue';
import { illustration } from '../src/seed/illustrations';

export const app = createApp();
export const api = () => request(app);
export const PASSWORD = 'test-password-1';
let n = 0;

export interface Session { token: string; refresh: string; id: string; email: string }
export async function signIn(role: Role = 'CITIZEN'): Promise<Session> {
  const email = `${role.toLowerCase()}${++n}@test.example`;
  const dept = role === 'FIELD_WORKER' ? await Department.findOne({ code: 'ROAD_MAINTENANCE' }) : null;
  const u = await User.create({ name: `${role} ${n}`, email, role, department: dept?._id, passwordHash: await hashPassword(PASSWORD) });
  const r = await api().post('/api/v1/auth/login').set('X-Client', 'ios').send({ email, password: PASSWORD }).expect(200);
  return { token: r.body.data.accessToken, refresh: r.body.data.refreshToken, id: String(u._id), email };
}
type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';
export const as = (s: Session, method: Method, path: string) => api()[method](`/api/v1${path}`).set('Authorization', `Bearer ${s.token}`);

export const issue = (over: Record<string, unknown> = {}) => ({
  title: 'Deep pothole near the bus stop', description: 'A deep pothole in the left lane near the bus stop.', category: 'ROAD_DAMAGE' as Category,
  severity: 'HIGH', lat: 12.9716, lng: 77.5946, ...over,
});
export async function report(s: Session, over: Record<string, unknown> = {}): Promise<ComplaintDetailDto> {
  const r = await as(s, 'post', '/complaints').send(issue(over)).expect(201);
  await queue().idle();
  return r.body.data;
}
export async function photo(s: Session, seed = 1, fixed = false): Promise<string> {
  const r = await as(s, 'post', '/uploads').attach('image', await illustration('ROAD_DAMAGE', seed, fixed), 'p.jpg').expect(201);
  return r.body.data.id;
}
export const setStatus = (s: Session, id: string, status: string, note?: string) => as(s, 'patch', `/complaints/${id}/status`).send({ status, ...(note ? { note } : {}) });

/** Drives a complaint to the requested stage through the public API only. */
export async function advance(id: string, admin: Session, worker: Session, to: 'VERIFIED' | 'ASSIGNED' | 'IN_PROGRESS' | 'RESOLUTION_SUBMITTED' | 'RESOLVED') {
  await setStatus(admin, id, 'UNDER_REVIEW').expect(200);
  await setStatus(admin, id, 'VERIFIED').expect(200);
  if (to === 'VERIFIED') return;
  await as(admin, 'post', `/complaints/${id}/assign`).send({ workerId: worker.id }).expect(200);
  if (to === 'ASSIGNED') return;
  await setStatus(worker, id, 'IN_PROGRESS').expect(200);
  if (to === 'IN_PROGRESS') return;
  const after = await photo(worker, 5, true);
  await as(worker, 'post', `/complaints/${id}/resolve`).send({ notes: 'Filled and levelled the pothole.', afterPhotoIds: [after] }).expect(200);
  await queue().idle();
  if (to === 'RESOLUTION_SUBMITTED') return;
  await setStatus(admin, id, 'RESOLVED').expect(200);
}
