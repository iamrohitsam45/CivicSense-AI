import type { ComplaintStatus, Role } from '@civicsense/shared-types';

/**
 * Who is acting, relative to one complaint. A role alone is not enough: a citizen may only act on
 * their own complaint, and a field worker only on one assigned to them.
 */
export type Actor = 'OWNER' | 'ADMIN' | 'ASSIGNED_WORKER';

interface Rule {
  to: ComplaintStatus;
  by: Actor[];
  /** Reached only through a dedicated endpoint that carries the data the transition needs. */
  via?: 'assign' | 'resolve' | 'merge';
  noteRequired?: boolean;
}

const admin: Actor[] = ['ADMIN'];

export const TRANSITIONS: Record<ComplaintStatus, Rule[]> = {
  DRAFT: [{ to: 'SUBMITTED', by: ['OWNER'] }],
  SUBMITTED: [
    { to: 'UNDER_REVIEW', by: admin },
    { to: 'REJECTED', by: admin, noteRequired: true },
    { to: 'DUPLICATE', by: admin, via: 'merge' },
    { to: 'ESCALATED', by: admin, noteRequired: true },
  ],
  UNDER_REVIEW: [
    { to: 'VERIFIED', by: admin },
    { to: 'REJECTED', by: admin, noteRequired: true },
    { to: 'DUPLICATE', by: admin, via: 'merge' },
    { to: 'ESCALATED', by: admin, noteRequired: true },
  ],
  VERIFIED: [
    { to: 'ASSIGNED', by: admin, via: 'assign' },
    { to: 'REJECTED', by: admin, noteRequired: true },
    { to: 'DUPLICATE', by: admin, via: 'merge' },
    { to: 'ESCALATED', by: admin, noteRequired: true },
  ],
  ASSIGNED: [
    { to: 'IN_PROGRESS', by: ['ASSIGNED_WORKER'] },
    { to: 'ESCALATED', by: admin, noteRequired: true },
  ],
  IN_PROGRESS: [
    { to: 'RESOLUTION_SUBMITTED', by: ['ASSIGNED_WORKER'], via: 'resolve' },
    { to: 'ESCALATED', by: admin, noteRequired: true },
  ],
  RESOLUTION_SUBMITTED: [
    { to: 'RESOLVED', by: admin },
    { to: 'IN_PROGRESS', by: admin, noteRequired: true },
  ],
  RESOLVED: [
    { to: 'CLOSED', by: ['OWNER', 'ADMIN'] },
    { to: 'REOPENED', by: ['OWNER', 'ADMIN'], noteRequired: true },
  ],
  CLOSED: [{ to: 'REOPENED', by: ['OWNER', 'ADMIN'], noteRequired: true }],
  REOPENED: [
    { to: 'UNDER_REVIEW', by: admin },
    { to: 'ASSIGNED', by: admin, via: 'assign' },
  ],
  ESCALATED: [
    { to: 'UNDER_REVIEW', by: admin },
    { to: 'ASSIGNED', by: admin, via: 'assign' },
  ],
  REJECTED: [{ to: 'UNDER_REVIEW', by: admin, noteRequired: true }],
  DUPLICATE: [{ to: 'UNDER_REVIEW', by: admin, noteRequired: true }],
};

export function resolveActors(input: { role: Role; isOwner: boolean; isAssignedWorker: boolean }): Actor[] {
  const actors: Actor[] = [];
  if (input.isOwner) actors.push('OWNER');
  if (input.role === 'ADMIN' || input.role === 'SUPER_ADMIN') actors.push('ADMIN');
  if (input.role === 'FIELD_WORKER' && input.isAssignedWorker) actors.push('ASSIGNED_WORKER');
  return actors;
}

export function findTransition(from: ComplaintStatus, to: ComplaintStatus): Rule | undefined {
  return TRANSITIONS[from].find((r) => r.to === to);
}

export type TransitionCheck =
  | { ok: true; rule: Rule }
  | { ok: false; reason: 'INVALID_TRANSITION' | 'FORBIDDEN_TRANSITION' | 'NOTE_REQUIRED' | 'WRONG_ENDPOINT' };

export function checkTransition(
  from: ComplaintStatus,
  to: ComplaintStatus,
  actors: Actor[],
  opts: { note?: string; via?: Rule['via'] } = {},
): TransitionCheck {
  const rule = findTransition(from, to);
  if (!rule) return { ok: false, reason: 'INVALID_TRANSITION' };
  if (!rule.by.some((a) => actors.includes(a))) return { ok: false, reason: 'FORBIDDEN_TRANSITION' };
  if (rule.via !== opts.via) return { ok: false, reason: 'WRONG_ENDPOINT' };
  if (rule.noteRequired && !opts.note?.trim()) return { ok: false, reason: 'NOTE_REQUIRED' };
  return { ok: true, rule };
}

/** Transitions the viewer can trigger from a plain status button. */
export function allowedTransitions(from: ComplaintStatus, actors: Actor[]): ComplaintStatus[] {
  return TRANSITIONS[from].filter((r) => !r.via && r.by.some((a) => actors.includes(a))).map((r) => r.to);
}

export function requiresNote(from: ComplaintStatus, to: ComplaintStatus): boolean {
  return Boolean(findTransition(from, to)?.noteRequired);
}
