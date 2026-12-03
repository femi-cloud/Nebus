// Figure drawn as SVG from unit-square points. Light enough for the splash view.

import type { Point } from '../../shared/types';

interface ShapeGlyphProps {
  points: readonly Point[];
  edges: ReadonlyArray<readonly [number, number]>;
  /** Rendered size in CSS px (square). */
  size: number;
  /** gold: found or solved figure. starlight: target to find. */
  tone?: 'gold' | 'starlight';
  /** Accessible name. Omit when a visible text already names the figure. */
  title?: string;
  className?: string;
}

const PAD = 0.12;

export function ShapeGlyph({
  points,
  edges,
  size,
  tone = 'starlight',
  title,
  className,
}: ShapeGlyphProps) {
  const color =
    tone === 'gold' ? 'var(--color-gold)' : 'var(--color-starlight)';
  const labelled = title !== undefined;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`${-PAD} ${-PAD} ${1 + 2 * PAD} ${1 + 2 * PAD}`}
      className={className}
      role={labelled ? 'img' : undefined}
      aria-hidden={labelled ? undefined : true}
      aria-label={title}
    >
      {edges.map(([a, b]) => {
        const pa = points[a];
        const pb = points[b];
        if (!pa || !pb) return null;
        return (
          <line
            key={`${a}-${b}`}
            x1={pa.x}
            y1={pa.y}
            x2={pb.x}
            y2={pb.y}
            stroke={color}
            strokeOpacity={tone === 'gold' ? 1 : 0.7}
            strokeWidth={1.8}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
      {points.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={0.04} fill={color} />
      ))}
    </svg>
  );
}
