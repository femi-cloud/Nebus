import { HintIcon } from './Icons';

interface HintButtonProps {
  /** Hints already used (0, 1 or 2). */
  used: number;
  disabled: boolean;
  loading: boolean;
  /** The player seems stuck: the button pulses gently to offer help. */
  nudge?: boolean;
  onClick: () => void;
}

export function HintButton({
  used,
  disabled,
  loading,
  nudge = false,
  onClick,
}: HintButtonProps) {
  const left = Math.max(0, 2 - used);
  const off = disabled || loading || left === 0;
  const glowing = nudge && !off;
  return (
    <button
      type="button"
      onClick={onClick}
      data-tour="hint"
      disabled={off}
      aria-label={left === 0 ? 'No hints left' : `Use a hint, ${left} left`}
      className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-button border bg-night transition-colors enabled:hover:border-haze disabled:text-miss ${
        glowing
          ? 'animate-nudge border-gold text-gold'
          : 'border-edge text-starlight'
      }`}
    >
      <HintIcon size={20} className={loading ? 'animate-pulse' : undefined} />
      <span className="num absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border border-edge bg-ink px-1 text-[10px] text-haze">
        {left}
      </span>
    </button>
  );
}
