import sharp from 'sharp';

/**
 * Local, deterministic embeddings. They need no API key and work across English, Kannada and Hindi scripts, but
 * they match on shared words and word fragments, not on meaning. TEXT_MODEL is stored with every vector so a
 * learned model can replace this one and old vectors can be found and rebuilt.
 */
export const TEXT_MODEL = 'local-hash-ngram-v1';
const TEXT_DIMS = 384;

const STOP = new Set(
  'the a an is are was were be to of in on at for and or it this that with near by from my our i we you how do does can what who which when where there has have not'.split(' '),
);

function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function tokenize(text: string): string[] {
  return (text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((t) => !STOP.has(t));
}

export function normalize(v: number[]): number[] {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return n ? v.map((x) => x / n) : v;
}

export function embedText(text: string): number[] {
  const v = new Array<number>(TEXT_DIMS).fill(0);
  const add = (feature: string, weight: number) => {
    const h = fnv(feature);
    v[h % TEXT_DIMS]! += (h & 0x80000000 ? -1 : 1) * weight;
  };
  for (const t of tokenize(text)) {
    add(`w:${t}`, 1);
    const p = `^${t}$`;
    for (let i = 0; i + 3 <= p.length; i++) add(`g:${p.slice(i, i + 3)}`, 0.35);
  }
  return normalize(v);
}

export function cosine(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}

/** 64 difference-hash bits (structure) followed by a 64-bin colour histogram (palette). */
export async function imageFingerprint(jpeg: Buffer): Promise<number[]> {
  const [gray, rgb] = await Promise.all([
    sharp(jpeg).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer(),
    sharp(jpeg).resize(32, 32, { fit: 'fill' }).removeAlpha().raw().toBuffer(),
  ]);
  const bits: number[] = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits.push(gray[y * 9 + x]! > gray[y * 9 + x + 1]! ? 1 : -1);
  const hist = new Array<number>(64).fill(0);
  for (let i = 0; i < rgb.length; i += 3) hist[(rgb[i]! >> 6) * 16 + (rgb[i + 1]! >> 6) * 4 + (rgb[i + 2]! >> 6)]! += 1;
  return [...bits, ...normalize(hist)];
}

export function imageSimilarity(a: number[], b: number[]): number {
  if (a.length !== 128 || b.length !== 128) return 0;
  let same = 0;
  for (let i = 0; i < 64; i++) if (a[i] === b[i]) same++;
  const structure = Math.max(0, (same / 64 - 0.5) * 2); // unrelated images agree on about half the bits
  return 0.6 * structure + 0.4 * cosine(a.slice(64), b.slice(64));
}
