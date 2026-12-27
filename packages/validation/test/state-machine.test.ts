import { STATUSES } from '@civicsense/shared-types';
import { describe, expect, it } from 'vitest';
import { aiAnalysisSchema, createComplaintSchema, registerSchema, wardSchema } from '../src/schemas';
import { allowedTransitions, checkTransition, resolveActors, TRANSITIONS } from '../src/state-machine';

describe('complaint state machine', () => {
  it('defines rules for every status and only targets known statuses', () => {
    for (const s of STATUSES) {
      expect(TRANSITIONS[s]).toBeDefined();
      for (const r of TRANSITIONS[s]) expect(STATUSES).toContain(r.to);
    }
  });

  it('allows the full happy path with the right actor at each step', () => {
    expect(checkTransition('DRAFT', 'SUBMITTED', ['OWNER']).ok).toBe(true);
    expect(checkTransition('SUBMITTED', 'UNDER_REVIEW', ['ADMIN']).ok).toBe(true);
    expect(checkTransition('UNDER_REVIEW', 'VERIFIED', ['ADMIN']).ok).toBe(true);
    expect(checkTransition('VERIFIED', 'ASSIGNED', ['ADMIN'], { via: 'assign' }).ok).toBe(true);
    expect(checkTransition('ASSIGNED', 'IN_PROGRESS', ['ASSIGNED_WORKER']).ok).toBe(true);
    expect(checkTransition('IN_PROGRESS', 'RESOLUTION_SUBMITTED', ['ASSIGNED_WORKER'], { via: 'resolve' }).ok).toBe(true);
    expect(checkTransition('RESOLUTION_SUBMITTED', 'RESOLVED', ['ADMIN']).ok).toBe(true);
    expect(checkTransition('RESOLVED', 'CLOSED', ['OWNER']).ok).toBe(true);
  });

  it('rejects skipped steps, wrong actors, missing notes and side-door endpoints', () => {
    expect(checkTransition('SUBMITTED', 'RESOLVED', ['ADMIN'])).toEqual({ ok: false, reason: 'INVALID_TRANSITION' });
    expect(checkTransition('RESOLUTION_SUBMITTED', 'RESOLVED', ['ASSIGNED_WORKER'])).toEqual({
      ok: false,
      reason: 'FORBIDDEN_TRANSITION',
    });
    expect(checkTransition('SUBMITTED', 'REJECTED', ['ADMIN'], { note: '  ' })).toEqual({ ok: false, reason: 'NOTE_REQUIRED' });
    expect(checkTransition('VERIFIED', 'ASSIGNED', ['ADMIN'])).toEqual({ ok: false, reason: 'WRONG_ENDPOINT' });
  });

  it('gives a worker rights only on complaints assigned to them', () => {
    expect(resolveActors({ role: 'FIELD_WORKER', isOwner: false, isAssignedWorker: false })).toEqual([]);
    expect(allowedTransitions('ASSIGNED', resolveActors({ role: 'FIELD_WORKER', isOwner: false, isAssignedWorker: true }))).toEqual([
      'IN_PROGRESS',
    ]);
  });
});

describe('schemas', () => {
  it('rejects unknown keys and operator objects', () => {
    expect(registerSchema.safeParse({ name: 'Asha', email: 'a@example.com', password: 'longenough1', role: 'SUPER_ADMIN' }).success).toBe(false);
    expect(registerSchema.safeParse({ name: 'Asha', email: { $gt: '' }, password: 'longenough1' }).success).toBe(false);
  });
  it('strips control characters and enforces coordinate bounds', () => {
    const base = { title: 'Pothole\u0000 here', description: 'A deep pothole near the bus stop', category: 'ROAD_DAMAGE', severity: 'HIGH', lat: 12.9, lng: 77.5 };
    expect(createComplaintSchema.parse(base).title).toBe('Pothole here');
    expect(createComplaintSchema.safeParse({ ...base, lat: 120 }).success).toBe(false);
  });
  it('holds AI output to a strict contract', () => {
    const good = { category: 'ROAD_DAMAGE', title: 'Large pothole', description: 'Road surface damage.', severity: 'HIGH', confidence: 0.89, suggestedDepartment: 'ROAD_MAINTENANCE', requiresHumanReview: true };
    expect(aiAnalysisSchema.safeParse(good).success).toBe(true);
    expect(aiAnalysisSchema.safeParse({ ...good, confidence: 1.4 }).success).toBe(false);
    expect(aiAnalysisSchema.safeParse({ ...good, category: 'ALIENS' }).success).toBe(false);
    expect(aiAnalysisSchema.safeParse({ ...good, autoApprove: true }).success).toBe(false);
  });
  it('requires closed ward rings', () => {
    const open = { number: 1, name: 'X ward', boundary: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1]]] } };
    expect(wardSchema.safeParse(open).success).toBe(false);
  });
});
