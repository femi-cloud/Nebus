import './index.css';

import { StrictMode, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { showLoginPrompt } from '@devvit/web/client';
import { SoundOffIcon, SoundOnIcon } from './components/Icons';
import { ProgressBar } from './components/ProgressBar';
import { ResultCard } from './components/ResultCard';
import { SkyCanvas } from './components/SkyCanvas';
import { ShapeGlyph } from './components/ShapeGlyph';
import { TopBar } from './components/TopBar';
import { TutorialScreen } from './components/TutorialScreen';
import { BLITZ_MS, useSky, type SkyGame } from './hooks/useSky';
import type { FigureGhost, TourMarks } from './lib/drawSky';
import { TourOverlay } from './tour/TourOverlay';
import { useTour } from './tour/useTour';
import { GHOST_MS } from './lib/theme';

function login(): void {
  try {
    showLoginPrompt();
  } catch {
    // Outside Reddit (mock dev): nothing to open.
  }
}

function LoadingScreen() {
  return (
    <main
      className="flex h-full flex-col items-center justify-center gap-3 px-6"
      aria-busy="true"
    >
      <span className="h-2 w-2 animate-pulse rounded-full bg-starlight" />
      <p className="label animate-pulse text-[13px] text-haze">
        Charting tonight’s sky
      </p>
    </main>
  );
}

function ErrorScreen({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <main className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="label text-[13px] text-haze">Clouds tonight</p>
      <p className="max-w-xs text-sm text-starlight">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="h-11 press rounded-button border border-edge bg-night px-5 font-semibold text-starlight hover:border-haze"
      >
        Try again
      </button>
    </main>
  );
}

/** One short line under the sky: connection state, notice, hint, tutorial. */
function StatusLine({ game }: { game: SkyGame }) {
  let content: ReactNode = null;
  const level1 = game.hints.find((h) => h.level === 1);
  const level2 = game.hints.some((h) => h.level === 2);

  if (game.connection === 'lost') {
    content = (
      <>
        <span>Connection lost.</span>
        <button
          type="button"
          onClick={game.actions.retryConnection}
          className="ml-2 font-semibold text-starlight underline underline-offset-4"
        >
          Retry
        </button>
      </>
    );
  } else if (game.connection === 'retrying') {
    content = 'Reconnecting…';
  } else if (game.notice) {
    content = game.notice;
  } else if (game.phase === 'finale') {
    content = <span className="text-gold">Figure complete</span>;
  } else if (game.blitz && !game.run) {
    content = 'Blitz: 90 seconds. The clock starts on your first touch.';
  } else if (game.showTutorial && !game.stuck && game.hints.length === 0) {
    content = 'Drag to the next star of the figure';
  } else if (game.stuck && game.hints.length === 0) {
    content = 'Stuck? A hint lights up a quarter of the sky';
  } else if (game.stuck && game.hints.length === 1) {
    content = 'Still stuck? A second hint makes one figure star pulse';
  } else if (game.stuck) {
    content = 'Still stuck? The hint button now reveals a line';
  } else if (level2) {
    content = 'Hint: one star of the figure is pulsing';
  } else if (level1 && level1.level === 1) {
    content = `Hint: the figure’s center is in the ${level1.quadrant.replace('-', ' ')} quarter`;
  }

  return (
    <p
      className="flex min-h-6 items-center justify-center text-center text-sm text-haze"
      aria-live="polite"
    >
      {content}
    </p>
  );
}

function PlayScreen({
  game,
  tour,
}: {
  game: SkyGame;
  /** Demo Tour marks on the sky; also frees the top edge for the Skip button. */
  tour: { marks: TourMarks | null } | null;
}) {
  const [ghost, setGhost] = useState<FigureGhost | null>(null);
  const [peek, setPeek] = useState(false);
  const peekTimer = useRef<number | null>(null);
  const sky = game.sky;
  if (!sky) return null;
  const playing = game.run?.status === 'playing';
  const span = sky.shape.span;

  // Tap on the thumbnail: the figure, larger, in a corner of the sky. When the server
  // gives the figure's size, its true-scale outline is also drawn on the sky.
  const showFigure = () => {
    setPeek(true);
    if (peekTimer.current !== null) window.clearTimeout(peekTimer.current);
    peekTimer.current = window.setTimeout(() => setPeek(false), GHOST_MS);
    if (span !== undefined && span > 0) {
      setGhost({
        points: sky.shape.points,
        edges: sky.shape.edges,
        span,
        at: performance.now(),
      });
    }
  };

  return (
    <main
      className={`mx-auto flex h-full w-full max-w-md flex-col gap-3 px-3 pb-4 ${
        tour ? 'pt-14' : 'pt-3'
      }`}
    >
      {!game.isToday && !game.demo && (
        <p className="label rounded-full border border-edge bg-night py-1.5 text-center text-[13px] text-haze">
          Archive sky · practice only
        </p>
      )}
      {game.isToday && game.mode === 'practice' && (
        <p className="label text-center text-[13px] text-haze">
          {game.blitz ? 'Blitz' : 'Practice'} · not ranked
        </p>
      )}

      <TopBar
        shape={sky.shape}
        found={game.foundEdges.length}
        total={game.totalEdges}
        misses={game.misses}
        hintsUsed={game.hints.length}
        hintDisabled={!playing || game.phase !== 'play'}
        hintLoading={game.busy === 'hint'}
        onHint={() => void game.actions.requestHint()}
        hintNudge={game.stuck}
        onShowFigure={showFigure}
        startedAt={game.run?.startedAt ?? null}
        finishedAt={game.run?.finishedAt ?? null}
        clockOffset={game.clockOffset}
        limitMs={game.blitz ? BLITZ_MS : null}
      />

      <div className="relative min-h-0 flex-1">
        <SkyCanvas
          stars={sky.stars}
          foundEdges={game.foundEdges}
          pending={game.pending}
          misses={game.missFlashes}
          hints={game.hints}
          finaleAt={game.finaleAt}
          ghost={ghost}
          tour={tour?.marks ?? null}
          reducedMotion={game.reducedMotion}
          interactive={game.phase === 'play' && !game.veiled}
          onTouch={game.actions.touch}
          onSegment={game.actions.submitSegment}
        />
        {game.veiled && (
          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-panel bg-ink/75 px-6 animate-fade-in"
            role="status"
          >
            <p className="max-w-60 text-center font-display text-xl font-semibold text-starlight">
              Take a breath.
              <span className="mt-1 block font-sans text-sm font-normal text-haze">
                Look for the shape first, then trace.
              </span>
            </p>
          </div>
        )}
        {peek && (
          <div
            className="pointer-events-none absolute left-0 top-0 flex flex-col items-center gap-1 rounded-panel border border-edge bg-night/90 p-3 animate-fade-in"
            role="status"
          >
            <ShapeGlyph
              points={sky.shape.points}
              edges={sky.shape.edges}
              size={128}
              title={`${sky.shape.name}, ${sky.shape.starCount} stars`}
            />
            <span className="label text-[13px] text-haze">
              {span !== undefined && span > 0
                ? 'Real size shown on the sky'
                : `${sky.shape.starCount} stars`}
            </span>
          </div>
        )}
        {!game.user && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
            <button
              type="button"
              onClick={login}
              className="pointer-events-auto h-12 press press-gold rounded-button bg-gold px-6 font-semibold text-ink"
            >
              Log in to play
            </button>
          </div>
        )}
      </div>

      <StatusLine game={game} />
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <ProgressBar found={game.foundEdges.length} total={game.totalEdges} />
        </div>
        <button
          type="button"
          onClick={game.actions.toggleSound}
          aria-label={game.soundOn ? 'Mute sounds' : 'Turn sounds on'}
          aria-pressed={game.soundOn}
          className="-my-3 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-haze transition-colors hover:text-starlight"
        >
          {game.soundOn ? (
            <SoundOnIcon size={18} />
          ) : (
            <SoundOffIcon size={18} />
          )}
        </button>
      </div>
    </main>
  );
}

/** End of a Blitz run that ran out of time. */
function TimeUpScreen({ game }: { game: SkyGame }) {
  const sky = game.sky;
  return (
    <main className="mx-auto flex h-full w-full max-w-md flex-col items-center justify-center gap-5 px-6 text-center animate-fade-in">
      <p className="label text-[13px] text-haze">Blitz · time’s up</p>
      {sky && (
        <ShapeGlyph
          points={sky.shape.points}
          edges={sky.shape.edges}
          size={120}
        />
      )}
      <div>
        <p className="font-display text-5xl font-semibold leading-none">
          {game.foundEdges.length}/{game.totalEdges}
        </p>
        <p className="label mt-1 text-[13px] text-haze">Lines in 1:30</p>
      </div>
      <div className="flex w-full flex-col gap-2">
        <button
          type="button"
          onClick={game.actions.startBlitz}
          className="h-12 press press-gold rounded-button bg-gold font-semibold text-ink"
        >
          Try Blitz again
        </button>
        <button
          type="button"
          onClick={game.actions.replay}
          className="h-11 rounded-button font-medium text-haze hover:text-starlight"
        >
          Practice without the clock
        </button>
      </div>
    </main>
  );
}

function App() {
  const game = useSky();
  const tour = useTour(game);
  return (
    <>
      <Screen game={game} tour={tour} />
      {tour && tour.step.id !== 9 && (
        <TourOverlay
          step={tour.step}
          bubble={tour.bubble}
          starIds={tour.marks?.stars ?? []}
          stars={game.sky?.stars ?? []}
          onAdvance={tour.advance}
          onSkip={tour.skip}
        />
      )}
    </>
  );
}

function Screen({
  game,
  tour,
}: {
  game: SkyGame;
  tour: ReturnType<typeof useTour>;
}) {
  switch (game.phase) {
    case 'loading':
      return <LoadingScreen />;
    case 'error':
      return (
        <ErrorScreen
          message={game.error ?? 'Something went wrong.'}
          onRetry={game.actions.reload}
        />
      );
    case 'tutorial':
      return (
        <TutorialScreen
          reducedMotion={game.reducedMotion}
          onDone={game.actions.finishTutorial}
        />
      );
    case 'timeup':
      return <TimeUpScreen game={game} />;
    case 'result':
      return game.result && game.sky ? (
        // During the Demo Tour, leave the top edge to the Skip button.
        <div className={tour ? 'pt-10' : undefined}>
          <ResultCard
            result={game.result}
            stars={game.sky.stars}
            clockOffset={game.clockOffset}
            busy={game.busy}
            onShare={(e) => void game.actions.share(e)}
            onJoin={(e) => void game.actions.join(e)}
            onReplay={game.actions.replay}
            onBlitz={game.actions.startBlitz}
            blitz={game.blitz}
            joinBlocked={game.joinBlocked}
            notice={game.notice}
            demo={game.demo !== null}
          />
        </div>
      ) : (
        <LoadingScreen />
      );
    default:
      return <PlayScreen game={game} tour={tour} />;
  }
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
