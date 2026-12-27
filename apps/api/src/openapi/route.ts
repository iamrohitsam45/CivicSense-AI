import type { Role } from '@civicsense/shared-types';
import type { Request, RequestHandler, Response, Router } from 'express';
import { z } from 'zod';
import { badRequest } from '../lib/errors';
import { authenticate, requireRole } from '../middleware/auth';
import type { AuthUser } from '../modules/auth.service';

type Schema = z.ZodType | undefined;
type Out<S extends Schema> = S extends z.ZodType ? z.output<S> : undefined;
type Auth = 'required' | 'optional' | 'none';

export interface RouteDef<P extends Schema, Q extends Schema, B extends Schema, A extends Auth> {
  method: 'get' | 'post' | 'patch' | 'put' | 'delete';
  path: string;
  summary: string;
  tag: string;
  auth: A;
  roles?: readonly Role[];
  params?: P;
  query?: Q;
  body?: B;
  status?: number;
  middleware?: RequestHandler[];
  /** Name of the file field for multipart requests. */
  file?: string;
  example?: unknown;
}
export interface Ctx<P extends Schema, Q extends Schema, B extends Schema, A extends Auth> {
  params: Out<P>;
  query: Out<Q>;
  body: Out<B>;
  user: A extends 'required' ? AuthUser : AuthUser | undefined;
  req: Request;
  res: Response;
  requestId: string;
}
export class Reply {
  constructor(readonly data: unknown, readonly meta?: object, readonly status?: number) {}
}
export const registry: (RouteDef<Schema, Schema, Schema, Auth> & { fullPath: string })[] = [];
export const idParams = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id') });

function parse<S extends Schema>(schema: S, value: unknown, where: string): Out<S> {
  if (!schema) return undefined as Out<S>;
  const r = schema.safeParse(value);
  if (!r.success) {
    throw badRequest('VALIDATION_ERROR', 'Some fields are not valid', r.error.issues.map((i) => ({ in: where, field: i.path.join('.'), message: i.message })));
  }
  return r.data as Out<S>;
}

/** One definition gives a route its access rules, validation and documentation, so the three cannot drift apart. */
export function route<P extends Schema = undefined, Q extends Schema = undefined, B extends Schema = undefined, A extends Auth = 'required'>(
  router: Router,
  base: string,
  def: RouteDef<P, Q, B, A>,
  handler: (ctx: Ctx<P, Q, B, A>) => Promise<unknown>,
) {
  registry.push({ ...(def as unknown as RouteDef<Schema, Schema, Schema, Auth>), fullPath: base + def.path });
  const chain: RequestHandler[] = [];
  if (def.auth !== 'none') chain.push(authenticate(def.auth as 'required' | 'optional'));
  if (def.roles) chain.push(requireRole(...def.roles));
  chain.push(...(def.middleware ?? []));
  router[def.method](def.path, ...chain, async (req: Request, res: Response) => {
    const out = await handler({
      params: parse(def.params as P, req.params, 'path'),
      query: parse(def.query as Q, req.query, 'query'),
      body: parse(def.body as B, req.body ?? {}, 'body'),
      user: req.user as Ctx<P, Q, B, A>['user'],
      req,
      res,
      requestId: String(req.id),
    });
    if (res.headersSent) return;
    const r = out instanceof Reply ? out : new Reply(out);
    res.status(r.status ?? def.status ?? 200).json({ success: true, data: r.data ?? null, ...(r.meta ? { meta: r.meta } : {}), requestId: req.id });
  });
}
