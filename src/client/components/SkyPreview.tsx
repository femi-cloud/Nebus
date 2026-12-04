// Static SVG preview of the sky for the splash view (no canvas, no animation loop).

import { SKY_HEIGHT, SKY_WIDTH, type Star } from '../../shared/types';

// Dot diameter in CSS px. Each star is a zero-length line with a round cap and a
// non-scaling stroke, so its size on screen stays the same however much the sky is zoomed.
const DIAMETER: Record<Star['mag'], number> = { 1: 4.5, 2: 3.2, 3: 2.2 };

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
        <line
          key={s.id}
          x1={s.x}
          y1={s.y}
          x2={s.x}
          y2={s.y}
          stroke="var(--color-starlight)"
          strokeOpacity={s.mag === 3 ? 0.55 : 0.85}
          strokeWidth={DIAMETER[s.mag]}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}
