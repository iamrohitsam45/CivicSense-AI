import { z } from 'zod';
import { registry } from './route';

const json = (s: z.ZodType) => {
  const { $schema: _, ...rest } = z.toJSONSchema(s, { target: 'draft-2020-12', io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
  return rest;
};
const envelope = { type: 'object', required: ['success', 'data'], properties: { success: { const: true }, data: {}, meta: { type: 'object' }, requestId: { type: 'string' } } };
const err = (description: string) => ({ description, content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } });

export function openApiDocument() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const r of registry) {
    const params = [
      ...[...r.fullPath.matchAll(/:(\w+)/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } })),
      ...(r.query ? Object.entries((json(r.query).properties ?? {}) as Record<string, unknown>).map(([name, schema]) => ({ name, in: 'query', required: false, schema })) : []),
    ];
    const body = r.body ? json(r.body) : undefined;
    const properties = { ...((body?.properties as object) ?? {}), ...(r.file ? { [r.file]: { type: 'string', format: 'binary' } } : {}) };
    (paths[r.fullPath.replace(/:(\w+)/g, '{$1}')] ??= {})[r.method] = {
      tags: [r.tag],
      summary: r.summary,
      description: r.roles ? `Roles: ${r.roles.join(', ')}` : undefined,
      security: r.auth === 'none' ? [] : r.auth === 'optional' ? [{}, { bearer: [] }] : [{ bearer: [] }],
      parameters: params,
      ...(r.file || body
        ? { requestBody: { required: true, content: { [r.file ? 'multipart/form-data' : 'application/json']: { schema: r.file ? { type: 'object', properties } : body, example: r.example } } } }
        : {}),
      responses: {
        [r.status ?? 200]: { description: 'Success', content: { 'application/json': { schema: envelope } } },
        ...(r.body || r.query || r.params ? { 400: err('Validation failed') } : {}),
        ...(r.auth === 'required' ? { 401: err('Not signed in') } : {}),
        ...(r.roles ? { 403: err('Not allowed for this role') } : {}),
        429: err('Rate limited'),
      },
    };
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'CivicSense AI API', version: '0.1.0',
      description: 'Civic issue reporting. An independent demonstration project, not a government service. Browsers keep the refresh token in an httpOnly cookie; native clients send `X-Client: ios` and receive it in the body.',
    },
    servers: [{ url: '/' }],
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas: { Error: { type: 'object', properties: { success: { const: false }, error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' }, details: {} } }, requestId: { type: 'string' } } } },
    },
    paths,
  };
}
