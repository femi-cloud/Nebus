// "See it tonight": where to look for a constellation from a given latitude.
// Pure, no import. Around 9 pm in its best month a constellation is near the highest
// point of its path (it crosses the meridian), due south or due north.

/** Latitudes offered to the player (degrees, north positive). Never sent to the server. */
export const GUIDE_LATITUDES = [50, 30, 10, -10, -30] as const;

export type Facing = 'south' | 'north';

export interface Guide {
  /** False when the figure stays below (or within 5° of) the horizon. */
  visible: boolean;
  /** Highest altitude above the horizon, in degrees (negative: below the horizon). */
  altitude: number;
  /** Direction to face. */
  facing: Facing;
  /** Altitude in closed fists at arm's length (about 10° each). */
  fists: number;
  /** Sentences to show, in order. English. */
  lines: string[];
}

/** "50°N", "10°S". */
export function latitudeLabel(lat: number): string {
  if (lat === 0) return '0°';
  return lat > 0 ? `${lat}°N` : `${-lat}°S`;
}

const FACE: Record<Facing, string> = {
  south: 'Face south: turn to where the sun set, south is on your left.',
  north: 'Face north: turn to where the sun set, north is on your right.',
};

/**
 * Where to look for a figure centered at declination `dec`, from latitude `lat`.
 * Altitude at the meridian = 90 - |lat - dec|, facing south when dec < lat.
 */
export function guideFor(dec: number, lat: number): Guide {
  const altitude = Math.round(90 - Math.abs(lat - dec));
  const facing: Facing = dec < lat ? 'south' : 'north';
  const fists = Math.max(0, Math.round(altitude / 10));

  if (altitude <= 5) {
    return {
      visible: false,
      altitude,
      facing,
      fists: 0,
      lines: [
        `Not visible from around ${latitudeLabel(lat)}: it stays below your horizon.`,
      ],
    };
  }

  let height: string;
  if (altitude > 80) height = 'Look almost straight up.';
  else if (fists <= 1) height = 'Look just above the horizon.';
  else
    height = `Look about ${fists} fists above the horizon (a closed fist at arm’s length covers about 10°).`;

  return {
    visible: true,
    altitude,
    facing,
    fists,
    lines: [FACE[facing], height],
  };
}
