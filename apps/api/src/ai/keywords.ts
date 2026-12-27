import type { Category, Severity } from '@civicsense/shared-types';
import { tokenize } from './embeddings';

/** Stems in English, Kannada and Hindi. Matched against the start of each word, or as a phrase when they contain a space. */
const CATEGORY_TERMS: Record<Exclude<Category, 'OTHER'>, string[]> = {
  ROAD_DAMAGE: ['pothole', 'potholes', 'road damage', 'damaged road', 'broken road', 'crater', 'asphalt', 'tar road', 'road', 'ರಸ್ತೆ', 'ಗುಂಡಿ', 'सड़क', 'गड्ढ'],
  GARBAGE: ['garbage', 'trash', 'waste', 'rubbish', 'litter', 'bin overflow', 'ಕಸ', 'कूड़', 'कचर'],
  WATER_LEAKAGE: ['leak', 'water leak', 'pipe burst', 'burst pipe', 'pipeline', 'ನೀರು ಸೋರಿಕೆ', 'ಸೋರಿಕೆ', 'पानी का रिसाव', 'रिसाव', 'पाइप'],
  STREETLIGHT: ['streetlight', 'street light', 'lamp', 'light not working', 'dark street', 'ಬೀದಿ ದೀಪ', 'ದೀಪ', 'स्ट्रीट लाइट', 'बत्ती', 'लाइट'],
  DRAINAGE: ['drain', 'drainage', 'sewage', 'sewer', 'manhole', 'gutter', 'ಚರಂಡಿ', 'ಒಳಚರಂಡಿ', 'नाली', 'सीवर', 'नाल'],
  INFRASTRUCTURE_DAMAGE: ['bridge', 'flyover', 'bus shelter', 'railing', 'guardrail', 'wall collapse', 'ಸೇತುವೆ', 'पुल'],
  ILLEGAL_DUMPING: ['dumping', 'debris', 'construction waste', 'illegal dump', 'ತ್ಯಾಜ್ಯ ಸುರಿ', 'मलबा'],
  TRAFFIC_SIGNAL: ['traffic signal', 'traffic light', 'signal', 'ಸಿಗ್ನಲ್', 'सिग्नल'],
  FOOTPATH: ['footpath', 'sidewalk', 'pavement', 'paver', 'ಪಾದಚಾರಿ', 'फुटपाथ'],
  ACCESSIBILITY: ['wheelchair', 'ramp', 'accessib', 'tactile', 'disabled', 'ಗಾಲಿಕುರ್ಚಿ', 'व्हीलचेयर', 'रैंप'],
  WATERLOGGING: ['waterlog', 'water logging', 'flood', 'stagnant water', 'inundat', 'ಜಲಾವೃತ', 'ನೀರು ನಿಂತ', 'जलभराव', 'बाढ़'],
  PUBLIC_SPACE: ['park', 'playground', 'garden', 'lake', 'overgrown', 'bench', 'ಉದ್ಯಾನ', 'पार्क', 'उद्यान'],
};
const CRITICAL = ['live wire', 'electrocut', 'collapse', 'open manhole', 'accident', 'injur', 'ಅಪಘಾತ', 'हादस', 'दुर्घटना'];
const HIGH = ['large', 'deep', 'dangerous', 'severe', 'major', 'overflow', 'burst', 'school', 'hospital', 'ಅಪಾಯ', 'ದೊಡ್ಡ', 'खतरनाक', 'बड़ा', 'गहर'];
const LOW = ['small', 'minor', 'slight', 'ಸಣ್ಣ', 'छोट'];

function score(text: string, words: string[], terms: string[]) {
  let s = 0;
  for (const t of terms) {
    if (t.includes(' ')) s += text.includes(t) ? 2 : 0;
    else if (words.some((w) => w.startsWith(t))) s += t === 'road' || t === 'ರಸ್ತೆ' || t === 'सड़क' || t === 'park' ? 0.5 : 1.5;
  }
  return s;
}

export function classifyText(raw: string): { category: Category; severity: Severity; confidence: number; runnerUp: Category | null } {
  const text = raw.normalize('NFKC').toLowerCase();
  const words = tokenize(raw);
  const ranked = (Object.entries(CATEGORY_TERMS) as [Category, string[]][])
    .map(([c, terms]) => ({ c, s: score(text, words, terms.map((t) => t.normalize('NFKC'))) }))
    .sort((a, b) => b.s - a.s);
  const [first, second] = ranked;
  const severity: Severity = score(text, words, CRITICAL) ? 'CRITICAL' : score(text, words, HIGH) ? 'HIGH' : score(text, words, LOW) ? 'LOW' : 'MEDIUM';
  if (!first || first.s === 0) return { category: 'OTHER', severity, confidence: 0.15, runnerUp: null };
  const margin = (first.s - (second?.s ?? 0)) / first.s;
  return {
    category: first.c,
    severity,
    confidence: Math.round(Math.min(0.85, 0.45 + 0.1 * first.s + 0.2 * margin) * 100) / 100,
    runnerUp: second?.s ? second.c : null,
  };
}
