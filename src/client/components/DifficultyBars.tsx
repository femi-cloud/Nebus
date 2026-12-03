import type { Difficulty } from '../../shared/types';

/** Difficulty as 4 bars of growing height. */
export function DifficultyBars({ level }: { level: Difficulty }) {
  return (
    <span
      className="inline-flex items-end gap-[3px]"
      role="img"
      aria-label={`Difficulty ${level} of 4`}
    >
      {[1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className={`w-[5px] rounded-full ${i <= level ? 'bg-starlight' : 'bg-edge'}`}
          style={{ height: 6 + i * 3 }}
        />
      ))}
    </span>
  );
}
