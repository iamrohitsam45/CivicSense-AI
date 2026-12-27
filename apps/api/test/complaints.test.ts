import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { scanSla } from '../src/ai/agents/sla';
import { AuditLog, Complaint, Notification } from '../src/db/models';
import { advance, api, as, issue, photo, report, setStatus, signIn } from './helpers';

const team = async () => ({ citizen: await signIn(), admin: await signIn('ADMIN'), worker: await signIn('FIELD_WORKER') });

describe('creating complaints', () => {
  it('assigns ward, department, target and ticket on the server', async () => {
    const c = await report(await signIn());
    expect(c.ticket).toMatch(/^CS-\d{4}-\d{6}$/);
    expect(c.status).toBe('SUBMITTED');
    expect(c.department!.code).toBe('ROAD_MAINTENANCE');
    expect(c.ward).toBeTruthy();
    expect(new Date(c.slaDueAt!).getTime() - Date.now()).toBeGreaterThan(71 * 3_600_000);
  });
  it('validates input and requires a citizen', async () => {
    const s = await signIn();
    await as(s, 'post', '/complaints').send(issue({ lat: 999 })).expect(400);
    await as(s, 'post', '/complaints').send(issue({ status: 'RESOLVED' })).expect(400);
    await api().post('/api/v1/complaints').send(issue()).expect(401);
    await as(await signIn('ADMIN'), 'post', '/complaints').send(issue()).expect(403);
  });
  it('creates one complaint however many times an offline draft is retried', async () => {
    const s = await signIn();
    const body = issue({ clientRequestId: randomUUID(), channel: 'IOS' });
    const rs = await Promise.all([1, 2, 3].map(() => as(s, 'post', '/complaints').send(body)));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 200, 201]);
    expect(new Set(rs.map((r) => r.body.data.id)).size).toBe(1);
    expect(await Complaint.countDocuments({ reporter: s.id })).toBe(1);
  });
  it('gives concurrent reports unique tickets', async () => {
    const s = await signIn();
    const rs = await Promise.all(Array.from({ length: 10 }, () => as(s, 'post', '/complaints').send(issue())));
    expect(new Set(rs.map((r) => r.body.data.ticket)).size).toBe(10);
  });
  it('edits drafts only, and submits them', async () => {
    const s = await signIn();
    const d = await report(s, { asDraft: true });
    expect(d.status).toBe('DRAFT');
    await as(s, 'patch', `/complaints/${d.id}`).send({ category: 'GARBAGE' }).expect(200);
    const sent = await setStatus(s, d.id, 'SUBMITTED').expect(200);
    expect(sent.body.data.department.code).toBe('SOLID_WASTE');
    expect(sent.body.data.slaDueAt).toBeTruthy();
    await as(s, 'patch', `/complaints/${d.id}`).send({ title: 'Changed after sending' }).expect(409);
  });
});

describe('who can see and do what', () => {
  it('hides drafts, exact position, names, notes and photos from other people', async () => {
    const { citizen, admin } = await team();
    const other = await signIn();
    const c = await report(citizen, { lat: 12.971649, lng: 77.594612, address: '12 Private Lane', photoIds: [await photo(citizen)], photosPublic: true });
    await as(admin, 'post', `/complaints/${c.id}/comments`).send({ body: 'Internal thoughts', internal: true }).expect(201);
    const pub = (await as(other, 'get', `/complaints/${c.id}`).expect(200)).body.data;
    expect(pub.location).toEqual({ lat: 12.972, lng: 77.595, approximate: true });
    expect(pub.photos).toEqual([]);
    expect(JSON.stringify(pub)).not.toMatch(/Private Lane|Internal thoughts|CITIZEN \d|ADMIN \d/);
    const mine = (await as(citizen, 'get', `/complaints/${c.id}`).expect(200)).body.data;
    expect(mine.location.lat).toBe(12.971649);
    expect(mine.comments).toEqual([]);
    const draft = await report(citizen, { asDraft: true });
    await as(other, 'get', `/complaints/${draft.id}`).expect(404);
    await api().get(`/api/v1/complaints/${draft.id}`).expect(404);
  });
  it('shows a shared photo publicly only after verification', async () => {
    const { citizen, admin, worker } = await team();
    const c = await report(citizen, { photoIds: [await photo(citizen)], photosPublic: true });
    await advance(c.id, admin, worker, 'VERIFIED');
    expect((await api().get(`/api/v1/complaints/${c.id}`)).body.data.photos).toHaveLength(1);
    const secret = await report(citizen, { photoIds: [await photo(citizen, 2)] });
    await advance(secret.id, admin, worker, 'VERIFIED');
    expect((await api().get(`/api/v1/complaints/${secret.id}`)).body.data.photos).toHaveLength(0);
  });
  it('blocks using, commenting on or changing what belongs to someone else', async () => {
    const { citizen, admin, worker } = await team();
    const other = await signIn();
    const c = await report(citizen);
    const stolen = await photo(citizen, 3);
    await as(other, 'post', '/complaints').send(issue({ photoIds: [stolen] })).expect(404);
    await as(other, 'post', `/complaints/${c.id}/comments`).send({ body: 'hello' }).expect(403);
    await as(other, 'patch', `/complaints/${c.id}`).send({ title: 'Hijacked title' }).expect(403);
    await setStatus(citizen, c.id, 'VERIFIED').expect(409);
    await setStatus(citizen, c.id, 'UNDER_REVIEW').expect(403);
    await as(citizen, 'post', `/complaints/${c.id}/assign`).send({ workerId: worker.id }).expect(403);
    await advance(c.id, admin, worker, 'ASSIGNED');
    const stranger = await signIn('FIELD_WORKER');
    await setStatus(stranger, c.id, 'IN_PROGRESS').expect(403);
    await as(stranger, 'post', `/complaints/${c.id}/resolve`).send({ notes: 'Pretending to finish', afterPhotoIds: [await photo(stranger)] }).expect(403);
    await as(citizen, 'post', `/complaints/${c.id}/comments`).send({ body: 'secret', internal: true }).expect(403);
  });
  it('scopes lists by role', async () => {
    const { citizen, worker } = await team();
    await report(citizen);
    expect((await as(citizen, 'get', '/complaints').expect(200)).body.meta.total).toBe(1);
    expect((await as(worker, 'get', '/complaints').expect(200)).body.meta.total).toBe(0);
    await as(citizen, 'get', '/complaints?scope=all').expect(403);
    await api().get('/api/v1/complaints?scope=mine').expect(403);
  });
});

describe('lifecycle', () => {
  it('runs from report to closure with history, evidence, feedback and notifications', async () => {
    const { citizen, admin, worker } = await team();
    const c = await report(citizen, { photoIds: [await photo(citizen)] });
    await advance(c.id, admin, worker, 'RESOLUTION_SUBMITTED');
    // A person has to confirm: the worker cannot close their own work.
    await setStatus(worker, c.id, 'RESOLVED').expect(403);
    const forAdmin = (await as(admin, 'get', `/complaints/${c.id}`)).body.data;
    expect(forAdmin.evidence[0].verification).toMatchObject({ status: 'COMPLETED', simulated: true });
    await setStatus(admin, c.id, 'RESOLVED').expect(200);
    await as(citizen, 'post', `/complaints/${c.id}/feedback`).send({ rating: 5 }).expect(201);
    await as(citizen, 'post', `/complaints/${c.id}/feedback`).send({ rating: 1 }).expect(409);
    const end = (await setStatus(citizen, c.id, 'CLOSED').expect(200)).body.data;
    expect(end.timeline.map((t: { to: string }) => t.to)).toEqual(['SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'ASSIGNED', 'IN_PROGRESS', 'RESOLUTION_SUBMITTED', 'RESOLVED', 'CLOSED']);
    const types = (await Notification.find({ user: citizen.id }).lean()).map((n) => n.type);
    expect(types).toContain('COMPLAINT_SUBMITTED');
    expect(types).toContain('STATUS_CHANGED');
    expect(await Notification.countDocuments({ user: worker.id, type: 'TASK_ASSIGNED' })).toBe(1);
    expect(await AuditLog.countDocuments({ entityId: c.id })).toBeGreaterThanOrEqual(4);
  });
  it('flags an after photo that is the same file as the before photo', async () => {
    const { citizen, admin, worker } = await team();
    const c = await report(citizen, { photoIds: [await photo(citizen, 9)] });
    await advance(c.id, admin, worker, 'IN_PROGRESS');
    await as(worker, 'post', `/complaints/${c.id}/resolve`).send({ notes: 'All done, honest.', afterPhotoIds: [await photo(worker, 9)] }).expect(200);
    const { queue } = await import('../src/queue');
    await queue().idle();
    const v = (await as(admin, 'get', `/complaints/${c.id}`)).body.data.evidence[0].verification;
    expect(v.outcome).toBe('NEEDS_INSPECTION');
    expect(v.inconsistencies.join()).toContain('same file');
  });
  it('sends work back and reopens with a reason', async () => {
    const { citizen, admin, worker } = await team();
    const c = await report(citizen);
    await advance(c.id, admin, worker, 'RESOLUTION_SUBMITTED');
    await setStatus(admin, c.id, 'IN_PROGRESS').expect(400);
    await setStatus(admin, c.id, 'IN_PROGRESS', 'Edges are still loose').expect(200);
    await as(worker, 'post', `/complaints/${c.id}/resolve`).send({ notes: 'Edges sealed this time.', afterPhotoIds: [await photo(worker, 6)] }).expect(200);
    await setStatus(admin, c.id, 'RESOLVED').expect(200);
    await setStatus(citizen, c.id, 'REOPENED').expect(400);
    const r = await setStatus(citizen, c.id, 'REOPENED', 'It broke again').expect(200);
    expect(r.body.data.status).toBe('REOPENED');
    await as(admin, 'post', `/complaints/${c.id}/assign`).send({ workerId: worker.id }).expect(200);
    await Complaint.updateOne({ _id: c.id }, { status: 'CLOSED', resolvedAt: new Date(Date.now() - 40 * 86_400_000) });
    await setStatus(citizen, c.id, 'REOPENED', 'Too late').expect(409);
  });
  it('lets only one of two simultaneous decisions win', async () => {
    const { citizen, admin } = await team();
    const c = await report(citizen);
    const rs = await Promise.all([setStatus(admin, c.id, 'UNDER_REVIEW'), setStatus(admin, c.id, 'REJECTED', 'Not civic')]);
    const ok = rs.filter((r) => r.status === 200);
    // Either both ran one after the other legally, or the loser got a conflict. A lost update never happens.
    const final = (await as(admin, 'get', `/complaints/${c.id}`)).body.data;
    expect(final.timeline).toHaveLength(1 + ok.length);
    expect(final.timeline.at(-1).to).toBe(final.status);
  });
  it('reassigns without a fake status change', async () => {
    const { citizen, admin, worker } = await team();
    const c = await report(citizen);
    await advance(c.id, admin, worker, 'IN_PROGRESS');
    const second = await signIn('FIELD_WORKER');
    await as(admin, 'post', `/complaints/${c.id}/assign`).send({ workerId: worker.id }).expect(409);
    const r = (await as(admin, 'post', `/complaints/${c.id}/assign`).send({ workerId: second.id }).expect(200)).body.data;
    expect(r.status).toBe('IN_PROGRESS');
    expect(r.assignments.filter((a: { active: boolean }) => a.active)).toHaveLength(1);
    await as(worker, 'post', `/complaints/${c.id}/comments`).send({ body: 'still me?' }).expect(403);
    await as(admin, 'post', `/complaints/${c.id}/assign`).send({ workerId: citizen.id }).expect(404);
  });
});

describe('support, merge and override', () => {
  it('counts each supporter once and toggles', async () => {
    const owner = await signIn();
    const c = await report(owner);
    const fan = await signIn();
    await as(owner, 'post', `/complaints/${c.id}/support`).expect(409);
    const rs = await Promise.all([as(fan, 'post', `/complaints/${c.id}/support`), as(await signIn(), 'post', `/complaints/${c.id}/support`)]);
    rs.forEach((r) => expect(r.status).toBe(200));
    expect((await Complaint.findById(c.id))!.supportCount).toBe(2);
    expect((await as(fan, 'post', `/complaints/${c.id}/support`)).body.data).toEqual({ supported: false, supportCount: 1 });
  });
  it('links duplicates without deleting the report', async () => {
    const { citizen, admin } = await team();
    const second = await signIn();
    const [main, dup] = [await report(citizen), await report(second)];
    await as(admin, 'post', `/complaints/${dup.id}/merge`).send({ targetId: dup.id }).expect(400);
    const r = (await as(admin, 'post', `/complaints/${dup.id}/merge`).send({ targetId: main.id }).expect(200)).body.data;
    expect(r.status).toBe('DUPLICATE');
    expect(r.duplicateOf.ticket).toBe(main.ticket);
    expect(await Complaint.findById(dup.id)).toBeTruthy();
    expect((await Complaint.findById(main.id))!.supportCount).toBe(1);
    await setStatus(admin, dup.id, 'UNDER_REVIEW', 'Linked by mistake').expect(200);
  });
  it('audits every classification override with before, after and reason', async () => {
    const { citizen, admin } = await team();
    const c = await report(citizen);
    await as(admin, 'patch', `/complaints/${c.id}/classification`).send({ category: 'DRAINAGE' }).expect(400);
    const r = (await as(admin, 'patch', `/complaints/${c.id}/classification`).send({ category: 'DRAINAGE', severity: 'CRITICAL', reason: 'It is an open drain' }).expect(200)).body.data;
    expect(r.department.code).toBe('STORMWATER_DRAINS');
    const log = await AuditLog.findOne({ action: 'complaint.classification_override', entityId: c.id }).lean();
    expect(log).toMatchObject({ reason: 'It is an open drain', before: { category: 'ROAD_DAMAGE' }, after: { category: 'DRAINAGE' } });
  });
});

describe('service levels', () => {
  it('warns, then escalates once, without changing status', async () => {
    const { citizen, admin } = await team();
    const c = await report(citizen);
    await Complaint.updateOne({ _id: c.id }, { submittedAt: new Date(Date.now() - 70 * 3_600_000), slaDueAt: new Date(Date.now() + 2 * 3_600_000) });
    expect((await scanSla()).warned).toBe(1);
    expect((await scanSla()).warned).toBe(0);
    const later = new Date(Date.now() + 5 * 3_600_000);
    const [a, b] = await Promise.all([scanSla(later), scanSla(later)]);
    expect(a.breached + b.breached).toBeGreaterThanOrEqual(1);
    expect(await Notification.countDocuments({ user: admin.id, type: 'SLA_BREACHED', complaint: c.id })).toBe(1);
    const now = (await as(admin, 'get', `/complaints/${c.id}`)).body.data;
    expect(now.status).toBe('SUBMITTED');
    expect(now.escalationRecommendation.level).toBe('ESCALATE');
    expect((await as(citizen, 'get', `/complaints/${c.id}`)).body.data.escalationRecommendation).toBeNull();
  });
});

describe('notifications', () => {
  it('marks only your own as read', async () => {
    const [a, b] = [await signIn(), await signIn()];
    await report(a);
    const [n] = (await as(a, 'get', '/notifications').expect(200)).body.data;
    await as(b, 'patch', `/notifications/${n.id}/read`).expect(404);
    await as(a, 'patch', `/notifications/${n.id}/read`).expect(200);
    expect((await as(a, 'get', '/notifications')).body.meta.unread).toBe(0);
  });
});
