import { type ChatReplyDto, type ChatSourceDto, type Language, STATUS_LABELS, type ComplaintStatus } from '@civicsense/shared-types';
import { aiChatSchema } from '@civicsense/validation';
import { env } from '../../config/env';
import { Complaint, KnowledgeDocument, type KnowledgeDoc } from '../../db/models';
import type { AuthUser } from '../../modules/auth.service';
import { cosine, embedText, tokenize } from '../embeddings';
import { AiUnavailable, aiProvider, runAi } from '../gateway';
import { untrusted, UNTRUSTED_RULE } from '../guard';
import type { MockChat } from '../providers/mock';

const NAMES = { en: 'English', kn: 'Kannada', hi: 'Hindi' } as const;
const DISCLAIMER: Record<Language, string> = {
  en: 'CivicSense AI is an independent project, not a government service. For emergencies call 112.',
  kn: 'CivicSense AI ಸ್ವತಂತ್ರ ಯೋಜನೆ, ಸರ್ಕಾರಿ ಸೇವೆಯಲ್ಲ. ತುರ್ತು ಸಂದರ್ಭದಲ್ಲಿ 112 ಗೆ ಕರೆ ಮಾಡಿ.',
  hi: 'CivicSense AI एक स्वतंत्र परियोजना है, सरकारी सेवा नहीं। आपात स्थिति में 112 पर कॉल करें।',
};
const STATUS_KN: Record<ComplaintStatus, string> = {
  DRAFT: 'ಕರಡು', SUBMITTED: 'ಸಲ್ಲಿಸಲಾಗಿದೆ', UNDER_REVIEW: 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ', VERIFIED: 'ದೃಢೀಕರಿಸಲಾಗಿದೆ', ASSIGNED: 'ನಿಯೋಜಿಸಲಾಗಿದೆ',
  IN_PROGRESS: 'ಕೆಲಸ ನಡೆಯುತ್ತಿದೆ', RESOLUTION_SUBMITTED: 'ಪರಿಹಾರ ಸಲ್ಲಿಸಲಾಗಿದೆ', RESOLVED: 'ಪರಿಹರಿಸಲಾಗಿದೆ', CLOSED: 'ಮುಚ್ಚಲಾಗಿದೆ',
  REOPENED: 'ಮತ್ತೆ ತೆರೆಯಲಾಗಿದೆ', REJECTED: 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ', DUPLICATE: 'ನಕಲು ದೂರು', ESCALATED: 'ಮೇಲಧಿಕಾರಿಗೆ ಕಳುಹಿಸಲಾಗಿದೆ',
};
const STATUS_HI: Record<ComplaintStatus, string> = {
  DRAFT: 'ड्राफ़्ट', SUBMITTED: 'दर्ज', UNDER_REVIEW: 'समीक्षा में', VERIFIED: 'सत्यापित', ASSIGNED: 'सौंपी गई', IN_PROGRESS: 'कार्य जारी',
  RESOLUTION_SUBMITTED: 'समाधान जमा', RESOLVED: 'हल हो गई', CLOSED: 'बंद', REOPENED: 'फिर से खोली गई', REJECTED: 'अस्वीकृत',
  DUPLICATE: 'डुप्लिकेट', ESCALATED: 'उच्च स्तर पर भेजी गई',
};
const statusName = (s: ComplaintStatus, l: Language) => (l === 'kn' ? STATUS_KN[s] : l === 'hi' ? STATUS_HI[s] : STATUS_LABELS[s]);

export function detectLanguage(text: string): Language {
  if (/\p{Script=Kannada}/u.test(text)) return 'kn';
  if (/\p{Script=Devanagari}/u.test(text)) return 'hi';
  return 'en';
}

export async function retrieve(question: string, language: Language, k = 4) {
  const vector = embedText(question);
  type Hit = Pick<KnowledgeDoc, '_id' | 'title' | 'body' | 'url' | 'kind' | 'reviewedAt'> & { score: number };
  if (env.VECTOR_SEARCH === 'atlas') {
    return KnowledgeDocument.aggregate<Hit>([
      { $vectorSearch: { index: 'knowledge_vector', path: 'vector', queryVector: vector, numCandidates: 100, limit: k, filter: { language } } },
      { $project: { title: 1, body: 1, url: 1, kind: 1, reviewedAt: 1, score: { $meta: 'vectorSearchScore' } } },
    ]);
  }
  const terms = new Set(tokenize(question));
  const docs = await KnowledgeDocument.find({ language }).lean();
  return docs
    .map((d): Hit => {
      const title = tokenize(d.title);
      const overlap = title.filter((t) => terms.has(t)).length / Math.max(1, Math.min(title.length, terms.size));
      return { ...d, score: 0.75 * cosine(vector, d.vector) + 0.25 * overlap };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

const TICKET = /\bCS-\d{4}-\d{6}\b/i;
const MY_STATUS = /(my|mine).{0,30}(complaints?|reports?|issues?|status)|status of my|ನನ್ನ ದೂರ|मेरी शिकायत/i;

/** Reads the signed-in user's own complaints in code. The model never receives account data or a way to query it. */
async function accountAnswer(message: string, language: Language, user?: AuthUser): Promise<string | null> {
  const ticket = message.match(TICKET)?.[0]?.toUpperCase();
  if (!ticket && !MY_STATUS.test(message)) return null;
  if (!user) {
    return { en: 'Sign in to check the status of your complaints.', kn: 'ನಿಮ್ಮ ದೂರುಗಳ ಸ್ಥಿತಿ ನೋಡಲು ಸೈನ್ ಇನ್ ಮಾಡಿ.', hi: 'अपनी शिकायतों की स्थिति देखने के लिए साइन इन करें।' }[language];
  }
  const items = await Complaint.find({ reporter: user.id, deletedAt: null, ...(ticket ? { ticket } : {}) })
    .sort({ createdAt: -1 })
    .limit(5)
    .lean();
  if (!items.length) {
    return ticket
      ? { en: `No complaint ${ticket} was found in your account.`, kn: `ನಿಮ್ಮ ಖಾತೆಯಲ್ಲಿ ${ticket} ದೂರು ಸಿಗಲಿಲ್ಲ.`, hi: `आपके खाते में शिकायत ${ticket} नहीं मिली।` }[language]
      : { en: 'You have not reported any issues yet.', kn: 'ನೀವು ಇನ್ನೂ ಯಾವುದೇ ದೂರು ಸಲ್ಲಿಸಿಲ್ಲ.', hi: 'आपने अभी तक कोई शिकायत दर्ज नहीं की है।' }[language];
  }
  return items.map((c) => `${c.ticket} · ${c.title}: ${statusName(c.status, language)}`).join('\n');
}

const SYSTEM = `You are the CivicSense AI assistant for Bengaluru residents.
Answer only from the numbered reference documents. If they do not contain the answer, say so and set grounded to false.
Never invent phone numbers, links, fees, deadlines or procedures. Do not promise outcomes or claim to be a government service.
You cannot change complaints or accounts. List the ids of the documents you relied on in usedSourceIds. Keep answers under 150 words, in plain text.
${UNTRUSTED_RULE}`;

export async function chat(input: {
  message: string;
  language?: Language;
  history: { role: 'user' | 'assistant'; content: string }[];
  user?: AuthUser;
}): Promise<ChatReplyDto> {
  const detected = detectLanguage(input.message);
  const language = detected !== 'en' ? detected : (input.language ?? 'en');
  const base = { language, disclaimer: DISCLAIMER[language] };
  const account = await accountAnswer(input.message, language, input.user);
  if (account) return { ...base, answer: account, basis: 'ACCOUNT_DATA', sources: [], simulated: false };

  // People often type in English whatever their preferred language is, so both are searched.
  const found = await Promise.all([...new Set([language, 'en' as const])].map(async (l) => ({ l, docs: await retrieve(input.message, l) })));
  const { l: docLanguage, docs } = found.reduce((a, b) => ((b.docs[0]?.score ?? 0) > (a.docs[0]?.score ?? 0) ? b : a));
  const extractive = { language: (docs[0]?.score ?? 0) >= 0.16 ? docLanguage : language };
  const ids = docs.map((_, i) => `D${i + 1}`);
  try {
    const mock: MockChat = { kind: 'chat', language, docs: docs.map((d, i) => ({ id: ids[i]!, title: d.title, body: d.body, score: d.score })) };
    const r = await runAi({
      task: 'chat',
      schema: aiChatSchema,
      system: SYSTEM,
      prompt: [
        `Reply in ${NAMES[language]}.`,
        ...docs.map((d, i) => untrusted('reference', `id: ${ids[i]}\ntitle: ${d.title}\n${d.body}`)),
        ...input.history.slice(-6).map((h) => untrusted(`earlier_${h.role}`, h.content)),
        untrusted('question', input.message),
      ].join('\n\n'),
      maxTokens: 1500,
      mock,
    });
    // Citations are rebuilt from our own records, so a model cannot introduce a link.
    const used = docs.filter((_, i) => r.data.usedSourceIds.includes(ids[i]!));
    const sources: ChatSourceDto[] = used.map((d) => ({ title: d.title, url: d.url, kind: d.kind, reviewedAt: new Date(d.reviewedAt).toISOString() }));
    const sourced = r.data.grounded && sources.length > 0;
    return {
      ...base,
      ...(r.simulated ? extractive : {}),
      answer: sourced ? r.data.answer : r.data.answer.replace(/https?:\/\/\S+/g, '[link removed]'),
      basis: sourced ? 'SOURCED' : r.simulated ? 'NO_ANSWER' : 'AI_SUGGESTION',
      sources: sourced ? sources : [],
      simulated: r.simulated,
    };
  } catch (e) {
    if (!(e instanceof AiUnavailable)) throw e;
    const top = docs[0];
    return {
      ...base,
      ...extractive,
      answer: top && top.score >= 0.16 ? top.body : { en: 'The assistant is unavailable right now. Please try again later.', kn: 'ಸಹಾಯಕ ಸದ್ಯ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ನಂತರ ಪ್ರಯತ್ನಿಸಿ.', hi: 'सहायक अभी उपलब्ध नहीं है। कृपया बाद में प्रयास करें।' }[language],
      basis: top && top.score >= 0.16 ? 'SOURCED' : 'NO_ANSWER',
      sources: top && top.score >= 0.16 ? [{ title: top.title, url: top.url, kind: top.kind, reviewedAt: new Date(top.reviewedAt).toISOString() }] : [],
      simulated: aiProvider().simulated,
    };
  }
}
