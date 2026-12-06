import { HintIcon } from './Icons';

interface HintButtonProps {
  /** Hints already used: 0, 1, 2, then one more per revealed line. */
  used: number;
  disabled: boolean;
  loading: boolean;
  /** The player seems stuck: the button pulses gently to offer help. */
  nudge?: boolean;
  onClick: () => void;
}

/**
 * Two hints (a quarter, then a pulsing star), then the button reveals one line of the
 * figure per tap, as often as needed: it never runs out.
 */
export function HintButton({
  used,
  disabled,
  loading,
  nudge = false,
  onClick,
}: HintButtonProps) {
  const left = Math.max(0, 2 - used);
  const reveal = left === 0;
  const off = disabled || loading;
  const glowing = nudge && !off;
  return (
    <button
      type="button"
      onClick={onClick}
      data-tour="hint"
      disabled={off}
      aria-label={
        reveal ? 'Reveal one line of the figure' : `Use a hint, ${left} left`
      }
      className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-button border bg-night transition-colors enabled:hover:border-haze disabled:text-miss ${
        glowing
          ? 'animate-nudge border-gold text-gold'
          : 'border-edge text-starlight'
      }`}
    >
      <HintIcon size={20} className={loading ? 'animate-pulse' : undefined} />
      <span className="num absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border border-edge bg-ink px-1 text-[10px] text-haze">
        {reveal ? <RevealGlyph /> : left}
      </span>
    </button>
  );
}

/** Badge once the two hints are used: a short line between two stars. */
function RevealGlyph() {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 10 10"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M2 8 L8 2" />
      <circle cx="2" cy="8" r="1" fill="currentColor" stroke="none" />
      <circle cx="8" cy="2" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}
