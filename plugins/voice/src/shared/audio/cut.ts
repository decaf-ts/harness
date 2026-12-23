/** Samples in one second of the audio the engines take: 16 kHz mono PCM16. */
const RATE = 16_000;
const MAX_PIECE = 20 * RATE;
const SEARCH_FROM = 15 * RATE;
const WINDOW = RATE / 10;
const STEP = RATE / 100;
const OVERLAP_MS = 1000;

/** One piece of a recording, sent to the engine on its own. */
export interface AudioPiece {
  /** 16 kHz mono PCM16 samples, at most 20 seconds, the overlap included. */
  samples: Int16Array;
  /** How much of the start of this piece repeats the end of the one before; 0 when nothing does. */
  overlapMs: number;
}

/**
 * @description Cuts a recording in pieces an engine can take
 * @summary Each piece has at most 20 seconds and is cut in the middle of the quietest 100 ms
 * between its second 15 and its second 20. When even that window is louder than the noise
 * threshold the cut falls inside speech, so the next piece begins 1 second before it.
 * The pieces are copies of the recording.
 * @param {Int16Array} samples - 16 kHz mono PCM16.
 * @param {object} [options] - `noiseThreshold`: RMS from 0 to 1 above which a window is speech, default 0.01.
 * @return {AudioPiece[]} the pieces in order; none for an empty recording.
 * @example
 * ```typescript
 * const pieces = cutAtPauses(recording, { noiseThreshold: settings.noiseGate });
 * ```
 */
export function cutAtPauses(
  samples: Int16Array,
  options: { noiseThreshold?: number } = {}
): AudioPiece[] {
  const threshold = options.noiseThreshold ?? 0.01;
  const pieces: AudioPiece[] = [];
  let start = 0;
  let overlapMs = 0;
  while (samples.length - start > MAX_PIECE) {
    const { cut, rms } = quietest(samples, start);
    pieces.push({ samples: samples.slice(start, cut), overlapMs });
    overlapMs = rms > threshold ? OVERLAP_MS : 0;
    start = cut - (overlapMs * RATE) / 1000;
  }
  if (start < samples.length) pieces.push({ samples: samples.slice(start), overlapMs });
  return pieces;
}

/** Middle and RMS (0 to 1) of the quietest window of the piece that begins at `start`; the last one wins a tie. */
function quietest(samples: Int16Array, start: number): { cut: number; rms: number } {
  let best = Infinity;
  let at = 0;
  for (let from = start + SEARCH_FROM; from + WINDOW <= start + MAX_PIECE; from += STEP) {
    let energy = 0;
    for (let i = from; i < from + WINDOW; i++) energy += samples[i] * samples[i];
    if (energy <= best) {
      best = energy;
      at = from;
    }
  }
  return { cut: at + WINDOW / 2, rms: Math.sqrt(best / WINDOW) / 32768 };
}
