// Inline post preview shown in the feed. Must stay light: SVG only, no canvas loop.

import './index.css';

import { StrictMode, useEffect, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { requestExpandedMode, showLoginPrompt } from '@devvit/web/client';
import type { SkyResponse } from '../shared/api';
import { SparkIcon } from './components/Icons';
import { SkyPreview } from './components/SkyPreview';
import { TargetCard } from './components/TargetCard';
import { api } from './lib/api';
import { formatSkyDate } from './lib/format';

type LoadState =
  | { status: 'loading' }
  | { status: 'error' }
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

function primaryAction(data: SkyResponse | null): {
  label: string;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
} {
  if (!data) return { label: 'Start observing', onClick: openGame };
  if (!data.user) return { label: 'Log in to play', onClick: login };
  if (!data.isToday) return { label: 'Play archive sky', onClick: openGame };
  if (data.rankedRun?.status === 'won')
    return { label: 'See your result', onClick: openGame };
  if (data.rankedRun?.status === 'playing')
    return { label: 'Resume observing', onClick: openGame };
  return { label: 'Start observing', onClick: openGame };
}

function Splash() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    api.getSky().then(
      (data) => alive && setState({ status: 'ready', data }),
      () => alive && setState({ status: 'error' })
    );
    return () => {
      alive = false;
    };
  }, []);

  const data = state.status === 'ready' ? state.data : null;
  const action = primaryAction(data);
  const streak = data?.user?.streak ?? 0;

  return (
    <main className="relative flex h-full flex-col overflow-hidden px-4 pb-4 pt-3">
      {data && (
        <SkyPreview
          stars={data.sky.stars}
          className="pointer-events-none absolute inset-0 h-full w-full opacity-50 animate-fade-in"
        />
      )}

      <header className="relative flex items-center justify-between gap-2">
        <p className="label-mono text-xs text-starlight">
          Nebus
          {data && (
            <span className="text-haze">
              {' '}
              #{data.sky.number} · {formatSkyDate(data.sky.date)}
            </span>
          )}
        </p>
        {streak > 0 && (
          <span
            className="label-mono flex items-center gap-1 rounded-full border border-edge bg-night px-2.5 py-1 text-[11px] text-gold"
            aria-label={`${streak}-day streak`}
          >
            <SparkIcon size={13} />
            {streak}
          </span>
        )}
      </header>

      <div className="relative flex-1" />

      <div className="relative flex flex-col gap-3">
        {data && !data.isToday && (
          <p className="label-mono self-start rounded-full border border-edge bg-night px-3 py-1 text-[11px] text-haze">
            Archive sky
          </p>
        )}
        {data ? (
          <TargetCard shape={data.sky.shape} difficulty={data.sky.difficulty} />
        ) : (
          <div
            className={`h-[106px] rounded-panel border border-edge bg-night ${
              state.status === 'loading' ? 'animate-pulse' : ''
            }`}
            aria-hidden="true"
          />
        )}
        <button
          type="button"
          onClick={action.onClick}
          disabled={state.status === 'loading'}
          className="h-12 rounded-button bg-gold font-semibold text-ink transition-opacity disabled:opacity-60"
        >
          {action.label}
        </button>
      </div>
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
