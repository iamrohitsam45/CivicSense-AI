import type { ComplaintStatus } from '@civicsense/shared-types';
import type { ComplaintDoc } from '../db/models';
import type { AuthUser } from './auth.service';

type C = Pick<ComplaintDoc, 'reporter' | 'assignedWorker' | 'status'>;
export const isAdmin = (u?: AuthUser) => u?.role === 'ADMIN' || u?.role === 'SUPER_ADMIN';
export const isOwner = (c: C, u?: AuthUser) => Boolean(u && c.reporter && String(c.reporter) === u.id);
export const isAssignedWorker = (c: C, u?: AuthUser) =>
  Boolean(u && u.role === 'FIELD_WORKER' && c.assignedWorker && String(c.assignedWorker) === u.id);

/** Full detail: exact location, photos and conversation. */
export const hasFullAccess = (c: C, u?: AuthUser) => isAdmin(u) || isOwner(c, u) || isAssignedWorker(c, u);

/** What the public can see at all. Unreviewed reports are visible as text, but their photos are not. */
const HIDDEN_FROM_PUBLIC: ComplaintStatus[] = ['DRAFT', 'REJECTED', 'DUPLICATE'];
export const PUBLIC_STATUS_FILTER = { $nin: HIDDEN_FROM_PUBLIC };
export const isPublic = (c: C) => !HIDDEN_FROM_PUBLIC.includes(c.status);
export const photosReviewed = (s: ComplaintStatus) => !['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'REJECTED', 'DUPLICATE'].includes(s);

export const canView = (c: C, u?: AuthUser) => hasFullAccess(c, u) || isPublic(c);
export const canViewLive = canView;
