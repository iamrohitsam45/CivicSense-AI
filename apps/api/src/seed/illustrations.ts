import type { Category } from '@civicsense/shared-types';
import sharp from 'sharp';

/** Small seeded generator so every run produces the same data. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const blob = (cx: number, cy: number, rx: number, ry: number, fill: string, r: () => number) => {
  const pts = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    const k = 0.8 + r() * 0.35;
    return `${(cx + Math.cos(a) * rx * k).toFixed(1)},${(cy + Math.sin(a) * ry * k).toFixed(1)}`;
  });
  return `<polygon points="${pts.join(' ')}" fill="${fill}"/>`;
};
const many = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('');

/** Drawn street scenes used instead of real photographs, so no real place or person appears in demo data. */
function scene(category: Category, fixed: boolean, r: () => number): string {
  const x = 330 + r() * 140;
  const road = `<polygon points="180,600 620,600 470,300 330,300" fill="#4b5563"/>${many(4, (i) => `<rect x="${396 - i}" y="${330 + i * 70}" width="${8 + i * 2}" height="${26 + i * 8}" fill="#e5e7eb"/>`)}`;
  const lamp = (on: boolean) => `<rect x="560" y="140" width="10" height="330" fill="#374151"/><rect x="490" y="140" width="80" height="8" fill="#374151"/><ellipse cx="495" cy="154" rx="24" ry="10" fill="${on ? '#fde68a' : '#1f2937'}"/>${on ? '<polygon points="475,160 515,160 590,470 400,470" fill="#fde68a" opacity=".35"/>' : ''}`;
  const water = (y: number, k: number) => blob(400, y, 210 * k, 60 * k, '#60a5fa', r) + blob(420, y + 5, 130 * k, 30 * k, '#93c5fd', r);
  const bags = (n: number) => many(n, (i) => blob(250 + ((i * 53) % 300), 470 + (i % 3) * 30, 34, 28, ['#111827', '#166534', '#7c2d12', '#1d4ed8'][i % 4]!, r));
  const tree = '<rect x="120" y="300" width="22" height="130" fill="#78350f"/><circle cx="131" cy="260" r="70" fill="#15803d"/>';
  switch (category) {
    case 'ROAD_DAMAGE': return road + (fixed ? blob(x, 480, 80, 34, '#374151', r) : blob(x, 480, 86, 38, '#1f2937', r) + blob(x + 6, 486, 58, 22, '#0b0f17', r));
    case 'GARBAGE': return road + '<rect x="560" y="380" width="90" height="120" rx="8" fill="#16a34a"/>' + (fixed ? '' : bags(9));
    case 'ILLEGAL_DUMPING': return tree + (fixed ? '' : bags(5) + many(12, (i) => `<rect x="${260 + i * 24}" y="${430 + (i % 4) * 22}" width="30" height="18" fill="#b45309" transform="rotate(${i * 17} ${270 + i * 24} 440)"/>`));
    case 'WATER_LEAKAGE': return road + '<rect x="200" y="410" width="400" height="34" fill="#64748b"/>' + (fixed ? '' : water(520, 0.7) + '<path d="M400 410 q-30 -90 -60 -100 M400 410 q10 -110 30 -120" stroke="#93c5fd" stroke-width="9" fill="none"/>');
    case 'WATERLOGGING': return road + (fixed ? '' : water(480, 1.4));
    case 'DRAINAGE': return road + '<rect x="250" y="450" width="300" height="60" fill="#1f2937"/>' + many(9, (i) => `<rect x="${262 + i * 32}" y="450" width="8" height="60" fill="#9ca3af"/>`) + (fixed ? '' : bags(3) + water(540, 0.6));
    case 'STREETLIGHT': return `<rect width="800" height="600" fill="#0f172a" opacity=".75"/>${road}${lamp(fixed)}`;
    case 'TRAFFIC_SIGNAL': return road + '<rect x="600" y="180" width="12" height="300" fill="#374151"/><rect x="575" y="120" width="62" height="160" rx="10" fill="#111827"/>' + ['#dc2626', '#f59e0b', '#22c55e'].map((c, i) => `<circle cx="606" cy="${150 + i * 50}" r="18" fill="${fixed && i === 2 ? c : '#374151'}"/>`).join('');
    case 'FOOTPATH':
    case 'ACCESSIBILITY': return `<rect x="0" y="420" width="800" height="180" fill="#9ca3af"/>${many(8, (i) => `<rect x="${i * 100 + 4}" y="430" width="92" height="74" fill="#d1d5db"/>`)}${fixed ? '<rect x="330" y="430" width="140" height="74" fill="#fbbf24"/>' : blob(400, 480, 90, 40, '#57534e', r) + '<rect x="340" y="455" width="70" height="40" fill="#d1d5db" transform="rotate(24 370 470)"/>'}`;
    case 'PUBLIC_SPACE': return tree + '<rect x="380" y="430" width="190" height="16" fill="#92400e"/><rect x="400" y="446" width="10" height="44" fill="#1f2937"/><rect x="540" y="446" width="10" height="44" fill="#1f2937"/>' + (fixed ? '' : many(40, (i) => `<path d="M${180 + i * 14} 560 q6 -${60 + ((i * 37) % 60)} ${(i % 5) * 5} -${90 + ((i * 53) % 50)}" stroke="#4d7c0f" stroke-width="5" fill="none"/>`));
    default: return road + '<rect x="230" y="360" width="340" height="16" fill="#6b7280"/>' + many(8, (i) => `<rect x="${240 + i * 44}" y="376" width="10" height="80" fill="#6b7280" transform="${!fixed && i > 3 && i < 6 ? `rotate(38 ${240 + i * 44} 376)` : ''}"/>`);
  }
}

export async function illustration(category: Category, seed: number, fixed = false): Promise<Buffer> {
  const r = rng(seed);
  const sky = ['#bfdbfe', '#fde68a', '#c7d2fe', '#e2e8f0'][Math.floor(r() * 4)];
  const buildings = many(7, (i) => {
    const h = 90 + r() * 130;
    return `<rect x="${i * 118}" y="${(320 - h).toFixed(0)}" width="104" height="${h.toFixed(0)}" fill="${['#94a3b8', '#a8a29e', '#cbd5e1', '#d6d3d1'][Math.floor(r() * 4)]}"/>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="${sky}"/>${buildings}<rect y="320" width="800" height="280" fill="#a3a380"/>${scene(category, fixed, r)}<rect x="0" y="570" width="800" height="30" fill="#000" opacity=".55"/><text x="12" y="591" font-family="sans-serif" font-size="16" fill="#fff">Demo illustration, not a real photo</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer();
}
