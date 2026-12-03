/**
 * The hall: the music heard in a room, as a choir is heard in a church, not dry in the listener's ear (the owner, 2
 * December 2026, after asking where to buy a better choir sound: "do the free improvement now"). A reverb made here,
 * from numbers, so there's no file to download: `hallImpulse` is how a room answers a single clap (a short gap,
 * then a wash of echoes dying away over about two seconds, the high notes first, as walls and people take them), and
 * the player's convolver plays every note through it (src/audio/engine.ts). How much of each sound goes to the hall:
 * `HALL_SEND`, the choir most, the piano and the synth least, so the notes stay clear to learn from.
 */
import type { AudioContextLike, AudioNodeLike } from './types';

/** How long the room rings, in seconds, until a note has died away by 60 dB: a mid-sized church. */
export const HALL_RT60 = 1.8;
/** The room's answer, in seconds: as long as it's heard. */
export const HALL_S = 2;
/** The gap before the first echoes come back, in seconds: the walls a few metres away. */
export const HALL_GAP_S = 0.018;

/**
 * How much of each sound goes to the hall (the part's level times this): about 9 dB under the dry sound for the
 * choir, 16 dB for the synth.
 */
export const HALL_SEND: Readonly<Record<string, number>> = {
  synth: 0.16,
  piano: 0.2,
  strings: 0.3,
  choir: 0.36,
  'choir-old': 0.3,
  // The sol-fa voice a little drier than the choir, so each name is heard clearly.
  solfa: 0.24,
  // A song sung with its words (sung-words.ts): as dry as the names, so the words are clear.
  words: 0.24,
  organ: 0.34,
  trumpet: 0.26,
  timpani: 0.26,
};

/**
 * How the room answers a clap, left and right: silence for `HALL_GAP_S`, then noise fading in over 8 ms and dying
 * away by 60 dB over `rt60`, made darker as it goes (a low-pass falling from about 7 kHz to 1.2 kHz). The two sides are
 * different noise, so the hall sounds wide. The same every time (its own random numbers), and as loud as what goes
 * in: each side's energy is 1 (the convolver mustn't scale it again: `normalize` off).
 */
export function hallImpulse(sampleRate: number, length = HALL_S, rt60 = HALL_RT60): [Float32Array, Float32Array] {
  const n = Math.max(1, Math.round(length * sampleRate));
  const gap = Math.min(n - 1, Math.round(HALL_GAP_S * sampleRate));
  const sides: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
  let seed = 0x2f6e2b1;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 31 - 1;
  };
  // Each sample is this much quieter than the one before: down 60 dB (a thousandth) over rt60.
  const step = Math.exp(Math.log(1e-3) / (rt60 * sampleRate));
  for (const side of sides) {
    let low = 0;
    let level = 1;
    for (let i = gap; i < n; i++) {
      const t = (i - gap) / sampleRate;
      const cutoff = 1200 + 5800 * Math.exp(-t / 0.35);
      low += (1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate)) * (noise() - low);
      side[i] = low * level * Math.min(1, t / 0.008);
      level *= step;
    }
    let energy = 0;
    for (let i = 0; i < n; i++) energy += side[i] * side[i];
    const k = energy > 0 ? 1 / Math.sqrt(energy) : 0;
    for (let i = 0; i < n; i++) side[i] *= k;
  }
  return sides;
}

/** The room's answer at each sample rate, worked out once (a few milliseconds) and shared by every player. */
const made = new Map<number, [Float32Array, Float32Array]>();

/**
 * The hall for a player: a convolver playing into `into` (the player's master), or null where the phone's audio has
 * none (the music is then heard dry, as before) or it fails.
 */
export function makeHall(ctx: AudioContextLike, into: AudioNodeLike): AudioNodeLike | null {
  if (!ctx.createConvolver || !ctx.createBuffer || !(ctx.sampleRate > 0)) return null;
  try {
    const rate = ctx.sampleRate;
    let sides = made.get(rate);
    if (!sides) {
      sides = hallImpulse(rate);
      made.set(rate, sides);
    }
    const buffer = ctx.createBuffer(2, sides[0].length, rate);
    buffer.getChannelData(0).set(sides[0]);
    buffer.getChannelData(1).set(sides[1]);
    const hall = ctx.createConvolver();
    hall.normalize = false;
    hall.buffer = buffer;
    hall.connect(into);
    return hall;
  } catch {
    return null;
  }
}
