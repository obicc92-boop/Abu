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

/**
 * What a layer plays on (see AccLayer): the accompaniment's own instruments, or one of the orchestra's that only a
 * layer plays (recorded: public/sounds, built by scripts/sounds/orchestra.mjs).
 */
export type LayerSound = AccInstrument | 'trumpet' | 'timpani';
export const LAYER_SOUNDS: readonly LayerSound[] = ['piano', 'organ', 'strings', 'trumpet', 'timpani'];

/** One note: start (a beat of the song as written), length in beats, and semitones from doh where it starts. */
export type AccNote = [start: number, dur: number, fromDoh: number];

/**
 * More of the score's instruments, played beside the main accompaniment, each on its own sound (the owner, 2 December
 * 2026, to Handel's trumpets and timpani over the Hallelujah Chorus's strings: "add … as extra layers"). The
 * instrument chosen for the accompaniment is the main one's; a layer keeps its own, and can be turned off.
 */
export interface AccLayer {
  /** What it's for, as the score names it ("Trumpets", "Timpani"). */
  label: string;
  instrument: LayerSound;
  notes: AccNote[];
}

export interface Accompaniment {
  /** Written in the score the song came from, or made by SolfaScores from its parts. */
  source: 'score' | 'made';
  /** What it's for, as the score names it ("Piano", "Organ"). */
  label: string;
  /** The instrument it starts on. */
  instrument: AccInstrument;
  /** Every note: start (a beat of the song as written), length in beats, and semitones from doh where it starts. */
  notes: AccNote[];
  /** The score's other instruments, each on its own sound; none for most songs. */
  layers?: AccLayer[];
}

/**
 * A hymn's organ: its own four parts played on the organ, note for note, kept as its accompaniment
 * (abu-reader/scripts/library-hymn-organ.ts). Nothing more is written for these hymns.
 */
export const HYMN_ORGAN_LABEL = 'Organ (the hymn’s parts)';

/**
 * Written in the score itself: a composer's or arranger's piano, organ or strings (And Can It Be's piano, the
 * Hallelujah's strings), not a hymn's organ playing its parts. It plays alone: SolfaScores never plays one of its own
 * in its place (the owner, 4 December 2026: "a written accompaniment should not have the generated accompaniment…
 * should only play the written accompaniment").
 */
export const writtenInScore = (acc: Pick<Accompaniment, 'source' | 'label'> | null | undefined): boolean => !!acc && acc.source === 'score' && acc.label !== HYMN_ORGAN_LABEL;

/** The most layers an accompaniment has, and notes in all (the main one's and its layers'). */
export const MAX_LAYERS = 4;
const MAX_NOTES = 20000;

/** The part the player plays a layer as: Acc2, Acc3… (the main accompaniment is ACC_PART). */
export const layerPart = (i: number): string => `${ACC_PART}${i + 2}`;
/** Whether a part the player plays is the accompaniment or one of its layers. */
export const isAccPart = (part: string): boolean => part === ACC_PART || /^Acc\d+$/.test(part);

/** "Strings", "Strings and trumpets", "Strings, trumpets and timpani": the main one's name and its layers'. */
export function accName(acc: Pick<Accompaniment, 'label'>, layers: readonly Pick<AccLayer, 'label'>[] = []): string {
  const names = [acc.label, ...layers.map((l) => l.label.toLowerCase())];
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
}

/** Every note it plays: the main one's and its layers'. */
export function allAccNotes(acc: Pick<Accompaniment, 'notes' | 'layers'>): AccNote[] {
  return [...acc.notes, ...(acc.layers ?? []).flatMap((l) => l.notes)];
}

/**
 * The accompaniment from beat `from` to `to` of the song, moved to start at 0: the notes starting there (cut at
 * `to`), the main one's and each layer's; a layer with none there is left out. Null if nothing plays there.
 */
export function accompanimentWithin(acc: Accompaniment, from: number, to: number): Accompaniment | null {
  const cut = (notes: AccNote[]) =>
    notes.filter(([start]) => start > from - 1e-6 && start < to - 1e-6).map(([start, dur, fromDoh]): AccNote => [start - from, Math.min(dur, to - start), fromDoh]);
  const layers = (acc.layers ?? []).map((l) => ({ ...l, notes: cut(l.notes) })).filter((l) => l.notes.length);
  const notes = cut(acc.notes);
  if (!notes.length && !layers.length) return null;
  return { source: acc.source, label: acc.label, instrument: acc.instrument, notes, ...(layers.length ? { layers } : {}) };
}

/** The instrument a score's part is for, from its name. */
export function instrumentFor(name: string): AccInstrument {
  if (/organ|harmonium/i.test(name)) return 'organ';
  if (/violin|viola|cello|contrabass|double bass|strings/i.test(name)) return 'strings';
  return 'piano';
}

/** What a layer of a score's part plays on, from its name: a trumpet or the timpani, else as `instrumentFor`. */
export function layerSoundFor(name: string): LayerSound {
  if (/trumpet|tromba|clarin/i.test(name)) return 'trumpet';
  if (/timpani|kettle ?drum|pauken/i.test(name)) return 'timpani';
  return instrumentFor(name);
}

/** The notes as the player's events (semitones from doh as degree and octave). */
export function accompanimentEvents(acc: Pick<Accompaniment, 'notes'>): NoteEvent[] {
  return acc.notes
    .map(([start, dur, fromDoh]) => ({ start, dur, deg: ((fromDoh % 12) + 12) % 12, oct: Math.floor(fromDoh / 12), text: '', bar: 0 }))
    .sort((a, b) => a.start - b.start);
}

/**
 * Where only the accompaniment plays: stretches of whole beats (from, to) where no part sings and it does, as the
 * song is written. An introduction, an interlude or a close, shown on the score in place of the parts' rests. Beats
 * where nothing sounds at all belong to the stretch they're in: the silence a song opens with before its
 * accompaniment's first note (And Can It Be's three beats before the piano's lead-in, which made the introduction
 * start part way through bar 1, named an interlude, the owner, 2 December 2026), a rest in the accompaniment, and the
 * silence at the end after it. With layers (the ones playing: `layers`, all of them unless given), each stretch is
 * named for those heard in it ("Strings" where the trumpets and timpani wait).
 */
export function accompanimentOnly(
  song: Pick<ParsedSong, 'parts' | 'events' | 'total'>,
  acc: Pick<Accompaniment, 'notes' | 'label' | 'layers'>,
  layers: readonly AccLayer[] = acc.layers ?? [],
): { from: number; to: number; label?: string }[] {
  const sounding = (events: { start: number; dur: number }[], b: number) => events.some((e) => e.start < b + 1 - 1e-6 && e.start + e.dur > b + 1e-6);
  const timed = (notes: AccNote[]) => notes.map(([start, dur]) => ({ start, dur }));
  const voices = song.parts.flatMap((p) => song.events[p] ?? []);
  const main = timed(acc.notes);
  const each = layers.map((l) => ({ label: l.label, notes: timed(l.notes) }));
  // Each beat: a part sings, only the accompaniment plays, or nothing sounds.
  const beats: ('voice' | 'acc' | 'none')[] = [];
  for (let b = 0; b < song.total; b++) beats.push(sounding(voices, b) ? 'voice' : sounding(main, b) || each.some((l) => sounding(l.notes, b)) ? 'acc' : 'none');
  const out: { from: number; to: number; label?: string }[] = [];
  for (let b = 0; b < beats.length; b++) {
    if (beats[b] !== 'acc') continue;
    const last = out[out.length - 1];
    // Joined across beats of nothing since the last stretch (no part sang between them).
    if (last && beats.slice(last.to, b).every((x) => x === 'none')) last.to = b + 1;
    else out.push({ from: b, to: b + 1 });
  }
  // From the song's start, and to its end, over the silence before and after.
  if (out.length && beats.slice(0, out[0].from).every((x) => x === 'none')) out[0].from = 0;
  const end = out[out.length - 1];
  if (end && beats.slice(end.to).every((x) => x === 'none')) end.to = beats.length;
  if (!each.length) return out;
  const heard = (notes: { start: number; dur: number }[], r: { from: number; to: number }) => notes.some((e) => e.start < r.to - 1e-6 && e.start + e.dur > r.from + 1e-6);
  return out.map((r) => {
    const named = each.filter((l) => heard(l.notes, r));
    const label = heard(main, r) ? accName(acc, named) : accName({ label: named[0]?.label ?? acc.label }, named.slice(1));
    return { ...r, label };
  });
}

/**
 * The introduction the song itself opens with, as written: where the accompaniment plays alone from its start for a
 * bar or more, before any part sings (the Hallelujah's three bars of strings), or null. A play adds no other before
 * it: the owner, 2 December 2026, heard the Hallelujah's introduction twice ("it plays the introduction twice"), the
 * last line chosen as an introduction and then its own.
 */
export function ownIntroduction(
  song: Pick<ParsedSong, 'parts' | 'events' | 'total' | 'beatsPerBar'>,
  acc: Pick<Accompaniment, 'notes' | 'label' | 'layers'>,
  layers: readonly AccLayer[] = acc.layers ?? [],
): { from: number; to: number } | null {
  const first = accompanimentOnly(song, acc, layers)[0];
  if (!first || first.from > 0 || first.to - first.from < (song.beatsPerBar || 4) - 1e-6) return null;
  return { from: 0, to: first.to };
}

const readNotes = (x: unknown): AccNote[] | null =>
  Array.isArray(x) &&
  x.every((n) => Array.isArray(n) && n.length === 3 && n.every((v) => typeof v === 'number' && Number.isFinite(v)) && n[0] >= 0 && n[1] > 0 && Math.abs(n[2]) <= 48)
    ? (x as AccNote[])
    : null;

/** An accompaniment as sent to or kept by the server, checked; null if it isn't one. */
export function readAccompaniment(x: unknown): Accompaniment | null {
  if (!x || typeof x !== 'object') return null;
  const a = x as Record<string, unknown>;
  if (a.source !== 'score' && a.source !== 'made') return null;
  if (typeof a.label !== 'string' || a.label.length > 60) return null;
  if (!ACC_INSTRUMENTS.some((i) => i.name === a.instrument)) return null;
  const notes = readNotes(a.notes);
  if (!notes) return null;
  const layers: AccLayer[] = [];
  if (a.layers !== undefined && a.layers !== null) {
    if (!Array.isArray(a.layers) || a.layers.length > MAX_LAYERS) return null;
    for (const l of a.layers as Record<string, unknown>[]) {
      const ln = l && typeof l === 'object' ? readNotes(l.notes) : null;
      if (!ln || !ln.length || typeof l.label !== 'string' || !l.label.trim() || l.label.length > 60 || !LAYER_SOUNDS.includes(l.instrument as LayerSound)) return null;
      layers.push({ label: l.label, instrument: l.instrument as LayerSound, notes: ln });
    }
  }
  if (notes.length + layers.reduce((n, l) => n + l.notes.length, 0) > MAX_NOTES) return null;
  return { source: a.source, label: a.label, instrument: a.instrument as AccInstrument, notes, ...(layers.length ? { layers } : {}) };
}
