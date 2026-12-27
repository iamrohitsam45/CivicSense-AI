import { embedComplaint, findDuplicates } from '../ai/agents/duplicates';
import { suggestRouting } from '../ai/agents/routing';
import { scanSla } from '../ai/agents/sla';
import { verifyResolution } from '../ai/agents/verification';
import { analyzeIssue } from '../ai/agents/vision';
import { env } from '../config/env';
import { AIAnalysis, Attachment, ResolutionEvidence } from '../db/models';
import { logger } from '../lib/logger';
import { sendPush } from '../modules/push';
import { emitToComplaint, emitToUser } from '../realtime';
import { storage } from '../storage';
import type { Handlers } from './index';

async function analyzeImage(analysisId: string) {
  const job = await AIAnalysis.findById(analysisId);
  if (!job || job.status === 'COMPLETED') return;
  const started = Date.now();
  job.status = 'PROCESSING';
  await job.save();
  const owner = String(job.owner);
  emitToUser(owner, 'job:updated', { id: analysisId, status: 'PROCESSING' });
  try {
    const photo = job.photo ? await Attachment.findById(job.photo) : null;
    const jpeg = photo ? await storage.get(photo.key) : undefined;
    const vision = await analyzeIssue({ jpeg, hint: job.hint, language: job.language });
    const hasLocation = job.lat != null && job.lng != null;
    const [routing, duplicates] = await Promise.all([
      suggestRouting({ ...vision.result, lat: job.lat ?? undefined, lng: job.lng ?? undefined }),
      hasLocation
        ? findDuplicates({
            lat: job.lat!,
            lng: job.lng!,
            category: vision.result.category,
            text: `${vision.result.title} ${job.hint || vision.result.description}`,
            photoId: photo ? String(photo._id) : undefined,
          })
        : [],
    ]);
    job.set({
      status: 'COMPLETED',
      result: vision.result,
      provider: vision.provider,
      modelId: vision.model,
      simulated: vision.simulated,
      notice: vision.notice,
      routing,
      duplicates,
      latencyMs: Date.now() - started,
    });
  } catch (err) {
    logger.error({ err, analysisId }, 'analysis failed');
    job.set({ status: 'FAILED', error: 'Analysis failed. You can still fill in the report yourself.' });
  }
  await job.save();
  emitToUser(owner, 'job:updated', { id: analysisId, status: job.status });
}

/** Photos uploaded but never attached to a complaint are removed after the retention window. */
export async function cleanupUploads(now = Date.now()) {
  const old = await Attachment.find({
    complaint: null,
    createdAt: { $lt: new Date(now - env.ORPHAN_UPLOAD_RETENTION_HOURS * 3_600_000) },
  }).limit(500);
  for (const a of old) {
    await storage.remove(a.key);
    await a.deleteOne();
  }
  return old.length;
}

export const handlers: Handlers = {
  'analyze-image': ({ analysisId }) => analyzeImage(analysisId),
  'verify-resolution': async ({ evidenceId }) => {
    await verifyResolution(evidenceId);
    const ev = await ResolutionEvidence.findById(evidenceId).lean();
    if (ev) emitToComplaint(String(ev.complaint), 'complaint:comment', { id: String(ev.complaint) });
  },
  'embed-complaint': ({ complaintId }) => embedComplaint(complaintId),
  'send-push': (data) => sendPush(data),
  'sla-scan': () => scanSla(),
  'cleanup-uploads': () => cleanupUploads(),
};
