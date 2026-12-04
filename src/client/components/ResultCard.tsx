// Result screen: solved figure, stats, rank, streak, share / join / replay.

import {
  formatDuration,
  type ResultResponse,
  type SkyTeaser,
} from '../../shared/api';
import { context, navigateTo } from '@devvit/web/client';
import type { Star } from '../../shared/types';
import { useNow } from '../hooks/useNow';
import { formatCountdown, formatSkyDate } from '../lib/format';
import { figureFromEdges } from '../lib/geometry';
import { DifficultyBars } from './DifficultyBars';
import {
  CheckIcon,
  ClockIcon,
  JoinIcon,
  ReplayIcon,
  ShareIcon,
  SparkIcon,
} from './Icons';
import { MissHistogram } from './MissHistogram';
import { ObserveBlock } from './ObserveBlock';
import { ShapeGlyph } from './ShapeGlyph';

interface ResultCardProps {
  result: ResultResponse;
  stars: readonly Star[];
  clockOffset: number;
  busy: 'hint' | 'share' | 'join' | null;
  /** Receives the click event: Reddit's consent check needs a trusted event. */
  onShare: (event: Event) => void;
  onJoin: (event: Event) => void;
  onReplay: () => void;
  onBlitz: () => void;
  /** This result closes a Blitz run (cleared before the time limit). */
  blitz: boolean;
  /** Reddit refused the subscription: point to Reddit's own Join button instead. */
  joinBlocked: boolean;
  /** Short feedback of the last action (share or join failure), null if none. */
  notice: string | null;
  /** Demo post: Share is shown (it posts nothing), and the standings show if the server sends them. */
  demo: boolean;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-0.5 rounded-2xl border border-edge bg-night px-2 py-2.5">
      <span className="font-display text-3xl font-semibold leading-none">
        {value}
      </span>
      <span className="label text-[13px] text-haze">{label}</span>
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

/** Name of the current subreddit (without "r/"), or null outside Reddit. */
function subredditName(): string | null {
  try {
    return context.subredditName || null;
  } catch {
    return null;
  }
}

/**
 * Opens the subreddit page, which always has Reddit's own Join button (the game's top
 * bar has none on the Android app).
 */
function openSubreddit(name: string): void {
  try {
    navigateTo(`https://www.reddit.com/r/${encodeURIComponent(name)}`);
  } catch {
    window.open(
      `https://www.reddit.com/r/${encodeURIComponent(name)}`,
      '_blank'
    );
  }
}

/** Below this many finishers the misses histogram says nothing useful. */
const MIN_HISTOGRAM_PLAYERS = 5;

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
  // Standings (rank, histogram, streak): ranked runs, or a demo post whose server sends them.
  const standings = ranked || (props.demo && result.rank !== null);
  const credit = creditLine(result);
  const rank = rankLine(result);
  const sub = subredditName();
  const flawless = result.stats.misses === 0 && result.stats.hints === 0;
  const revealDelay = figure.edges.length * 140 + 300;

  return (
    <main className="mx-auto flex min-h-full w-full max-w-md flex-col items-center gap-5 px-4 py-6 animate-fade-in">
      <p className="label text-[13px] text-haze">
        Nebus #{result.number} · {formatSkyDate(result.date)}
        {ranked
          ? ''
          : props.demo
            ? ' · Demo'
            : props.blitz
              ? ' · Blitz cleared'
              : ' · Practice'}
      </p>

      <div className="flex flex-col items-center gap-3">
        <ShapeGlyph
          points={figure.points}
          edges={figure.edges}
          size={168}
          tone="gold"
          animate
        />
        {/* Name and story appear once the figure has drawn itself, like a star chart. */}
        <div
          className="flex flex-col items-center gap-3 animate-fade-in"
          style={{ animationDelay: `${revealDelay}ms` }}
        >
          <h1 className="text-center font-display text-3xl font-semibold leading-tight text-starlight">
            {result.shapeName}
          </h1>
          {flawless && (
            <p className="label flex items-center gap-1.5 rounded-full border border-gold/40 px-3 py-1 text-[13px] text-gold">
              <SparkIcon size={14} />
              Flawless: no miss, no hint
            </p>
          )}
          {credit && <p className="text-xs text-haze">{credit}</p>}
          {result.fact && (
            <p className="max-w-xs text-center text-sm leading-relaxed text-haze">
              {result.fact}
            </p>
          )}
          {result.observe && (
            <div data-tour="observe" className="w-full">
              <ObserveBlock observe={result.observe} />
            </div>
          )}
        </div>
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

      {standings ? (
        <div
          data-tour="standing"
          className="flex w-full flex-col items-center gap-2 rounded-panel border border-edge bg-night px-4 py-3"
        >
          {rank && <p className="text-center text-sm text-starlight">{rank}</p>}
          {result.missHistogram &&
            (result.rank?.players ?? 0) >= MIN_HISTOGRAM_PLAYERS && (
              <MissHistogram
                buckets={result.missHistogram}
                misses={result.stats.misses}
              />
            )}
          <p className="flex items-center gap-2 text-sm text-haze">
            <SparkIcon size={16} className="text-gold" />
            <span>
              Streak{' '}
              <span className="font-display font-semibold text-gold">
                {result.streak}
              </span>
              <span className="mx-2 text-edge">|</span>
              Best{' '}
              <span className="font-display font-semibold text-starlight">
                {result.bestStreak}
              </span>
            </span>
          </p>
          {result.flair && (
            <p className="label text-[13px] text-gold">
              New flair: {result.flair}
            </p>
          )}
        </div>
      ) : (
        <p data-tour="standing" className="text-center text-sm text-haze">
          {props.blitz
            ? `Blitz cleared in ${formatDuration(result.stats.timeMs)}. Practice only: your score and streak are unchanged.`
            : props.demo
              ? 'Demo sky: not ranked. Your score and streak are unchanged.'
              : 'Practice run. Your score and streak are unchanged.'}
        </p>
      )}

      <div className="flex w-full flex-col gap-2">
        {((ranked && result.shareText) || props.demo) &&
          (result.shared && !props.demo ? (
            <p className="flex h-12 items-center justify-center gap-2 rounded-button border border-edge font-medium text-haze">
              <CheckIcon size={18} className="text-gold" />
              Shared in the comments
            </p>
          ) : (
            <button
              type="button"
              onClick={(e) => props.onShare(e.nativeEvent)}
              disabled={busy === 'share'}
              data-tour="share"
              className="flex h-12 items-center justify-center gap-2 press press-gold rounded-button bg-gold font-semibold text-ink disabled:opacity-60"
            >
              <ShareIcon size={18} />
              {busy === 'share' ? 'Sharing…' : 'Share result in comments'}
            </button>
          ))}
        {result.showJoin &&
          props.joinBlocked &&
          (sub ? (
            <button
              type="button"
              onClick={() => openSubreddit(sub)}
              className="flex h-12 items-center justify-center gap-2 press rounded-button border border-edge bg-night font-semibold text-starlight hover:border-haze"
            >
              <JoinIcon size={18} />
              Open r/{sub} to join
            </button>
          ) : (
            <p className="flex min-h-12 items-center justify-center rounded-button border border-edge px-4 py-2 text-center text-sm text-haze">
              Follow the subreddit to get tomorrow’s sky.
            </p>
          ))}
        {result.showJoin && !props.joinBlocked && (
          <button
            type="button"
            onClick={(e) => props.onJoin(e.nativeEvent)}
            disabled={busy === 'join'}
            className="flex h-12 items-center justify-center gap-2 press rounded-button border border-edge bg-night font-semibold text-starlight hover:border-haze disabled:opacity-60"
          >
            <JoinIcon size={18} />
            Join for tomorrow’s sky
          </button>
        )}
        <p
          className="min-h-5 text-center text-sm text-haze"
          role="status"
          aria-live="polite"
        >
          {props.notice}
        </p>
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

      <div
        data-tour="next"
        className="mt-auto flex flex-col items-center gap-2"
      >
        <p className="label text-[13px] text-haze">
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
