/** One pill per line of the figure, gold once found. */
export function ProgressBar({
  found,
  total,
}: {
  found: number;
  total: number;
}) {
  return (
    <div
      role="progressbar"
      aria-label="Lines found"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={found}
      className="flex w-full gap-1.5"
    >
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${
            i < found ? 'bg-gold' : 'bg-edge'
          }`}
        />
      ))}
    </div>
  );
}
