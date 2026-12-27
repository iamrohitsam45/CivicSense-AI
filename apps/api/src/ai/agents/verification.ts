import { CATEGORY_LABELS } from '@civicsense/shared-types';
import { aiVerificationSchema } from '@civicsense/validation';
import { Attachment, Complaint, ResolutionEvidence } from '../../db/models';
import { storage } from '../../storage';
import { imageSimilarity } from '../embeddings';
import { AiUnavailable, aiProvider, runAi } from '../gateway';
import { untrusted, UNTRUSTED_RULE } from '../guard';
import type { MockVerify } from '../providers/mock';

const SYSTEM = `You compare before and after photos of municipal repair work to help an administrator decide.
You advise only; a person makes the final decision. Never state that work is complete or that a place is safe.
Report visible differences, and list anything that suggests the photos show different places or that the issue remains.
Use INCONCLUSIVE when the photos do not allow a judgement.
${UNTRUSTED_RULE}`;

export async function verifyResolution(evidenceId: string) {
  const ev = await ResolutionEvidence.findById(evidenceId);
  if (!ev) return;
  const c = await Complaint.findById(ev.complaint).lean();
  if (!c) return;
  const [before, after] = await Promise.all(
    [ev.before.length ? ev.before : c.photos, ev.after].map((ids) => Attachment.find({ _id: { $in: ids } }).select('+fingerprint').lean()),
  );
  const b = before![0];
  const a = after![0];

  // Deterministic checks run whichever provider is configured.
  const checks: string[] = [];
  if (a && before!.some((x) => x.sha256 === a.sha256)) checks.push('The after photo is the same file as a before photo');
  if (a && (await Attachment.exists({ sha256: a.sha256, _id: { $ne: a._id }, complaint: { $nin: [null, c._id] } }))) {
    checks.push('The after photo was already used on another complaint');
  }

  try {
    const mock: MockVerify = { kind: 'verify', hasBefore: Boolean(b), similarity: a && b ? imageSimilarity(a.fingerprint, b.fingerprint) : null };
    const r = await runAi({
      task: 'verify',
      schema: aiVerificationSchema,
      system: SYSTEM,
      prompt: `Issue type: ${CATEGORY_LABELS[c.category]}.\n${untrusted('report', c.description)}\n${untrusted('worker_notes', ev.notes)}`,
      images: [
        ...(b ? [{ label: 'Before', jpeg: await storage.get(b.key) }] : []),
        ...(a ? [{ label: 'After', jpeg: await storage.get(a.key) }] : []),
      ],
      mock,
    });
    ev.verification = {
      status: 'COMPLETED',
      outcome: checks.length ? 'NEEDS_INSPECTION' : r.data.outcome,
      summary: r.data.summary,
      inconsistencies: [...checks, ...r.data.inconsistencies],
      confidence: r.data.confidence,
      simulated: r.simulated,
    };
  } catch (e) {
    if (!(e instanceof AiUnavailable)) throw e;
    ev.verification = {
      status: 'FAILED',
      outcome: checks.length ? 'NEEDS_INSPECTION' : 'INCONCLUSIVE',
      summary: 'Automatic comparison is unavailable. Review the photos yourself.',
      inconsistencies: checks,
      simulated: aiProvider().simulated,
    };
  }
  await ev.save();
}
