// First-visit tutorial: trace a 3-star figure, then go to today's sky.

import { useTutorial } from '../hooks/useTutorial';
import { TUTORIAL_SHAPE, TUTORIAL_STARS } from '../lib/tutorial';
import { ProgressBar } from './ProgressBar';
import { ShapeGlyph } from './ShapeGlyph';
import { SkyCanvas } from './SkyCanvas';

interface TutorialScreenProps {
  reducedMotion: boolean;
  /** Called by "Play today's sky" and by "Skip". */
  onDone: () => void;
}

const noop = () => {};

export function TutorialScreen({ reducedMotion, onDone }: TutorialScreenProps) {
  const t = useTutorial();

  let message: string;
  if (t.done) message = 'That’s the game: find the figure, trace its lines.';
  else if (t.lastWasMiss)
    message = 'Not a line of the figure. Compare with the card.';
  else if (t.found.length === 0)
    message = 'Drag from the glowing star to the next star of the figure';
  else message = 'One more line';

  return (
    <main className="mx-auto flex h-full w-full max-w-md flex-col gap-3 px-3 pb-4 pt-3">
      <header className="flex items-center gap-3 rounded-panel border border-edge bg-night px-3 py-2">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-edge bg-ink">
          <ShapeGlyph
            points={TUTORIAL_SHAPE.points}
            edges={TUTORIAL_SHAPE.edges}
            size={36}
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="label text-[13px] text-haze">Practice sky</p>
          <p className="truncate font-display text-lg font-semibold leading-tight">
            Find this figure
          </p>
        </div>
        {!t.done && (
          <button
            type="button"
            onClick={onDone}
            className="label h-11 rounded-button px-3 text-[13px] text-haze hover:text-starlight"
          >
            Skip
          </button>
        )}
      </header>

      <div className="relative min-h-0 flex-1">
        <SkyCanvas
          stars={TUTORIAL_STARS}
          foundEdges={t.found}
          pending={[]}
          misses={t.missFlashes}
          hints={t.guide}
          finaleAt={t.finaleAt}
          ghost={null}
          reducedMotion={reducedMotion}
          interactive={!t.done}
          onTouch={noop}
          onSegment={t.submitSegment}
        />
      </div>

      <p
        className={`flex min-h-6 items-center justify-center text-center text-sm ${
          t.done ? 'text-starlight' : 'text-haze'
        }`}
        aria-live="polite"
      >
        {message}
      </p>

      {t.done ? (
        <button
          type="button"
          onClick={onDone}
          className="h-12 press press-gold rounded-button bg-gold font-semibold text-ink animate-fade-in"
        >
          Play today’s sky
        </button>
      ) : (
        <ProgressBar found={t.found.length} total={t.total} />
      )}
    </main>
  );
}
