// Soft generated sounds (Web Audio, no file, no network) and haptics.
// One rising pentatonic note per line found, a short arpeggio for the finished figure.
// Off by default when the system asks for reduced motion; the choice is kept per browser.

const STORAGE_KEY = 'nebus:sound';

// C major pentatonic from C5, enough notes for the longest figures.
const SCALE_HZ = [
  523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98,
  1760.0, 2093.0, 2349.32,
];

let audio: AudioContext | null = null;

export function soundPreference(reducedMotion: boolean): boolean {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved !== null) return saved === '1';
  } catch {
    // Storage unavailable: fall back to the default.
  }
  return !reducedMotion;
}

export function saveSoundPreference(on: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? '1' : '0');
  } catch {
    // Not saved: the default applies next time.
  }
}

/** Creates or resumes the audio context. Call from a user gesture (browsers require it). */
export function unlockAudio(): void {
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return;
    audio ??= new Ctor();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    audio = null;
  }
}

function tone(hz: number, startIn: number, duration: number, gain: number) {
  if (!audio || audio.state !== 'running') return;
  const t0 = audio.currentTime + startIn;
  const osc = audio.createOscillator();
  const env = audio.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(hz, t0);
  env.gain.setValueAtTime(0, t0);
  env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(env).connect(audio.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

/** Note of the n-th line found (0-based): the scale rises as the figure grows. */
export function playLine(index: number): void {
  const hz = SCALE_HZ[Math.min(index, SCALE_HZ.length - 1)] ?? 523.25;
  tone(hz, 0, 0.7, 0.07);
  tone(hz * 2, 0, 0.35, 0.015);
}

/** Near miss: a muted low note, a "warmer" cue without sounding like a reward. */
export function playNearMiss(): void {
  tone(392.0, 0, 0.4, 0.035);
}

/** Figure complete: a short rising arpeggio. */
export function playFinale(): void {
  [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) =>
    tone(hz, i * 0.09, 1.4, 0.06)
  );
}

export function vibrate(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Haptics are best effort.
  }
}
