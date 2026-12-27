import type { MapPointDto } from '@civicsense/shared-types';
import sample from '../../../../../datasets/wards.sample.json';

export interface WardShape { name: string; ring: [number, number][]; center: [number, number] }
const LAT0 = 12.985;
const LNG0 = 77.625;
const K = 40;
/** Degrees to scene units, north up. Good enough for one city. */
export const project = (lng: number, lat: number): [number, number] => [(lng - LNG0) * K * Math.cos((LAT0 * Math.PI) / 180), (lat - LAT0) * K];

export const SAMPLE_WARDS: WardShape[] = sample.features.map((f) => ({
  name: f.properties.name.replace(' (sample)', ''),
  ring: f.geometry.coordinates[0]!.map(([x, y]) => project(x!, y!)),
  center: project(f.properties.center[0]!, f.properties.center[1]!),
}));

export function inside([x, y]: [number, number], ring: [number, number][]) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
/** Pulls each corner towards the middle so wards read as separate tiles. */
export const inset = (w: WardShape, k = 0.965) => w.ring.map(([x, y]): [number, number] => [w.center[0] + (x - w.center[0]) * k, w.center[1] + (y - w.center[1]) * k]);

export function wardCounts(points: MapPointDto[]) {
  const xy = points.map((p) => ({ p, at: project(p.lng, p.lat) }));
  return SAMPLE_WARDS.map((w) => {
    const mine = xy.filter(({ at }) => inside(at, w.ring));
    return { name: w.name, open: mine.filter(({ p }) => !p.resolved).length, fixed: mine.filter(({ p }) => p.resolved).length };
  });
}
