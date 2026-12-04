import { formatDuration } from '../../shared/api';
import type { ShapePreview } from '../../shared/types';
import { useNow } from '../hooks/useNow';
import { HintButton } from './HintButton';
import { ClockIcon, MissIcon } from './Icons';
import { ShapeGlyph } from './ShapeGlyph';

interface TopBarProps {
  shape: ShapePreview;
  found: number;
  total: number;
  misses: number;
  hintsUsed: number;
  hintDisabled: boolean;
  hintLoading: boolean;
  onHint: () => void;
  /** Player stuck: the hint button pulses. */
  hintNudge: boolean;
  /** Shows the figure at true size on the sky. Null when the server gives no span. */
  onShowScale: (() => void) | null;
  startedAt: number | null;
  finishedAt: number | null;
  /** serverNow - Date.now(), so the display matches the server clock. */
  clockOffset: number;
  /** Blitz: time limit in ms. The timer then counts down. Null for a normal run. */
  limitMs: number | null;
}

function Timer({
  startedAt,
  finishedAt,
  clockOffset,
  limitMs,
}: Pick<TopBarProps, 'startedAt' | 'finishedAt' | 'clockOffset' | 'limitMs'>) {
  const running = startedAt !== null && finishedAt === null;
  const now = useNow(250, running);
  const end = finishedAt ?? now + clockOffset;
  const elapsed = startedAt === null ? 0 : Math.max(0, end - startedAt);
  if (limitMs !== null) {
    const left = Math.max(0, limitMs - elapsed);
    // Round up so the display reads 0:00 exactly when the time is up.
    const shown = Math.ceil(left / 1000) * 1000;
    return (
      <span
        className={`num flex items-center gap-1 text-xs ${
          left <= 10_000 ? 'font-bold text-starlight' : 'text-starlight'
        }`}
      >
        <ClockIcon
          size={14}
          className={
            left <= 10_000 ? 'animate-pulse text-starlight' : 'text-haze'
          }
        />
        <span aria-label="Time left">{formatDuration(shown)}</span>
      </span>
    );
  }
  return (
    <span className="num flex items-center gap-1 text-xs text-starlight">
      <ClockIcon size={14} className="text-haze" />
      <span aria-label="Elapsed time">{formatDuration(elapsed)}</span>
    </span>
  );
}

export function TopBar(props: TopBarProps) {
  const { shape, found, total, misses } = props;
  return (
    <header className="flex items-center gap-3 rounded-panel border border-edge bg-night px-3 py-2">
      {props.onShowScale ? (
        <button
          type="button"
          onClick={props.onShowScale}
          aria-label="Show the figure at its real size on the sky"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-edge bg-ink transition-colors hover:border-haze"
        >
          <ShapeGlyph points={shape.points} edges={shape.edges} size={36} />
        </button>
      ) : (
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-edge bg-ink">
          <ShapeGlyph points={shape.points} edges={shape.edges} size={36} />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-lg font-semibold leading-tight">
          {shape.name}
        </p>
        <p className="label text-[13px] text-haze">
          {found}/{total} lines
        </p>
      </div>
      <div className="flex flex-col items-end gap-0.5">
        <Timer
          startedAt={props.startedAt}
          finishedAt={props.finishedAt}
          clockOffset={props.clockOffset}
          limitMs={props.limitMs}
        />
        <span
          className="num flex items-center gap-1 text-xs text-haze"
          aria-label={`${misses} ${misses === 1 ? 'miss' : 'misses'}`}
        >
          <MissIcon size={14} />
          {misses}
        </span>
      </div>
      <HintButton
        used={props.hintsUsed}
        disabled={props.hintDisabled}
        loading={props.hintLoading}
        nudge={props.hintNudge}
        onClick={props.onHint}
      />
    </header>
  );
}
