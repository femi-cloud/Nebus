// Card of the figure of the day (splash view): thumbnail, name, star count, difficulty.

import type { Difficulty, ShapePreview } from '../../shared/types';
import { DifficultyBars } from './DifficultyBars';
import { ShapeGlyph } from './ShapeGlyph';

/** One word per difficulty, a night-sky metaphor (shown next to the bars). */
const SKY_WORDS: Record<Difficulty, string> = {
  1: 'Gentle sky',
  2: 'Clear sky',
  3: 'Hazy sky',
  4: 'Deep sky',
};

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
        <p className="label text-[13px] text-haze">Find today’s figure</p>
        <h2 className="truncate font-display text-2xl font-semibold leading-tight">
          {shape.name}
        </h2>
        <div className="mt-1 flex items-center gap-3">
          <span className="label text-[13px] text-haze">
            {shape.starCount} stars
          </span>
          <span className="flex items-center gap-1.5">
            <DifficultyBars level={difficulty} />
            <span className="label text-[13px] text-haze" aria-hidden="true">
              {SKY_WORDS[difficulty]}
            </span>
          </span>
        </div>
      </div>
    </section>
  );
}
