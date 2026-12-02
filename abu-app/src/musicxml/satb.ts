/**
 * Finds the soprano, alto, tenor and bass lines in a score, however it's laid
 * out: four parts, two staves with two voices each (the hymn-book layout),
 * chords on one stem, or a single tune. Each line comes out one note at a time.
 */
import type { XNote, XPart, XScore } from './read';

export interface LineNote {
  /** Quarter notes from the start. */
  start: number;
  dur: number;
  midi: number;
  step: string;
  alter: number;
  lyric?: { text: string; syllabic: string };
  slurStart?: boolean;
  slurStop?: boolean;
  /** Signs on it (the pause, staccato…), and a breath or caesura after it (read.ts). */
  signs?: XNote['signs'];
  after?: XNote['after'];
}

export interface VoiceLine {
  /** S, A, T or B (or "S" alone for a tune). */
  part: string;
  notes: LineNote[];
  /** The score's part (index) and staff it was taken from, for the dynamics written there. */
  from?: { part: number; staff: number };
}

const EPS = 1e-6;
const INSTRUMENT =
  /piano|organ|keyboard|harmonium|accomp|guitar|drum|percussion|violin|viola|cello|contrabass|double bass|flute|piccolo|oboe|bassoon|clarinet|trumpet|cornet|horn|trombone|tuba|euphonium|sax|recorder|harp|strings|synth|bass guitar|ukulele|banjo|mandolin|bell|xylophone|marimba|vibraphone|timpani|reduction/i;
/** Every voice a part's name names ("S A" or "Soprano/Alto" is a staff for two). */
const VOICE_WORDS = /\b(soprano|sopran|treble|cantus|alto|contralto|tenor|bass|basso|bassus|baritone|s|a|t|b)\b/gi;
const NAMED: [RegExp, string][] = [
  [/^\s*(soprano|sopran|s|treble|cantus|melody|tune)\b/i, 'S'],
  [/^\s*(alto|contralto|a)\b/i, 'A'],
  [/^\s*(tenor|t)\b/i, 'T'],
  [/^\s*(bass|basso|bassus|baritone|b)\b/i, 'B'],
];

interface Lane {
  low: boolean;
  from: { part: number; staff: number };
  /** Set when the part's name says which voice it is. */
  named?: string;
  notes: LineNote[];
}

const toLine = (n: XNote): LineNote => ({
  start: n.start,
  dur: n.dur,
  midi: n.midi!,
  step: n.step,
  alter: n.alter,
  lyric: n.lyric,
  ...(n.slurStart ? { slurStart: true } : {}),
  ...(n.slurStop ? { slurStop: true } : {}),
  ...(n.signs?.length ? { signs: n.signs } : {}),
  ...(n.after?.length ? { after: n.after } : {}),
});

/** The notes sounding one at a time, choosing the top (or bottom) note of each chord. */
function single(notes: XNote[], pick: 'top' | 'bottom'): LineNote[] {
  const byStart = new Map<number, XNote[]>();
  for (const n of notes) {
    if (n.midi === null) continue;
    const key = Math.round(n.start * 1e6);
    byStart.set(key, [...(byStart.get(key) ?? []), n]);
  }
  const out: LineNote[] = [];
  const pitched = notes.filter((n) => n.midi !== null);
  for (const k of [...byStart.keys()].sort((a, b) => a - b)) {
    const group = byStart.get(k)!;
    const chosen = group.reduce((a, b) => (pick === 'top' ? (b.midi! > a.midi! ? b : a) : b.midi! < a.midi! ? b : a));
    // A note still sounding beyond it (above it for the top line, below for the bottom) keeps the line: the other
    // part moved on the stem while this one held (the Doxology's bass holding re while the tenor sings r.d).
    const held = pitched.some((n) => n.start < chosen.start - EPS && n.start + n.dur > chosen.start + EPS && (pick === 'top' ? n.midi! > chosen.midi! : n.midi! < chosen.midi!));
    if (held) continue;
    // The lyric usually sits on one note of the chord: keep it whichever note is chosen.
    const lyric = chosen.lyric ?? group.find((g) => g.lyric)?.lyric;
    const prev = out[out.length - 1];
    if (prev && prev.start + prev.dur > chosen.start + EPS) prev.dur = chosen.start - prev.start; // never overlap
    // So is a slur, which a program may hang on any note of the chord.
    const slurs = { ...(group.some((g) => g.slurStart) ? { slurStart: true } : {}), ...(group.some((g) => g.slurStop) ? { slurStop: true } : {}) };
    // And the signs: a pause or an accent is the whole chord's.
    const signs = [...new Set(group.flatMap((g) => g.signs ?? []))];
    const after = [...new Set(group.flatMap((g) => g.after ?? []))];
    out.push({ ...toLine(chosen), lyric, ...slurs, ...(signs.length ? { signs } : {}), ...(after.length ? { after } : {}) });
  }
  return out;
}

/**
 * A voice's notes, and where it has nothing written (no note, no rest the score prints) the other voice's notes
 * on the same staff: a hymn written in two voices a staff often puts both parts on one stem where they move
 * together, a chord (or one note sung by both), and gives the second voice notes only where it moves on its own.
 * Taking only each voice's own notes left the alto silent through most of 8 of the first 23 library hymns
 * (owner, 30 November 2026). Hidden rests count as nothing written. The borrowed notes come without the other
 * voice's syllables and slurs.
 */
function withStem(own: XNote[], other: XNote[]): XNote[] {
  const written = own.filter((n) => n.midi !== null || !n.hidden);
  const covered = (t: number) => written.some((n) => n.start <= t + EPS && t < n.start + n.dur - EPS);
  // Borrowed without the other voice's syllables and slurs: the words stay where the score put them.
  const borrowed = other.filter((n) => n.midi !== null && !covered(n.start)).map(({ lyric: _l, slurStart: _s, slurStop: _e, ...n }) => n);
  return [...own.filter((n) => n.midi !== null), ...borrowed];
}

const hasChords = (notes: XNote[]) => {
  const seen = new Set<number>();
  for (const n of notes) {
    if (n.midi === null) continue;
    const k = Math.round(n.start * 1e6);
    if (seen.has(k)) return true;
    seen.add(k);
  }
  return false;
};

const mean = (notes: XNote[]) => {
  const p = notes.filter((n) => n.midi !== null);
  return p.length ? p.reduce((s, n) => s + n.midi!, 0) / p.length : 0;
};

/** One or two lanes per staff: two voices, or a voice in chords, give an upper and a lower line. */
function lanesOf(part: XPart, index: number): Lane[] {
  // Named for one voice only: a part that splits (two voices or chords on its staff) is still that voice.
  const words = new Set((part.name.match(VOICE_WORDS) ?? []).map((w) => NAMED.find(([re]) => re.test(w))?.[1]));
  const named = words.size === 1 ? NAMED.find(([re]) => re.test(part.name))?.[1] : undefined;
  const lanes: Lane[] = [];
  for (let staff = 1; staff <= part.staves; staff++) {
    const from = { part: index, staff };
    const notes = part.notes.filter((n) => n.staff === staff);
    if (!notes.some((n) => n.midi !== null)) continue;
    const clef = part.clefs[staff];
    const low = clef ? clef.sign === 'F' || (clef.sign === 'G' && clef.octave < 0) : mean(notes) < 57;
    // The staff's two main voices (the most notes), higher first: a stray voice of a note or two (Guide Me's one
    // note in voice 3) isn't the alto.
    const sung = (ns: XNote[]) => ns.filter((n) => n.midi !== null).length;
    const voices = [...new Set(notes.filter((n) => n.midi !== null).map((n) => n.voice))]
      .map((v) => notes.filter((n) => n.voice === v))
      .sort((a, b) => sung(b) - sung(a))
      .slice(0, 2)
      .sort((a, b) => mean(b) - mean(a));
    if (voices.length >= 2) {
      const [upper, lower] = voices;
      lanes.push({ low, from, named, notes: single(withStem(upper, lower), 'top') }, { low, from, named, notes: single(withStem(lower, upper), 'bottom') });
    } else if (hasChords(voices[0])) {
      lanes.push({ low, from, named, notes: single(voices[0], 'top') }, { low, from, named, notes: single(voices[0], 'bottom') });
    } else {
      lanes.push({ low, from, named, notes: single(voices[0], 'top') });
    }
  }
  return lanes;
}

export interface Voices {
  lines: VoiceLine[];
  /** How the parts were found, for reports. */
  layout: string;
}

/**
 * The score's parts for instruments (piano, organ, strings) beside its voices: its accompaniment. None when every
 * part is an instrument's (a hymn written for piano is the choir's four parts) or none is.
 */
export function accompanimentParts(score: XScore): XPart[] {
  const sung = score.parts.filter((p) => !INSTRUMENT.test(p.name));
  return sung.length && sung.length < score.parts.length ? score.parts.filter((p) => INSTRUMENT.test(p.name) && p.notes.some((n) => n.midi !== null)) : [];
}

export function findVoices(score: XScore): Voices {
  const sung = score.parts.filter((p) => !INSTRUMENT.test(p.name));
  // A hymn written for piano (one part named "Piano") is still the choir's four parts.
  const parts = sung.length ? sung : score.parts;
  const lanes = parts.flatMap((p) => lanesOf(p, score.parts.indexOf(p)));

  // Four parts named for their voices: trust the names. Where one splits, the bass sings its lower line and the
  // others their upper (Hark the Herald's basses split for the last refrain, the upper ones on the alto's tune).
  const byName = new Map<string, Lane[]>();
  for (const l of lanes) if (l.named) byName.set(l.named, [...(byName.get(l.named) ?? []), l]);
  if (byName.size >= 2 && lanes.every((l) => l.named)) {
    const pick = (p: string) => {
      const own = byName.get(p)!;
      return p === 'B' ? own[own.length - 1] : own[0];
    };
    return { lines: ['S', 'A', 'T', 'B'].filter((p) => byName.has(p)).map((p) => ({ part: p, notes: pick(p).notes, from: pick(p).from })), layout: 'named parts' };
  }

  const high = lanes.filter((l) => !l.low).slice(0, 2);
  const low = lanes.filter((l) => l.low).slice(0, 2);
  const lines: VoiceLine[] = [];
  const line = (part: string, l: Lane): VoiceLine => ({ part, notes: l.notes, from: l.from });
  if (high[0]) lines.push(line('S', high[0]));
  if (high[1]) lines.push(line('A', high[1]));
  if (low.length === 2) lines.push(line('T', low[0]), line('B', low[1]));
  else if (low[0]) lines.push(line('B', low[0]));
  // A tune for men alone (e.g. TTBB with no treble staff): its top line leads.
  if (!high.length && lines.length) lines.sort((a, b) => 'TB'.indexOf(a.part) - 'TB'.indexOf(b.part));
  return { lines, layout: `${parts.length} part${parts.length === 1 ? '' : 's'}, ${lanes.length} line${lanes.length === 1 ? '' : 's'}` };
}
