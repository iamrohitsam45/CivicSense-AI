import { mkdirSync, writeFileSync } from 'node:fs';
import type { Category } from '@civicsense/shared-types';
import { illustration } from './illustrations';

/** Writes one illustration per category to datasets/sample-images for trying the upload flow. */
const names: Partial<Record<Category, string>> = {
  ROAD_DAMAGE: 'pothole', GARBAGE: 'garbage', WATER_LEAKAGE: 'water-leak', STREETLIGHT: 'streetlight', DRAINAGE: 'blocked-drain', ILLEGAL_DUMPING: 'illegal-dumping',
  TRAFFIC_SIGNAL: 'traffic-signal', FOOTPATH: 'broken-footpath', WATERLOGGING: 'waterlogging', PUBLIC_SPACE: 'overgrown-park', INFRASTRUCTURE_DAMAGE: 'broken-railing',
};
const dir = new URL('../../../../datasets/sample-images/', import.meta.url);
mkdirSync(dir, { recursive: true });
for (const [c, n] of Object.entries(names)) writeFileSync(new URL(`${n}.jpg`, dir), await illustration(c as Category, 42));
writeFileSync(new URL('pothole-fixed.jpg', dir), await illustration('ROAD_DAMAGE', 42, true));
