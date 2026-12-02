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
  startedAt: number | null;
  finishedAt: number | null;
  /** serverNow - Date.now(), so the display matches the server clock. */
  clockOffset: number;
}

function Timer({
  startedAt,
  finishedAt,
  clockOffset,
}: Pick<TopBarProps, 'startedAt' | 'finishedAt' | 'clockOffset'>) {
  const running = startedAt !== null && finishedAt === null;
  const now = useNow(250, running);
  const end = finishedAt ?? now + clockOffset;
  const elapsed = startedAt === null ? 0 : Math.max(0, end - startedAt);
  return (
    <span className="label-mono flex items-center gap-1 text-xs tracking-wider text-starlight">
      <ClockIcon size={14} className="text-haze" />
      <span aria-label="Elapsed time">{formatDuration(elapsed)}</span>
    </span>
  );
}

export function TopBar(props: TopBarProps) {
  const { shape, found, total, misses } = props;
  return (
    <header className="flex items-center gap-3 rounded-panel border border-edge bg-night px-3 py-2">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-edge bg-ink">
        <ShapeGlyph points={shape.points} edges={shape.edges} size={36} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-base font-bold leading-tight">{shape.name}</p>
        <p className="label-mono text-[11px] text-haze">
          {found}/{total} lines
        </p>
      </div>
      <div className="flex flex-col items-end gap-0.5">
        <Timer
          startedAt={props.startedAt}
          finishedAt={props.finishedAt}
          clockOffset={props.clockOffset}
        />
        <span
          className="label-mono flex items-center gap-1 text-xs tracking-wider text-haze"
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
        onClick={props.onHint}
      />
    </header>
  );
}
