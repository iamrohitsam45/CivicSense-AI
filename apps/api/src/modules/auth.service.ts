import type { AuthResult, Language, Role, UserDto } from '@civicsense/shared-types';
import { hash, verify } from '@node-rs/argon2';
import { randomUUID } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import { env } from '../config/env';
import { type DepartmentDoc, Session, User, type UserDoc } from '../db/models';
import { randomToken, sha256 } from '../lib/crypto';
import { conflict, unauthorized } from '../lib/errors';
import { loginGuard } from '../middleware/rate-limit';
import { audit } from './audit';

export interface AuthUser {
  id: string;
  role: Role;
  name: string;
  language: Language;
  departmentId: string | null;
  sessionFamily: string;
}

const key = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
const ISSUER = 'civicsense-api';
const AUDIENCE = 'civicsense';
/** Two tabs refreshing at once is normal; a token replayed later than this is treated as theft. */
const REUSE_GRACE_MS = 10_000;

// argon2id is the library default algorithm; parameters follow the OWASP minimum recommendation.
const argon = env.isTest ? { memoryCost: 1024, timeCost: 1, parallelism: 1 } : { memoryCost: 19_456, timeCost: 2, parallelism: 1 };
export const hashPassword = (p: string) => hash(p, argon);
export const verifyPassword = (h: string, p: string) => verify(h, p);
const dummyHash = hashPassword(randomToken());

export function toUserDto(u: UserDoc): UserDto {
  const d = u.department as unknown as DepartmentDoc | null;
  return {
    id: String(u._id),
    name: u.name,
    email: u.email,
    role: u.role,
    language: u.language,
    department: d && 'code' in d ? { id: String(d._id), code: d.code, name: d.name } : null,
    isDemo: u.isDemo,
    isActive: u.isActive,
    createdAt: u.createdAt.toISOString(),
  };
}

async function issue(user: UserDoc, family: string): Promise<AuthResult> {
  const refreshToken = randomToken(48);
  await Session.create({
    user: user._id,
    family,
    tokenHash: sha256(refreshToken),
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
  });
  const accessToken = await new SignJWT({ fam: family })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(user._id))
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(key);
  return { user: toUserDto(user), accessToken, refreshToken, expiresIn: env.ACCESS_TOKEN_TTL_SECONDS };
}

export async function register(input: { name: string; email: string; password: string; language: Language }) {
  if (await User.exists({ email: input.email })) {
    throw conflict('EMAIL_IN_USE', 'An account with this email already exists');
  }
  const user = await User.create({
    name: input.name,
    email: input.email,
    language: input.language,
    role: 'CITIZEN',
    passwordHash: await hashPassword(input.password),
  });
  return issue(user, randomUUID());
}

export async function login(email: string, password: string, ip: string, requestId?: string) {
  const guardKey = `${sha256(email).slice(0, 24)}:${ip}`;
  await loginGuard.assertAllowed(guardKey);
  const user = await User.findOne({ email, deletedAt: null }).select('+passwordHash').populate('department');
  // Verify against a dummy hash for unknown emails so response time does not reveal which accounts exist.
  const ok = await verifyPassword(user?.passwordHash ?? (await dummyHash), password).catch(() => false);
  if (!user || !ok || !user.isActive) {
    await loginGuard.fail(guardKey);
    await audit({ action: 'auth.login_failed', entity: 'User', entityId: user ? String(user._id) : undefined, requestId });
    throw unauthorized('Email or password is incorrect', 'INVALID_CREDENTIALS');
  }
  await loginGuard.clear(guardKey);
  return issue(user, randomUUID());
}

export async function refresh(token: string | undefined): Promise<AuthResult> {
  if (!token) throw unauthorized('No active session', 'NO_SESSION');
  const now = new Date();
  // Atomic claim: only one caller can rotate a given token.
  const session = await Session.findOneAndUpdate(
    { tokenHash: sha256(token), rotatedAt: null, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { rotatedAt: now } },
  );
  if (!session) {
    const old = await Session.findOne({ tokenHash: sha256(token) });
    if (old?.rotatedAt && !old.revokedAt) {
      if (now.getTime() - old.rotatedAt.getTime() < REUSE_GRACE_MS) {
        throw conflict('REFRESH_IN_PROGRESS', 'This session was just refreshed. Retry with the new token.');
      }
      await revokeFamily(old.family);
      await audit({ action: 'auth.refresh_reuse_detected', entity: 'User', entityId: String(old.user) });
    }
    throw unauthorized('Session expired. Sign in again.', 'SESSION_EXPIRED');
  }
  const user = await User.findOne({ _id: session.user, isActive: true, deletedAt: null }).populate('department');
  if (!user) {
    await revokeFamily(session.family);
    throw unauthorized('Session expired. Sign in again.', 'SESSION_EXPIRED');
  }
  return issue(user, session.family);
}

export const revokeFamily = (family: string) =>
  Session.updateMany({ family, revokedAt: null }, { $set: { revokedAt: new Date() } });
export const revokeAllSessions = (userId: string, exceptFamily?: string) =>
  Session.updateMany(
    { user: userId, revokedAt: null, ...(exceptFamily ? { family: { $ne: exceptFamily } } : {}) },
    { $set: { revokedAt: new Date() } },
  );

export async function logout(token: string | undefined, family?: string) {
  const f = family ?? (token ? (await Session.findOne({ tokenHash: sha256(token) }))?.family : undefined);
  if (f) await revokeFamily(f);
}

/** The account and session are checked on every request, so logout, role changes and suspension apply at once. */
export async function authenticateAccessToken(token: string): Promise<AuthUser> {
  let sub: string;
  let fam: string;
  try {
    const { payload } = await jwtVerify(token, key, { issuer: ISSUER, audience: AUDIENCE, algorithms: ['HS256'] });
    sub = String(payload.sub);
    fam = String(payload.fam);
  } catch {
    throw unauthorized('Access token is invalid or expired', 'INVALID_TOKEN');
  }
  const [user, live] = await Promise.all([
    User.findOne({ _id: sub, isActive: true, deletedAt: null }).lean(),
    Session.exists({ family: fam, user: sub, revokedAt: null }),
  ]);
  if (!user || !live) throw unauthorized('Session has ended', 'INVALID_TOKEN');
  return {
    id: String(user._id),
    role: user.role,
    name: user.name,
    language: user.language,
    departmentId: user.department ? String(user.department) : null,
    sessionFamily: fam,
  };
}

export async function assertPassword(userId: string, password: string) {
  const guardKey = `reauth:${userId}`;
  await loginGuard.assertAllowed(guardKey);
  const u = await User.findById(userId).select('+passwordHash');
  if (!u) throw unauthorized();
  if (!(await verifyPassword(u.passwordHash, password))) {
    await loginGuard.fail(guardKey);
    throw unauthorized('Password is incorrect', 'INVALID_CREDENTIALS');
  }
  await loginGuard.clear(guardKey);
  return u;
}
