// Inline post preview shown in the feed. Must stay light: SVG only, no canvas loop.

import './index.css';

import { StrictMode, useEffect, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { requestExpandedMode, showLoginPrompt } from '@devvit/web/client';
import { formatDuration, type SkyResponse } from '../shared/api';
import { SparkIcon } from './components/Icons';
import { SkyPreview } from './components/SkyPreview';
import { TargetCard } from './components/TargetCard';
import { api, ApiRequestError } from './lib/api';
import { formatSkyDate } from './lib/format';
import { STEPS, isTourDone, markTourDone } from './tour/steps';
import { TourOverlay } from './tour/TourOverlay';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: SkyResponse };

function openGame(e: MouseEvent<HTMLButtonElement>): void {
  try {
    requestExpandedMode(e.nativeEvent, 'game');
  } catch {
    // Outside Reddit (mock dev): open the game page directly.
    window.location.href = `game.html${window.location.search}`;
  }
}

function login(): void {
  try {
    showLoginPrompt();
  } catch {
    // Outside Reddit: nothing to open.
  }
}

function errorMessage(err: unknown): string {
  if (err instanceof ApiRequestError && err.code === 'NO_SKY_FOR_POST')
    return 'No sky is linked to this post.';
  return 'Can’t reach the sky right now.';
}

/** Below this many finishers the live numbers say nothing (and look empty). */
const MIN_PULSE_PLAYERS = 5;

/** "143 stargazers · median 2:41", or null when there is not enough to show. */
function pulseLine(data: SkyResponse | null): string | null {
  const today = data?.isToday ? data.today : null;
  if (!today || today.players < MIN_PULSE_PLAYERS) return null;
  const median =
    today.medianMs !== null
      ? ` · median ${formatDuration(today.medianMs)}`
      : '';
  return `${today.players} stargazers solved it${median}`;
}

function primaryAction(data: SkyResponse | null): {
  label: string;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
} {
  if (!data) return { label: 'Start observing', onClick: openGame };
  if (!data.user) return { label: 'Log in to play', onClick: login };
  if (data.demo) return { label: 'Start observing', onClick: openGame };
  if (!data.isToday) return { label: 'Play archive sky', onClick: openGame };
  if (data.rankedRun?.status === 'won')
    return { label: 'See your result', onClick: openGame };
  if (data.rankedRun?.status === 'playing')
    return { label: 'Resume observing', onClick: openGame };
  return { label: 'Start observing', onClick: openGame };
}

function Splash() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  const [attempt, setAttempt] = useState(0);
  /** Demo Tour, feed part: step 1 (the card), then step 2 (the Start button). */
  const [tourStep, setTourStep] = useState<1 | 2 | 'done'>(1);

  useEffect(() => {
    let alive = true;
    api.getSky().then(
      (data) => alive && setState({ status: 'ready', data }),
      (err: unknown) =>
        alive && setState({ status: 'error', message: errorMessage(err) })
    );
    return () => {
      alive = false;
    };
  }, [attempt]);

  const retry = () => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  };

  const data = state.status === 'ready' ? state.data : null;
  const action =
    state.status === 'error'
      ? { label: 'Try again', onClick: retry }
      : primaryAction(data);
  const streak = data?.demo ? 0 : (data?.user?.streak ?? 0);
  const pulse = pulseLine(data);
  const touring =
    data?.demo !== undefined &&
    tourStep !== 'done' &&
    !isTourDone(data.sky.date);
  const skipTour = () => {
    if (data) markTourDone(data.sky.date);
    setTourStep('done');
  };
  const onPrimary = (e: MouseEvent<HTMLButtonElement>) => {
    // Step 2 passes when the game opens; the rest of the tour runs in the game view.
    if (touring) setTourStep('done');
    action.onClick(e);
  };

  return (
    <main className="relative flex h-full flex-col overflow-hidden px-4 pb-4 pt-3">
      {data && (
        <SkyPreview
          stars={data.sky.stars}
          className="pointer-events-none absolute inset-0 h-full w-full opacity-50 animate-fade-in"
        />
      )}

      <header className="relative flex items-center justify-between gap-2">
        <p className="flex items-baseline gap-2">
          <span className="font-display text-xl font-semibold text-starlight">
            Nebus
          </span>
          {data && (
            <span className="label text-[13px] text-haze">
              #{data.sky.number} · {formatSkyDate(data.sky.date)}
            </span>
          )}
        </p>
        {streak > 0 && (
          <span
            className="label flex items-center gap-1 rounded-full border border-edge bg-night px-2.5 py-1 text-[13px] text-gold"
            aria-label={`${streak}-day streak`}
          >
            <SparkIcon size={13} />
            {streak}
          </span>
        )}
      </header>

      <div className="relative flex-1" />

      <div className="relative flex flex-col gap-3">
        {data && !data.isToday && !data.demo && (
          <p className="label self-start rounded-full border border-edge bg-night px-3 py-1 text-[13px] text-haze">
            Archive sky
          </p>
        )}
        {pulse && <p className="label text-[13px] text-haze">{pulse}</p>}
        {data ? (
          <div data-tour="card">
            <TargetCard
              shape={data.sky.shape}
              difficulty={data.sky.difficulty}
            />
          </div>
        ) : state.status === 'error' ? (
          <p
            role="alert"
            className="flex h-26.5 items-center justify-center rounded-panel border border-edge bg-night px-4 text-center text-sm text-haze"
          >
            {state.message}
          </p>
        ) : (
          <div
            className="h-26.5 animate-pulse rounded-panel border border-edge bg-night"
            aria-hidden="true"
          />
        )}
        <button
          type="button"
          onClick={onPrimary}
          disabled={state.status === 'loading'}
          data-tour="start"
          className="h-12 press press-gold rounded-button bg-gold font-semibold text-ink disabled:opacity-60"
        >
          {action.label}
        </button>
      </div>

      {touring && (
        <TourOverlay
          step={STEPS[tourStep]}
          bubble={STEPS[tourStep].bubble}
          onAdvance={() => setTourStep(2)}
          onSkip={skipTour}
        />
      )}
    </main>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Splash />
    </StrictMode>
  );
}
