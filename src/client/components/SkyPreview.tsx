// Static SVG preview of the sky for the splash view (no canvas, no animation loop).

import { SKY_HEIGHT, SKY_WIDTH, type Star } from '../../shared/types';

const RADIUS: Record<Star['mag'], number> = { 1: 3, 2: 2.1, 3: 1.4 };

export function SkyPreview({
  stars,
  className,
}: {
  stars: readonly Star[];
  className?: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${SKY_WIDTH} ${SKY_HEIGHT}`}
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden="true"
    >
      {stars.map((s) => (
        <circle
          key={s.id}
          cx={s.x}
          cy={s.y}
          r={RADIUS[s.mag]}
          fill="var(--color-starlight)"
          fillOpacity={s.mag === 3 ? 0.55 : 0.85}
        />
      ))}
    </svg>
  );
}
