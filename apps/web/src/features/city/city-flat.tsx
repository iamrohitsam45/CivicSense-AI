import type { MapPointDto } from '@civicsense/shared-types';
import { inset, project, SAMPLE_WARDS } from './geometry';

/** The same city as the 3D scene, as plain SVG. Used while loading, for reduced motion and on modest devices. */
export function CityFlat({ points }: { points: MapPointDto[] }) {
  return (
    <svg viewBox="-7.2 -6.8 15 14" className="size-full" role="img" aria-label={`Map of Bengaluru sample wards with ${points.length} reports`}>
      <g transform="scale(1,-1)">
        {SAMPLE_WARDS.map((w, i) => (
          <polygon key={w.name} points={inset(w).map((p) => p.join(',')).join(' ')} fill={i % 2 ? '#1a2f6b' : '#16275a'} stroke="#3d5cb8" strokeWidth={0.03} />
        ))}
        {points.slice(0, 400).map((p) => {
          const [x, y] = project(p.lng, p.lat);
          return <circle key={p.id} cx={x} cy={y} r={p.severity === 'CRITICAL' ? 0.13 : 0.085} fill={p.resolved ? '#34d399' : p.severity === 'CRITICAL' ? '#fb7185' : '#7ba4ff'} />;
        })}
      </g>
    </svg>
  );
}
