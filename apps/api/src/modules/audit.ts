import { AuditLog } from '../db/models';
import { logger } from '../lib/logger';
import type { AuthUser } from './auth.service';

export async function audit(e: {
  actor?: AuthUser | null;
  action: string;
  entity: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
  requestId?: string;
}) {
  const { actor, ...rest } = e;
  try {
    await AuditLog.create({ ...rest, actor: actor?.id ?? null, actorRole: actor?.role ?? 'SYSTEM' });
  } catch (err) {
    logger.error({ err, action: e.action }, 'failed to write audit log');
  }
}
