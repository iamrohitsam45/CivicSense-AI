import type { Category, DuplicateCandidateDto } from '@civicsense/shared-types';
import { Attachment, Complaint, ComplaintEmbedding, type ComplaintDoc } from '../../db/models';
import { distanceMeters, nearFilter, point } from '../../lib/geo';
import { toSummaries } from '../../modules/complaints.serialize';
import { cosine, embedText, imageSimilarity, TEXT_MODEL } from '../embeddings';

export const DUPLICATE_RADIUS_M = 250;
export const DUPLICATE_THRESHOLD = 0.55;
const RECENT_DAYS = 90;
const RELATED: Partial<Record<Category, Category[]>> = {
  GARBAGE: ['ILLEGAL_DUMPING'],
  ILLEGAL_DUMPING: ['GARBAGE'],
  DRAINAGE: ['WATERLOGGING', 'WATER_LEAKAGE'],
  WATERLOGGING: ['DRAINAGE', 'WATER_LEAKAGE'],
  WATER_LEAKAGE: ['WATERLOGGING', 'DRAINAGE'],
  FOOTPATH: ['ACCESSIBILITY', 'ROAD_DAMAGE'],
  ACCESSIBILITY: ['FOOTPATH'],
  ROAD_DAMAGE: ['FOOTPATH'],
};
const WEIGHTS = { distance: 0.35, category: 0.25, text: 0.2, image: 0.1, recency: 0.1 };

export interface DuplicateQuery {
  lat: number;
  lng: number;
  category: Category;
  text: string;
  photoId?: string;
  excludeId?: string;
}
type Signals = DuplicateCandidateDto['signals'];

export function scoreSignals(s: Signals): number {
  const entries = (Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).filter((k) => s[k] !== null);
  const total = entries.reduce((n, k) => n + WEIGHTS[k], 0);
  return Math.round((entries.reduce((n, k) => n + WEIGHTS[k] * (s[k] as number), 0) / total) * 1000) / 1000;
}

/** Recommends possible duplicates. It never merges, hides or deletes a report: an administrator decides. */
export async function findDuplicates(q: DuplicateQuery, limit = 5): Promise<DuplicateCandidateDto[]> {
  const nearby = await Complaint.find({
    location: nearFilter(q.lat, q.lng, DUPLICATE_RADIUS_M),
    status: { $nin: ['DRAFT', 'REJECTED', 'DUPLICATE', 'CLOSED'] },
    deletedAt: null,
    createdAt: { $gte: new Date(Date.now() - RECENT_DAYS * 86_400_000) },
    ...(q.excludeId ? { _id: { $ne: q.excludeId } } : {}),
  })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean<ComplaintDoc[]>();
  if (!nearby.length) return [];

  const [vectors, photo] = await Promise.all([
    ComplaintEmbedding.find({ complaint: { $in: nearby.map((c) => c._id) }, modelId: TEXT_MODEL }).lean(),
    q.photoId ? Attachment.findById(q.photoId).select('+fingerprint').lean() : null,
  ]);
  const byId = new Map(vectors.map((v) => [String(v.complaint), v]));
  const here = point(q.lat, q.lng);
  const text = q.text.trim() ? embedText(q.text) : null;

  const scored = nearby
    .map((c) => {
      const e = byId.get(String(c._id));
      const d = distanceMeters(here, c.location);
      const age = (Date.now() - c.createdAt.getTime()) / 86_400_000;
      const signals: Signals = {
        distance: Math.max(0, 1 - d / DUPLICATE_RADIUS_M),
        category: c.category === q.category ? 1 : RELATED[q.category]?.includes(c.category) ? 0.5 : 0,
        text: text && e ? Math.max(0, cosine(text, e.textVector)) : 0,
        image: photo?.fingerprint?.length && e?.imageVector?.length ? imageSimilarity(photo.fingerprint, e.imageVector) : null,
        recency: Math.max(0, 1 - age / RECENT_DAYS),
      };
      return { c, d, signals, score: scoreSignals(signals) };
    })
    // Proximity alone is not evidence: an unrelated category never qualifies.
    .filter((x) => x.signals.category > 0 && x.score >= DUPLICATE_THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  const summaries = await toSummaries(scored.map((x) => x.c), { publicView: true });
  return scored.map((x, i) => ({
    complaint: summaries[i]!,
    score: x.score,
    distanceMeters: Math.round(x.d / 10) * 10,
    signals: Object.fromEntries(
      Object.entries(x.signals).map(([k, v]) => [k, v === null ? null : Math.round((v as number) * 100) / 100]),
    ) as Signals,
  }));
}

export async function embedComplaint(id: string) {
  const c = await Complaint.findById(id).lean<ComplaintDoc>();
  if (!c) return;
  const photo = c.photos[0] ? await Attachment.findById(c.photos[0]).select('+fingerprint').lean() : null;
  await ComplaintEmbedding.updateOne(
    { complaint: c._id },
    { $set: { modelId: TEXT_MODEL, textVector: embedText(`${c.title} ${c.description}`), imageVector: photo?.fingerprint ?? null } },
    { upsert: true },
  );
}
