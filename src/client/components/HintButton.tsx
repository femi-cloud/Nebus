import { HintIcon } from './Icons';

interface HintButtonProps {
  /** Hints already used (0, 1 or 2). */
  used: number;
  disabled: boolean;
  loading: boolean;
  onClick: () => void;
}

export function HintButton({
  used,
  disabled,
  loading,
  onClick,
}: HintButtonProps) {
  const left = Math.max(0, 2 - used);
  const off = disabled || loading || left === 0;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={off}
      aria-label={left === 0 ? 'No hints left' : `Use a hint, ${left} left`}
      className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-button border border-edge bg-night text-starlight transition-colors enabled:hover:border-haze disabled:text-miss"
    >
      <HintIcon size={20} className={loading ? 'animate-pulse' : undefined} />
      <span className="label-mono absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border border-edge bg-ink px-1 text-[10px] tracking-normal text-haze">
        {left}
      </span>
    </button>
  );
}
