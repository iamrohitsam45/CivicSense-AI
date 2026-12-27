import type { Role } from '@civicsense/shared-types';
import type { RequestHandler } from 'express';
import { forbidden, unauthorized } from '../lib/errors';
import { authenticateAccessToken, type AuthUser } from '../modules/auth.service';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
      id: string | number | object;
    }
  }
}

const bearer = (h?: string) => (h?.startsWith('Bearer ') ? h.slice(7) : undefined);

/** optional: anonymous is fine, but a token that is present must still be valid. */
export const authenticate =
  (mode: 'required' | 'optional'): RequestHandler =>
  async (req, _res, next) => {
    const token = bearer(req.headers.authorization);
    if (!token) return next(mode === 'required' ? unauthorized() : undefined);
    req.user = await authenticateAccessToken(token);
    next();
  };

export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    next(roles.includes(req.user.role) ? undefined : forbidden());
  };
