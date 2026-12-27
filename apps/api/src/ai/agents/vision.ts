import { CATEGORY_DEPARTMENT, type AiAnalysisResult, type Language } from '@civicsense/shared-types';
import { aiAnalysisSchema } from '@civicsense/validation';
import { sha256 } from '../../lib/crypto';
import { getSettings } from '../../modules/settings';
import { AiUnavailable, aiProvider, runAi } from '../gateway';
import { looksLikeInjection, untrusted, UNTRUSTED_RULE } from '../guard';
import type { MockAnalyze } from '../providers/mock';

const LANGUAGE = { en: 'English', kn: 'Kannada', hi: 'Hindi' } as const;
const SYSTEM = `You are CivicVision, which drafts civic issue reports for Bengaluru residents. A person reviews every draft.
Describe only what is visible in the photo or stated by the citizen. Use wording such as "appears to show".
Do not invent sizes, causes, place names, injuries or history. Do not say whether a place is safe.
Do not describe or identify people, faces or number plates.
If the photo is unclear or unrelated to a civic issue, use category OTHER with confidence below 0.4.
Severity: LOW is cosmetic, MEDIUM is an inconvenience, HIGH is a likely hazard, CRITICAL is an apparent immediate danger.
confidence is your honest probability that the category is right.
${UNTRUSTED_RULE}`;

export interface VisionOutcome {
  result: AiAnalysisResult;
  provider: string;
  model: string;
  simulated: boolean;
  notice?: string;
}

export async function analyzeIssue(input: { jpeg?: Buffer; hint: string; language: Language }): Promise<VisionOutcome> {
  const { aiConfidenceThreshold } = await getSettings();
  try {
    const mock: MockAnalyze = { kind: 'analyze', hint: input.hint, hasImage: Boolean(input.jpeg) };
    const r = await runAi({
      task: 'analyze',
      schema: aiAnalysisSchema,
      system: SYSTEM,
      prompt: `Write title and description in ${LANGUAGE[input.language]}.\n${
        input.hint ? untrusted('citizen_note', input.hint) : 'The citizen added no note.'
      }`,
      images: input.jpeg ? [{ label: 'Photo', jpeg: input.jpeg }] : undefined,
      cacheKey: `${input.language}|${input.hint}|${input.jpeg ? sha256(input.jpeg) : ''}`,
      mock,
    });
    const suspicious = looksLikeInjection(`${input.hint} ${r.data.title} ${r.data.description}`);
    const review = r.data.requiresHumanReview || suspicious || r.data.confidence < aiConfidenceThreshold || r.data.category === 'OTHER';
    return {
      result: {
        ...r.data,
        // Routing follows the configured category map, not the model's opinion.
        suggestedDepartment: CATEGORY_DEPARTMENT[r.data.category],
        requiresHumanReview: review,
      },
      provider: r.provider,
      model: r.model,
      simulated: r.simulated,
      notice: r.simulated
        ? 'Simulated result: demonstration mode reads your description, not the photo.'
        : suspicious
          ? 'This report contains instruction-like text and was flagged for review.'
          : undefined,
    };
  } catch (e) {
    if (!(e instanceof AiUnavailable)) throw e;
    const p = aiProvider();
    return {
      result: {
        category: 'OTHER',
        title: 'Civic issue awaiting classification',
        description: input.hint.trim().length >= 10 ? input.hint.trim().slice(0, 1000) : 'Please describe what you see and choose a category.',
        severity: 'MEDIUM',
        confidence: 0,
        suggestedDepartment: 'PUBLIC_INFRASTRUCTURE',
        requiresHumanReview: true,
      },
      provider: p.name,
      model: p.model,
      simulated: p.simulated,
      notice: 'AI analysis is unavailable right now. Fill in the details yourself and a person will review the report.',
    };
  }
}
