// Distribution of today's misses among ranked finishers. The player's bar is gold.

const LABELS = ['0', '1', '2', '3+'];

interface MissHistogramProps {
  /** Share of today's finishers per bucket, in %: [0 misses, 1, 2, 3 or more]. */
  buckets: readonly number[];
  /** The player's own misses (any value, folded into the 3+ bucket). */
  misses: number;
}

export function MissHistogram({ buckets, misses }: MissHistogramProps) {
  const mine = Math.min(Math.max(misses, 0), LABELS.length - 1);
  const max = Math.max(...buckets, 1);

  return (
    <section className="w-full" aria-labelledby="miss-histogram-title">
      <h2
        id="miss-histogram-title"
        className="label-mono mb-2 text-[11px] text-haze"
      >
        Misses today
      </h2>
      <ul className="flex flex-col gap-1.5">
        {LABELS.map((label, i) => {
          const pct = Math.round(buckets[i] ?? 0);
          const isMine = i === mine;
          return (
            <li
              key={label}
              className="flex items-center gap-2"
              aria-label={`${label} ${label === '1' ? 'miss' : 'misses'}: ${pct}% of players${
                isMine ? ', you' : ''
              }`}
            >
              <span
                className={`label-mono w-6 text-right text-[11px] tracking-normal ${
                  isMine ? 'text-gold' : 'text-haze'
                }`}
                aria-hidden="true"
              >
                {label}
              </span>
              <span
                className="h-4 flex-1 overflow-hidden rounded-full bg-ink"
                aria-hidden="true"
              >
                <span
                  className={`block h-full rounded-full transition-[width] duration-700 ease-out ${
                    isMine ? 'bg-gold' : 'bg-edge'
                  }`}
                  style={{
                    width: `${Math.max((pct / max) * 100, pct > 0 ? 4 : 0)}%`,
                  }}
                />
              </span>
              <span
                className={`label-mono w-9 text-right text-[11px] tracking-normal ${
                  isMine ? 'text-gold' : 'text-haze'
                }`}
                aria-hidden="true"
              >
                {pct}%
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
