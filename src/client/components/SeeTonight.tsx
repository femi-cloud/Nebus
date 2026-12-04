// "See it tonight": tells the player where to look for the constellation from their
// latitude. The player picks a latitude band; it stays in this browser, never sent.

import { useState } from 'react';
import { GUIDE_LATITUDES, guideFor, latitudeLabel } from '../../shared/guide';

const STORAGE_KEY = 'nebus:latitude';

function savedLatitude(): number | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const n = raw === null ? NaN : Number(raw);
    return (GUIDE_LATITUDES as readonly number[]).includes(n) ? n : null;
  } catch {
    return null;
  }
}

function saveLatitude(lat: number): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(lat));
  } catch {
    // Not saved: the player picks again next time.
  }
}

interface SeeTonightProps {
  /** Declination of the figure's center, in degrees. */
  dec: number;
  /** One sentence to find it from a well-known neighbor (ObserveInfo.pointer). */
  pointer: string;
}

export function SeeTonight({ dec, pointer }: SeeTonightProps) {
  const [lat, setLat] = useState<number | null>(savedLatitude);
  const guide = lat === null ? null : guideFor(dec, lat);

  const pick = (value: number) => {
    setLat(value);
    saveLatitude(value);
  };

  return (
    <section
      className="flex w-full flex-col gap-3 rounded-panel border border-edge bg-night p-4 text-left"
      aria-labelledby="see-tonight-title"
    >
      <h2
        id="see-tonight-title"
        className="font-display text-lg font-semibold text-starlight"
      >
        See it tonight
      </h2>

      <div>
        <p id="see-tonight-where" className="label mb-2 text-[13px] text-haze">
          Where are you? Pick the closest latitude.
        </p>
        <div
          className="flex gap-1.5"
          role="radiogroup"
          aria-labelledby="see-tonight-where"
        >
          {GUIDE_LATITUDES.map((value) => {
            const on = value === lat;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => pick(value)}
                className={`num h-11 flex-1 rounded-full border text-[13px] transition-colors ${
                  on
                    ? 'border-gold bg-gold text-ink'
                    : 'border-edge text-haze hover:border-haze hover:text-starlight'
                }`}
              >
                {latitudeLabel(value)}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-xs text-haze">
          London 50°N · Cairo 30°N · Lagos 10°N · Lima 10°S · Sydney 30°S
        </p>
      </div>

      {guide && (
        <div className="flex flex-col gap-1.5" aria-live="polite">
          <p className="num text-[11px] uppercase tracking-[0.14em] text-haze">
            Tonight around 9 pm
          </p>
          {guide.lines.map((line) => (
            <p key={line} className="text-sm leading-snug text-starlight">
              {line}
            </p>
          ))}
          {guide.visible && (
            <p className="text-sm leading-snug text-starlight">{pointer}</p>
          )}
        </div>
      )}
    </section>
  );
}
