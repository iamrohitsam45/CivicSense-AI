import type { ApiFailure, ApiSuccess, AuthResult, PageMeta } from '@civicsense/shared-types';
import { useAuth } from './auth-store';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: unknown) {
    super(message);
  }
}
type Options = { method?: string; json?: unknown; form?: FormData; signal?: AbortSignal };

async function send(path: string, o: Options, token: string | null): Promise<Response> {
  try {
    return await fetch(`/api/v1${path}`, {
      method: o.method ?? (o.json !== undefined || o.form ? 'POST' : 'GET'),
      credentials: 'same-origin',
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(o.json !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: o.form ?? (o.json !== undefined ? JSON.stringify(o.json) : undefined),
      signal: o.signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, 'NETWORK', 'Cannot reach CivicSense. Check your connection and try again.');
  }
}
async function read<T>(res: Response): Promise<ApiSuccess<T>> {
  const body = (await res.json().catch(() => null)) as ApiSuccess<T> | ApiFailure | null;
  if (body?.success) return body;
  throw new ApiError(res.status, body?.error.code ?? 'UNEXPECTED', body?.error.message ?? 'The server sent an unexpected reply. Try again shortly.', body?.error.details);
}

let refreshing: Promise<string | null> | null = null;
/** Many requests can fail at once when a token expires; they all share one refresh. */
export function refreshSession(): Promise<string | null> {
  refreshing ??= (async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const { data } = await read<AuthResult>(await send('/auth/refresh', { json: {} }, null));
        useAuth.getState().signIn(data);
        return data.accessToken;
      } catch (e) {
        // Another tab rotated the shared cookie a moment ago. The new cookie is already in place.
        if (e instanceof ApiError && e.code === 'REFRESH_IN_PROGRESS' && attempt === 0) {
          await new Promise((r) => setTimeout(r, 300));
          continue;
        }
        if (e instanceof ApiError && e.status !== 401) throw e;
        break;
      }
    }
    useAuth.getState().signOut();
    return null;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function apiFull<T>(path: string, o: Options = {}): Promise<{ data: T; meta?: PageMeta & Record<string, unknown> }> {
  let res = await send(path, o, useAuth.getState().token);
  if (res.status === 401 && useAuth.getState().token && !path.startsWith('/auth/')) {
    // A wrong password on a confirm form is also a 401, but it does not mean the session ended.
    const code = ((await res.clone().json().catch(() => null)) as ApiFailure | null)?.error?.code;
    if (code !== 'INVALID_CREDENTIALS') {
      const token = await refreshSession();
      if (token) res = await send(path, o, token);
    }
  }
  return read<T>(res);
}
export const api = async <T>(path: string, o?: Options) => (await apiFull<T>(path, o)).data;

export async function download(path: string, name: string) {
  let res = await send(path, {}, useAuth.getState().token);
  if (res.status === 401 && (await refreshSession())) res = await send(path, {}, useAuth.getState().token);
  if (!res.ok) await read(res);
  const url = URL.createObjectURL(await res.blob());
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const qs = (o: Record<string, string | number | boolean | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};
