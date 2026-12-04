// Result screen: where and when to see the real constellation (ResultResponse.observe).

import type { ObserveInfo } from '../../shared/types';
import { formatBestSeen, formatLatitudes } from '../lib/format';
import { SparkIcon } from './Icons';
import { SeeTonight } from './SeeTonight';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3">
      <dt className="num w-20 shrink-0 pt-0.5 text-[11px] uppercase tracking-[0.14em] text-haze">
        {label}
      </dt>
      <dd className="text-sm leading-snug text-starlight">{value}</dd>
    </div>
  );
}

export function ObserveBlock({ observe }: { observe: ObserveInfo }) {
  return (
    <section
      className="flex w-full max-w-xs flex-col items-center gap-3"
      aria-label="See it in the real sky"
    >
      {observe.inSeasonNow && (
        <p className="label flex items-center gap-1.5 rounded-full border border-gold/40 px-3 py-1 text-[13px] text-gold">
          <SparkIcon size={14} />
          In season
        </p>
      )}
      <dl className="flex w-full flex-col gap-1.5 text-left">
        <Row label="Best seen" value={formatBestSeen(observe.bestMonth)} />
        <Row label="Visible" value={formatLatitudes(observe.latitudes)} />
        <Row label="Find it" value={observe.pointer} />
      </dl>
      {observe.inSeasonNow && observe.dec !== undefined && (
        <SeeTonight dec={observe.dec} pointer={observe.pointer} />
      )}
    </section>
  );
}
