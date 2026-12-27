'use client';
import { CATEGORIES, CATEGORY_DEPARTMENT, CATEGORY_LABELS, type Category, type DepartmentCode } from '@civicsense/shared-types';
import { useState } from 'react';
import { cn } from '@/lib/utils';

const DEPT: Record<DepartmentCode, string> = {
  ROAD_MAINTENANCE: 'Road Maintenance', SOLID_WASTE: 'Solid Waste Management', WATER_SUPPLY: 'Water Supply', ELECTRICAL: 'Street Lighting',
  STORMWATER_DRAINS: 'Storm Water Drains', TRAFFIC_ENGINEERING: 'Traffic Engineering', PARKS_PUBLIC_SPACES: 'Parks & Public Spaces', PUBLIC_INFRASTRUCTURE: 'Public Infrastructure',
};
const HELPS: Partial<Record<Category, string>> = {
  ROAD_DAMAGE: 'A photo from the side shows depth better than one from above.', GARBAGE: 'Mention how many days it has been there.', WATER_LEAKAGE: 'Say whether the water looks clean or dirty.',
  STREETLIGHT: 'Count the lamps that are off, and note a pole number if you see one.', DRAINAGE: 'Say if water is reaching the footpath or homes.', ILLEGAL_DUMPING: 'Photograph the waste, not people or number plates.',
  TRAFFIC_SIGNAL: 'Name the junction and which direction is affected.', FOOTPATH: 'Say if people are having to walk on the road.', ACCESSIBILITY: 'Describe what the barrier stops someone from doing.',
  WATERLOGGING: 'Note when it rained and how long the water stayed.', PUBLIC_SPACE: 'Say which facility is unusable.', INFRASTRUCTURE_DAMAGE: 'Keep your distance and photograph from a safe spot.',
};
export function IssueExplorer() {
  const list = CATEGORIES.filter((c) => c !== 'OTHER');
  const [pick, setPick] = useState<Category>('ROAD_DAMAGE');
  return (
    <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr]">
      <ul className="flex flex-wrap content-start gap-2.5">
        {list.map((c) => (
          <li key={c}>
            <button type="button" aria-pressed={pick === c} onClick={() => setPick(c)} className={cn('rounded-lg border px-4 py-2.5 text-lg font-semibold transition-colors', pick === c ? 'border-brand bg-brand text-brand-ink' : 'bg-surface hover:bg-raised')}>
              {CATEGORY_LABELS[c]}
            </button>
          </li>
        ))}
      </ul>
      <div aria-live="polite" className="self-start border-l-4 border-brand py-1 pl-6">
        <h3 className="text-2xl">{CATEGORY_LABELS[pick]}</h3>
        <p className="mt-2">Goes to <strong>{DEPT[CATEGORY_DEPARTMENT[pick]]}</strong>.</p>
        <p className="mt-2 text-muted">{HELPS[pick]}</p>
      </div>
    </div>
  );
}
