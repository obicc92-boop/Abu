/**
 * A song's accompaniment: piano, organ or strings playing along with the voices (the owner, 1 December 2026: "how
 * can you also transcribe the accompaniment so that it plays along with the music?"). Written in the score a song was
 * transcribed from (src/musicxml), note for note, or made by SolfaScores from the song's own parts. It isn't sol-fa:
 * piano writing is chords, and singers don't read it; it's kept beside the song (abu-api song_accompaniments) and
 * played as one more part, "Acc", by the player (src/audio/engine.ts), following the song's repeats, tempo and key.
 */
import type { NoteEvent, ParsedSong } from './types';

/** The part the player plays the accompaniment as. */
export const ACC_PART = 'Acc';

export type AccInstrument = 'piano' | 'organ' | 'strings';
export const ACC_INSTRUMENTS: readonly { name: AccInstrument; label: string }[] = [
  { name: 'piano', label: 'Piano' },
  { name: 'organ', label: 'Organ' },
  { name: 'strings', label: 'Strings' },
];

export interface Accompaniment {
  /** Written in the score the song came from, or made by SolfaScores from its parts. */
  source: 'score' | 'made';
  /** What it's for, as the score names it ("Piano", "Organ"). */
  label: string;
  /** The instrument it starts on. */
  instrument: AccInstrument;
  /** Every note: start (a beat of the song as written), length in beats, and semitones from doh where it starts. */
  notes: [start: number, dur: number, fromDoh: number][];
}

/** The instrument a score's part is for, from its name. */
export function instrumentFor(name: string): AccInstrument {
  if (/organ|harmonium/i.test(name)) return 'organ';
  if (/violin|viola|cello|contrabass|double bass|strings/i.test(name)) return 'strings';
  return 'piano';
}

/** The notes as the player's events (semitones from doh as degree and octave). */
export function accompanimentEvents(acc: Pick<Accompaniment, 'notes'>): NoteEvent[] {
  return acc.notes
    .map(([start, dur, fromDoh]) => ({ start, dur, deg: ((fromDoh % 12) + 12) % 12, oct: Math.floor(fromDoh / 12), text: '', bar: 0 }))
    .sort((a, b) => a.start - b.start);
}

/**
 * Where only the accompaniment plays: stretches of whole beats (from, to) where no part sings and it does, as the
 * song is written. An introduction, an interlude or a close, shown on the score in place of the parts' rests.
 */
export function accompanimentOnly(song: Pick<ParsedSong, 'parts' | 'events' | 'total'>, acc: Pick<Accompaniment, 'notes'>): { from: number; to: number }[] {
  const sounding = (events: { start: number; dur: number }[], b: number) => events.some((e) => e.start < b + 1 - 1e-6 && e.start + e.dur > b + 1e-6);
  const voices = song.parts.flatMap((p) => song.events[p] ?? []);
  const notes = acc.notes.map(([start, dur]) => ({ start, dur }));
  const out: { from: number; to: number }[] = [];
  for (let b = 0; b < song.total; b++) {
    if (sounding(voices, b) || !sounding(notes, b)) continue;
    const last = out[out.length - 1];
    if (last && last.to === b) last.to = b + 1;
    else out.push({ from: b, to: b + 1 });
  }
  return out;
}

/** An accompaniment as sent to or kept by the server, checked; null if it isn't one. */
export function readAccompaniment(x: unknown): Accompaniment | null {
  if (!x || typeof x !== 'object') return null;
  const a = x as Record<string, unknown>;
  if (a.source !== 'score' && a.source !== 'made') return null;
  if (typeof a.label !== 'string' || a.label.length > 60) return null;
  if (!ACC_INSTRUMENTS.some((i) => i.name === a.instrument)) return null;
  if (!Array.isArray(a.notes) || a.notes.length > 20000) return null;
  const ok = a.notes.every(
    (n) => Array.isArray(n) && n.length === 3 && n.every((v) => typeof v === 'number' && Number.isFinite(v)) && n[0] >= 0 && n[1] > 0 && Math.abs(n[2]) <= 48,
  );
  return ok ? { source: a.source, label: a.label, instrument: a.instrument as AccInstrument, notes: a.notes as Accompaniment['notes'] } : null;
}
