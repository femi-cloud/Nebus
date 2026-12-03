// Result screen: solved figure, stats, rank, streak, share / join / replay.

import {
  formatDuration,
  type ResultResponse,
  type SkyTeaser,
} from '../../shared/api';
import type { Star } from '../../shared/types';
import { useNow } from '../hooks/useNow';
import { formatCountdown, formatSkyDate } from '../lib/format';
import { figureFromEdges } from '../lib/geometry';
import { DifficultyBars } from './DifficultyBars';
import { ClockIcon, JoinIcon, ReplayIcon, ShareIcon, SparkIcon } from './Icons';
import { MissHistogram } from './MissHistogram';
import { ShapeGlyph } from './ShapeGlyph';

interface ResultCardProps {
  result: ResultResponse;
  stars: readonly Star[];
  clockOffset: number;
  busy: 'hint' | 'share' | 'join' | null;
  onShare: () => void;
  onJoin: () => void;
  onReplay: () => void;
  onBlitz: () => void;
  /** This result closes a Blitz run (cleared before the time limit). */
  blitz: boolean;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-0.5 rounded-2xl border border-edge bg-night px-2 py-2.5">
      <span className="font-display text-2xl font-bold leading-none">
        {value}
      </span>
      <span className="label-mono text-[10px] text-haze">{label}</span>
    </div>
  );
}

/** Spoiler-free line about tomorrow's sky: figure size and difficulty. */
function TomorrowTeaser({ teaser }: { teaser: SkyTeaser }) {
  return (
    <p className="flex items-center gap-2 text-xs text-haze">
      <span>
        Tomorrow: a figure of{' '}
        <span className="text-starlight">{teaser.starCount} stars</span>
      </span>
      <DifficultyBars level={teaser.difficulty} />
    </p>
  );
}

function creditLine(result: ResultResponse): string | null {
  switch (result.credit.kind) {
    case 'real':
      return 'Real constellation';
    case 'player':
      return `Figure by u/${result.credit.username}`;
    default:
      return null;
  }
}

function rankLine(result: ResultResponse): string | null {
  if (!result.rank) return null;
  if (result.rank.betterThanPct === null)
    return 'You are among the first stargazers today';
  return `Ahead of ${result.rank.betterThanPct}% of today’s stargazers`;
}

export function ResultCard(props: ResultCardProps) {
  const { result, stars, busy } = props;
  const now = useNow(1000);
  const figure = figureFromEdges(stars, result.solution);
  const ranked = result.mode === 'ranked';
  const credit = creditLine(result);
  const rank = rankLine(result);

  return (
    <main className="mx-auto flex min-h-full w-full max-w-md flex-col items-center gap-5 px-4 py-6 animate-fade-in">
      <p className="label-mono text-xs text-haze">
        Nebus #{result.number} · {formatSkyDate(result.date)}
        {ranked ? '' : props.blitz ? ' · Blitz cleared' : ' · Practice'}
      </p>

      <div className="flex flex-col items-center gap-3">
        <ShapeGlyph
          points={figure.points}
          edges={figure.edges}
          size={168}
          tone="gold"
        />
        <h1 className="label-mono text-center text-lg tracking-[0.3em] text-starlight">
          {result.shapeName}
        </h1>
        {credit && <p className="text-xs text-haze">{credit}</p>}
        {result.fact && (
          <p className="max-w-xs text-center text-sm leading-relaxed text-haze">
            {result.fact}
          </p>
        )}
      </div>

      <div className="flex w-full gap-2">
        <Stat label="Time" value={formatDuration(result.stats.timeMs)} />
        <Stat
          label={result.stats.misses === 1 ? 'Miss' : 'Misses'}
          value={`${result.stats.misses}`}
        />
        <Stat
          label={result.stats.hints === 1 ? 'Hint' : 'Hints'}
          value={`${result.stats.hints}`}
        />
      </div>

      {ranked ? (
        <div className="flex w-full flex-col items-center gap-2 rounded-panel border border-edge bg-night px-4 py-3">
          {rank && <p className="text-center text-sm text-starlight">{rank}</p>}
          {result.missHistogram && (
            <MissHistogram
              buckets={result.missHistogram}
              misses={result.stats.misses}
            />
          )}
          <p className="flex items-center gap-2 text-sm text-haze">
            <SparkIcon size={16} className="text-gold" />
            <span>
              Streak{' '}
              <span className="font-display font-bold text-gold">
                {result.streak}
              </span>
              <span className="mx-2 text-edge">|</span>
              Best{' '}
              <span className="font-display font-bold text-starlight">
                {result.bestStreak}
              </span>
            </span>
          </p>
          {result.flair && (
            <p className="label-mono text-[11px] text-gold">
              New flair: {result.flair}
            </p>
          )}
        </div>
      ) : (
        <p className="text-center text-sm text-haze">
          Practice run. Your score and streak are unchanged.
        </p>
      )}

      <div className="flex w-full flex-col gap-2">
        {ranked && result.shareText && (
          <button
            type="button"
            onClick={props.onShare}
            disabled={result.shared || busy === 'share'}
            className="flex h-12 items-center justify-center gap-2 rounded-button bg-gold font-semibold text-ink transition-opacity disabled:opacity-60"
          >
            <ShareIcon size={18} />
            {result.shared
              ? 'Shared in the comments'
              : 'Share result in comments'}
          </button>
        )}
        {result.showJoin && (
          <button
            type="button"
            onClick={props.onJoin}
            disabled={busy === 'join'}
            className="flex h-12 items-center justify-center gap-2 rounded-button border border-edge bg-night font-semibold text-starlight transition-colors hover:border-haze disabled:opacity-60"
          >
            <JoinIcon size={18} />
            Join for tomorrow’s sky
          </button>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={props.onReplay}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-button font-medium text-haze transition-colors hover:text-starlight"
          >
            <ReplayIcon size={18} />
            Replay
          </button>
          <button
            type="button"
            onClick={props.onBlitz}
            aria-label="Blitz: replay against a 90 second clock"
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-button font-medium text-haze transition-colors hover:text-starlight"
          >
            <ClockIcon size={18} />
            Blitz 90 s
          </button>
        </div>
      </div>

      <div className="mt-auto flex flex-col items-center gap-2">
        <p className="label-mono text-xs text-haze">
          Next sky in{' '}
          <span className="text-starlight">
            {formatCountdown(result.nextSkyAt - (now + props.clockOffset))}
          </span>
        </p>
        {result.tomorrow && <TomorrowTeaser teaser={result.tomorrow} />}
      </div>
    </main>
  );
}
