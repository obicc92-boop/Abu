/**
 * A song's accompaniment following a correction to its voices (the owner, 2 December 2026: "some of the staff scores
 * aren't well written and it reflects on the solfa… I found a way to correct it on the solfa score… but… the
 * accompaniment plays the notes on the staff score and it muddles up the whole thing… if the system can correct the
 * staff score with the corrections from the solfa score it can get the work done with one single stroke"). The
 * accompaniment came from the same staff score as the sol-fa, so where it doubled a voice it doubled the score's
 * mistake too. When the sol-fa is corrected (abu-api saveSong), the accompaniment takes the same correction:
 *
 * - **An organ made from the song's own parts** (a hymn's, `makeAccompaniment`'s Hymn style: every part's note, note
 *   for note) is made again from the corrected parts.
 * - **Any other** (a score's piano, strings, trumpets): each voice note corrected, where the accompaniment played that
 *   same note at the same beat (or an octave or two from it, for as long), is changed the same way: its pitch by the
 *   same step, or, where the correction changed the rhythm, the doubling notes replaced by the corrected ones. Where it
 *   played its own music (a chord, an arpeggio), it's left as written; a note another voice still sings is kept, and
 *   the corrected one added beside it.
 *
 * Pure: no React. Pitches are as the accompaniment's are: semitones from the doh in force, as they sound (tenor and
 * bass from the doh below), so a voice's note and the accompaniment's doubling it are the same number.
 */
import type { AccNote, Accompaniment } from './accompaniment';
import { makeAccompaniment } from './made-accompaniment';
import { isLowPart } from './syllables';
import type { NoteEvent, ParsedSong } from './types';

type Song = Pick<ParsedSong, 'parts' | 'events' | 'total' | 'beatsPerBar'>;

const EPS = 1e-3;
const near = (a: number, b: number) => Math.abs(a - b) < EPS;
const mod = (n: number) => ((n % 12) + 12) % 12;
const round = (x: number) => Math.round(x * 1e4) / 1e4;

/** A voice's note as it sounds, in semitones from the doh in force. */
interface Sung {
  start: number;
  dur: number;
  pitch: number;
}

const sung = (part: string, e: Pick<NoteEvent, 'start' | 'dur' | 'deg' | 'oct'>): Sung => ({ start: e.start, dur: e.dur, pitch: e.deg + 12 * e.oct - (isLowPart(part) ? 12 : 0) });
const same = (a: Sung, b: Sung) => near(a.start, b.start) && near(a.dur, b.dur) && a.pitch === b.pitch;
const key = (notes: readonly AccNote[]) =>
  JSON.stringify(
    [...notes].map(([s, d, p]) => [round(s), round(d), p]).sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]),
  );

/** What changed: the accompaniment as it now is, and how many of its notes followed a correction, or couldn't. */
export interface Followed {
  acc: Accompaniment;
  /** Its notes changed, added or taken out to follow the voices. */
  changed: number;
  /** Corrections where it played along with the voice but not note for note, so it was left as written. */
  left: number;
}

/**
 * The accompaniment `acc`, made for the song as it was (`before`), following the song as corrected (`after`). The same
 * accompaniment (`changed` 0) where no voice it doubled has changed.
 */
export function followVoices(before: Song, after: Song, acc: Accompaniment): Followed {
  // An organ playing the hymn's own parts: made again from them.
  if (before.parts.length >= 3 && after.parts.length >= 3 && key(acc.notes) === key(makeAccompaniment(before, 'hymn').notes)) {
    const notes = makeAccompaniment(after, 'hymn').notes;
    const was = new Set(acc.notes.map((n) => key([n])));
    const now = new Set(notes.map((n) => key([n])));
    const changed = [...now].filter((n) => !was.has(n)).length + [...was].filter((n) => !now.has(n)).length;
    return { acc: changed ? { ...acc, notes } : acc, changed, left: 0 };
  }
  // The corrections, part by part: notes taken out and put in, in stretches that overlap.
  const stretches: { part: string; out: Sung[]; in: Sung[] }[] = [];
  for (const part of before.parts) {
    if (!after.parts.includes(part)) continue;
    const was = (before.events[part] ?? []).map((e) => sung(part, e));
    const now = (after.events[part] ?? []).map((e) => sung(part, e));
    const out = was.filter((a) => !now.some((b) => same(a, b))).map((n) => ({ n, out: true }));
    const put = now.filter((b) => !was.some((a) => same(a, b))).map((n) => ({ n, out: false }));
    const all = [...out, ...put].sort((a, b) => a.n.start - b.n.start);
    let end = -Infinity;
    for (const x of all) {
      if (!stretches.length || x.n.start >= end - EPS || stretches[stretches.length - 1].part !== part) {
        stretches.push({ part, out: [], in: [] });
        end = -Infinity;
      }
      const s = stretches[stretches.length - 1];
      (x.out ? s.out : s.in).push(x.n);
      end = Math.max(end, x.n.start + x.n.dur);
    }
  }
  if (!stretches.length) return { acc, changed: 0, left: 0 };
  // Every voice's notes as corrected, to keep a note another voice still sings.
  const sungAfter = after.parts.flatMap((p) => (after.events[p] ?? []).map((e) => sung(p, e)));
  let changed = 0;
  let left = 0;
  const follow = (notes: readonly AccNote[]): AccNote[] => {
    const list: (AccNote | null)[] = notes.map((n) => [...n] as AccNote);
    const added: AccNote[] = [];
    const taken = new Set<number>();
    /** The accompaniment's note doubling `v`: the same pitch, else an octave or two away for as long. */
    const doubling = (v: Sung): number => {
      let best = -1;
      for (let i = 0; i < list.length; i++) {
        const n = list[i];
        if (!n || taken.has(i) || !near(n[0], v.start)) continue;
        if (n[2] === v.pitch) return i;
        if (mod(n[2]) === mod(v.pitch) && near(n[1], v.dur) && (best < 0 || Math.abs(n[2] - v.pitch) < Math.abs(list[best]![2] - v.pitch))) best = i;
      }
      return best;
    };
    /**
     * Whether another voice still sings the note at `i` (and no other note of the accompaniment plays it there): not
     * the corrected notes themselves (`own`).
     */
    const stillSung = (i: number, own: Sung[]): boolean => {
      const [start, , pitch] = list[i]!;
      const at = (v: Sung) => near(v.start, start) && v.pitch === pitch;
      const singing = sungAfter.filter(at).length - own.filter(at).length;
      const playing = list.filter((n) => n && near(n[0], start) && n[2] === pitch).length + added.filter((n) => near(n[0], start) && n[2] === pitch).length;
      return singing > 0 && playing <= singing;
    };
    for (const s of stretches) {
      const pairs = s.out.length === s.in.length && s.out.every((o, k) => near(o.start, s.in[k].start) && near(o.dur, s.in[k].dur));
      if (pairs) {
        // The same rhythm, other notes: each doubling note moves by the same step.
        s.out.forEach((o, k) => {
          const i = doubling(o);
          if (i < 0) return;
          taken.add(i);
          const n = list[i]!;
          const moved: AccNote = [n[0], n[1], n[2] + (s.in[k].pitch - o.pitch)];
          if (stillSung(i, s.in)) added.push(moved);
          else list[i] = moved;
          changed++;
        });
        continue;
      }
      // Another rhythm: only where every note taken out was doubled, by notes the same octaves from it.
      const at = s.out.map((o) => doubling(o));
      const shifts = new Set(at.map((i, k) => (i < 0 ? NaN : list[i]![2] - s.out[k].pitch)));
      const doubled = at.every((i, k) => i >= 0 && near(list[i]![1], s.out[k].dur)) && shifts.size === 1;
      if (!doubled) {
        if (at.some((i) => i >= 0)) left++;
        continue;
      }
      const shift = [...shifts][0];
      for (const i of at) {
        taken.add(i);
        if (!stillSung(i, s.in)) list[i] = null;
        changed++;
      }
      for (const v of s.in) {
        added.push([round(v.start), round(v.dur), v.pitch + shift]);
        changed++;
      }
    }
    return [...list.filter((n): n is AccNote => !!n), ...added].sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  };
  const notes = follow(acc.notes);
  const layers = acc.layers?.map((l) => ({ ...l, notes: follow(l.notes) }));
  if (!changed) return { acc, changed: 0, left };
  return { acc: { ...acc, notes, ...(layers ? { layers } : {}) }, changed, left };
}
