import { CATEGORY_DEPARTMENT, CATEGORY_LABELS, type Language } from '@civicsense/shared-types';
import { classifyText } from '../keywords';
import type { AiProvider, AiRequest } from '../provider';

export interface MockAnalyze { kind: 'analyze'; hint: string; hasImage: boolean }
export interface MockVerify { kind: 'verify'; similarity: number | null; hasBefore: boolean }
export interface MockChat { kind: 'chat'; language: Language; docs: { id: string; title: string; body: string; score: number }[] }

const NO_ANSWER: Record<Language, string> = {
  en: 'I could not find that in the CivicSense knowledge base. Try rephrasing, or ask about reporting an issue, tracking a complaint, or which department handles a problem.',
  kn: 'ಈ ಮಾಹಿತಿ CivicSense ಜ್ಞಾನಕೋಶದಲ್ಲಿ ಸಿಗಲಿಲ್ಲ. ದೂರು ಸಲ್ಲಿಸುವುದು, ದೂರಿನ ಸ್ಥಿತಿ ಅಥವಾ ಇಲಾಖೆಗಳ ಬಗ್ಗೆ ಕೇಳಿ.',
  hi: 'यह जानकारी CivicSense ज्ञानकोश में नहीं मिली। शिकायत दर्ज करने, उसकी स्थिति या विभागों के बारे में पूछें।',
};

/**
 * Rule-based stand-in for demonstration mode. It never claims to have looked at a photo: classification comes
 * only from the words the citizen typed or spoke, and it says so.
 */
export class MockProvider implements AiProvider {
  readonly name = 'mock';
  readonly model = 'rules-v1';
  readonly simulated = true;

  async complete(req: AiRequest) {
    const m = req.mock as MockAnalyze | MockVerify | MockChat;
    return { json: this.answer(m), usage: { inputTokens: 0, outputTokens: 0 } };
  }

  private answer(m: MockAnalyze | MockVerify | MockChat) {
    if (m.kind === 'analyze') {
      const c = classifyText(m.hint);
      const known = c.category !== 'OTHER';
      const quote = m.hint.trim().slice(0, 600);
      return {
        category: c.category,
        title: known ? `${CATEGORY_LABELS[c.category]} reported by citizen` : 'Civic issue awaiting classification',
        description: quote.length >= 10
          ? `Citizen's description: ${quote}`
          : 'Demonstration mode does not examine photo content. Please describe what you see and choose a category.',
        severity: c.severity,
        confidence: c.confidence,
        suggestedDepartment: CATEGORY_DEPARTMENT[c.category],
        requiresHumanReview: true,
      };
    }
    if (m.kind === 'verify') {
      if (!m.hasBefore || m.similarity === null) {
        return { outcome: 'INCONCLUSIVE', summary: 'There is no before photo to compare against. Check the site or ask for one.', inconsistencies: ['No before photo available'], confidence: 0.2 };
      }
      if (m.similarity > 0.93) {
        return { outcome: 'NEEDS_INSPECTION', summary: 'The before and after photos are almost identical, so no visible change can be confirmed.', inconsistencies: ['Before and after photos look nearly the same'], confidence: 0.6 };
      }
      return { outcome: 'INCONCLUSIVE', summary: 'The photos differ, but demonstration mode cannot judge whether the work is complete. Review them yourself.', inconsistencies: [], confidence: 0.3 };
    }
    const top = m.docs.filter((d) => d.score >= 0.16).slice(0, 1);
    if (!top.length) return { answer: NO_ANSWER[m.language], usedSourceIds: [], grounded: false };
    return { answer: top.map((d) => d.body).join('\n\n'), usedSourceIds: top.map((d) => d.id), grounded: true };
  }
}
