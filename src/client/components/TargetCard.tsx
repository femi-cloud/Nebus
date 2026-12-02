// Card of the figure of the day (splash view): thumbnail, name, star count, difficulty.

import type { Difficulty, ShapePreview } from '../../shared/types';
import { DifficultyBars } from './DifficultyBars';
import { ShapeGlyph } from './ShapeGlyph';

export function TargetCard({
  shape,
  difficulty,
}: {
  shape: ShapePreview;
  difficulty: Difficulty;
}) {
  return (
    <section className="flex items-center gap-4 rounded-panel border border-edge bg-night p-3">
      <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-edge bg-ink">
        <ShapeGlyph points={shape.points} edges={shape.edges} size={68} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="label-mono text-[11px] text-haze">Find today’s figure</p>
        <h2 className="truncate font-display text-xl font-bold leading-tight">
          {shape.name}
        </h2>
        <div className="mt-1 flex items-center gap-3">
          <span className="label-mono text-[11px] text-haze">
            {shape.starCount} stars
          </span>
          <DifficultyBars level={difficulty} />
        </div>
      </div>
    </section>
  );
}
