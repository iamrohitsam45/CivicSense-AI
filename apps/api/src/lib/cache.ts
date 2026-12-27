import { redis } from './redis';

const memory = new Map<string, { value: string; expires: number }>();
const MAX_ENTRIES = 1000;

export const cache = {
  async get<T>(key: string): Promise<T | null> {
    const r = redis();
    if (r) {
      const v = await r.get(`cache:${key}`).catch(() => null);
      return v ? (JSON.parse(v) as T) : null;
    }
    const hit = memory.get(key);
    if (!hit || hit.expires < Date.now()) {
      memory.delete(key);
      return null;
    }
    return JSON.parse(hit.value) as T;
  },
  async set(key: string, value: unknown, ttlSeconds: number) {
    const json = JSON.stringify(value);
    const r = redis();
    if (r) {
      await r.set(`cache:${key}`, json, 'EX', ttlSeconds).catch(() => undefined);
      return;
    }
    if (memory.size >= MAX_ENTRIES) memory.delete(memory.keys().next().value!);
    memory.set(key, { value: json, expires: Date.now() + ttlSeconds * 1000 });
  },
  clearMemory: () => memory.clear(),
};
