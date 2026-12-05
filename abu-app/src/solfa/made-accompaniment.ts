/**
 * An accompaniment SolfaScores makes for a song with none written (the owner, 1 December 2026: "can it be intuitive…
 * play interlude… before each song starts… before it begins the verses?"; the mock-up's second row, approved), from
 * the song's own parts, as a church keyboardist plays: in a song for four parts the parts are its harmony; a tune on
 * its own is given chords (the common ones of its key, chosen by the notes of the tune, ending home). Three styles:
 * Hymn (the organ holding the chords, the parts themselves where there are three or more), Gentle (broken chords on
 * the piano) and Praise (the bass on the strong beats, chords on the off-beats). And the chords' names, for
 * keyboardists who play from them. Labelled "Made by SolfaScores" wherever it plays; the song itself is unchanged.
 */
import type { Accompaniment, AccInstrument } from './accompaniment';
import { KEY_NAMES } from './keys';
import { isLowPart } from './syllables';
import type { ParsedSong } from './types';

export type AccStyle = 'hymn' | 'gentle' | 'praise';
export const ACC_STYLES: readonly { name: AccStyle; label: string; hint: string; instrument: AccInstrument }[] = [
  { name: 'hymn', label: 'Hymn', hint: 'organ chords', instrument: 'organ' },
  { name: 'gentle', label: 'Gentle', hint: 'broken chords', instrument: 'piano' },
  { name: 'praise', label: 'Praise', hint: 'rhythmic piano', instrument: 'piano' },
];

const has = (tags: readonly string[], ...names: string[]) => tags.some((t) => names.includes(t.trim().toLowerCase()));

/**
 * The style a song starts in, as it's usually played (the owner, 4 December 2026: "Are you able to determine which
 * song should start with organ… piano or strings… by how the music sounds or how they are usually played?", then
 * "Yes"): spirituals, gospel, highlife and praise songs on the rhythmic piano (Praise); folk and traditional songs,
 * worship songs, and a song in a lilting compound time (6/8, 9/8, 12/8) on broken chords (Gentle); hymns, carols and
 * the church's choral music (sung unaccompanied, an organ playing the parts when a choir rehearses) on the organ
 * (Hymn). A hymn, a classical piece or an anthem stays on the organ, whatever else it's tagged.
 */
export function suggestedStyle(tags: readonly string[], time = ''): AccStyle {
  if (has(tags, 'spiritual', 'gospel', 'highlife')) return 'praise';
  if (has(tags, 'hymn', 'classical', 'anthem')) return 'hymn';
  if (has(tags, 'praise')) return 'praise';
  if (has(tags, 'traditional', 'folk', 'worship')) return 'gentle';
  const top = Number(/^\s*(\d+)\s*\/\s*8\s*$/.exec(time)?.[1]);
  if (top >= 6 && top % 3 === 0) return 'gentle';
  return 'hymn';
}

/** The harmony at a beat: its notes (semitones from doh, 0–11), its lowest sounding note (from doh), its root. */
export interface BeatChord {
  beat: number;
  pcs: number[];
  bass: number;
  root: number;
}

type Song = Pick<ParsedSong, 'parts' | 'events' | 'total' | 'beatsPerBar'>;

const EPS = 1e-6;
const mod = (n: number) => ((n % 12) + 12) % 12;
/** A part's note, as it sounds, in semitones from doh (tenor and bass sound from the doh below). */
const sounding = (part: string, e: { deg: number; oct: number }) => e.deg + 12 * e.oct - (isLowPart(part) ? 12 : 0);

/** Chords as intervals from their root, most usual first: a set of notes is named by the first that holds them all. */
const SHAPES: readonly { name: string; tones: number[] }[] = [
  { name: '', tones: [0, 4, 7] },
  { name: 'm', tones: [0, 3, 7] },
  { name: '7', tones: [0, 4, 7, 10] },
  { name: 'm7', tones: [0, 3, 7, 10] },
  { name: 'maj7', tones: [0, 4, 7, 11] },
  { name: 'dim', tones: [0, 3, 6] },
  { name: 'm7♭5', tones: [0, 3, 6, 10] },
  { name: 'sus4', tones: [0, 5, 7] },
  { name: 'aug', tones: [0, 4, 8] },
];

/** The root and shape of a set of notes (relative to doh), preferring the bass as root; null if none holds them. */
export function chordOf(pcs: number[], bass: number): { root: number; shape: string } | null {
  if (!pcs.length) return null;
  const set = [...new Set(pcs.map(mod))];
  const roots = [mod(bass), ...set.filter((p) => p !== mod(bass))];
  for (const shape of SHAPES) {
    for (const root of roots) {
      if (set.every((p) => shape.tones.includes(mod(p - root))) && set.includes(root)) return { root, shape: shape.name };
    }
  }
  return null;
}

/**
 * Each note from doh as a letter of the key's own scale and its sign: the scale's seven from its letters (in D, the
 * leading note is C♯, not D♭: the owner's Worthy Is the Lamb, 5 December 2026, showed "D♭dim/E"), and the others on
 * the letter sol-fa names them by, de, fe and se raised (doh's, fah's and soh's letter), ma and ta lowered (me's and
 * te's): which of the scale's letters each of the twelve takes.
 */
const LETTER_OF = [0, 0, 1, 2, 2, 3, 3, 4, 4, 5, 6, 6];
const LETTERS = 'CDEFGAB';
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
export function noteName(fromDoh: number, keySemitone: number): string {
  const letter = (LETTERS.indexOf(KEY_NAMES[mod(keySemitone)][0]) + LETTER_OF[mod(fromDoh)]) % 7;
  let sign = mod(keySemitone + fromDoh - NATURAL[letter]);
  if (sign > 6) sign -= 12;
  return LETTERS[letter] + (sign > 0 ? '♯'.repeat(sign) : '♭'.repeat(-sign));
}

/** A chord's name in the key (`keySemitone`: doh above C, as played): "G", "Em", "D7/F♯". */
export function chordName(root: number, shape: string, bass: number, keySemitone: number): string {
  const name = (p: number) => noteName(p, keySemitone);
  const b = mod(bass);
  return `${name(root)}${shape}${b !== mod(root) ? `/${name(b)}` : ''}`;
}

/** The common chords of a major key (from doh) and of a minor one (from lah), as notes from doh, home chord first. */
const MAJOR = [[0, 4, 7], [7, 11, 2], [5, 9, 0], [9, 0, 4], [2, 5, 9], [7, 11, 2, 5], [4, 7, 11]];
const MINOR = [[9, 0, 4], [4, 8, 11], [2, 5, 9], [0, 4, 7], [5, 9, 0], [4, 8, 11, 2], [7, 11, 2]];

/** How long each chord lasts when a tune is given chords: half a bar of four beats or more, else a bar. */
const span = (beatsPerBar: number) => (beatsPerBar >= 4 ? beatsPerBar / 2 : beatsPerBar);

/**
 * The song's harmony, beat by beat. Three parts or more: what they sing together on each beat. Fewer: chords given
 * to the tune, one each half bar (or bar), the one holding most of its notes there, its last home.
 */
export function songChords(song: Song): BeatChord[] {
  const total = Math.floor(song.total + EPS);
  if (song.parts.length >= 3) {
    const out: BeatChord[] = [];
    for (let b = 0; b < total; b++) {
      const here = song.parts.flatMap((p) => (song.events[p] ?? []).filter((e) => e.start < b + 0.5 && e.start + e.dur > b + EPS).map((e) => sounding(p, e)));
      if (!here.length) continue;
      const bass = Math.min(...here);
      const c = chordOf(here.map(mod), bass);
      out.push({ beat: b, pcs: [...new Set(here.map(mod))], bass, root: c?.root ?? mod(bass) });
    }
    return out;
  }
  // A tune (and maybe one more part): chords chosen for it.
  const tune = song.parts.flatMap((p) => (song.events[p] ?? []).map((e) => ({ start: e.start, end: e.start + e.dur, pc: mod(sounding(p, e)) })));
  if (!tune.length) return [];
  const bpb = song.beatsPerBar || 4;
  const w = span(bpb);
  const last = [...tune].sort((a, b) => b.end - a.end)[0];
  const minor = last.pc === 9;
  const chords = minor ? MINOR : MAJOR;
  const windows = Math.ceil(total / w);
  const out: BeatChord[] = [];
  for (let k = 0; k < windows; k++) {
    const from = k * w;
    const to = Math.min(total, from + w);
    const notes = tune.filter((n) => n.start < to - EPS && n.end > from + EPS);
    if (!notes.length) continue;
    let best = chords[0];
    let bestScore = -Infinity;
    chords.forEach((c, i) => {
      let score = 0;
      for (const n of notes) {
        const weight = Math.min(n.end, to) - Math.max(n.start, from) + (Math.abs(n.start - from) < EPS ? 0.5 : 0);
        score += c.includes(n.pc) ? weight : -weight * 0.8;
      }
      // Home at the start and the end, the chord before home's (soh's) just before the end; common chords first.
      if (k === windows - 1 && i === 0) score += 3;
      if (k === 0 && i === 0) score += 1;
      if (k === windows - 2 && i === 1) score += 1;
      score -= i * 0.05;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    });
    const root = best[0];
    for (let b = from; b < to; b++) out.push({ beat: b, pcs: best, bass: root - 12 - (root > 7 ? 12 : 0), root });
  }
  return out;
}

/** The chords' names where they change, beat by beat, in the key played (doh `keySemitone` above C). */
export function chordNames(chords: BeatChord[], keySemitone: number): { beat: number; name: string }[] {
  const out: { beat: number; name: string }[] = [];
  let was = '';
  for (const c of chords) {
    const shape = chordOf(c.pcs, c.bass);
    const name = shape ? chordName(shape.root, shape.shape, c.bass, keySemitone) : '';
    if (name && name !== was) out.push({ beat: c.beat, name });
    was = name || was;
  }
  return out;
}

/** A chord's notes voiced around doh (from the fah below to the soh above), lowest first. */
function voiced(pcs: number[]): number[] {
  return [...new Set(pcs.map((p) => (p > 7 ? p - 12 : p)))].sort((a, b) => a - b);
}

/** The bass of a chord an octave or so under the voices (from the doh two octaves down to the doh below). */
const low = (pc: number) => mod(pc) - 24 + (mod(pc) <= 4 ? 12 : 0);

/**
 * The accompaniment SolfaScores makes for `song` in `style`. A Hymn of three parts or more doubles the parts exactly
 * (an organist playing them); otherwise each style plays the song's chords in its own way.
 */
export function makeAccompaniment(song: Song, style: AccStyle): Accompaniment {
  const info = ACC_STYLES.find((s) => s.name === style) ?? ACC_STYLES[0];
  const notes: Accompaniment['notes'] = [];
  const add = (start: number, dur: number, fromDoh: number) => notes.push([Math.round(start * 1e4) / 1e4, Math.round(dur * 1e4) / 1e4, fromDoh]);
  if (style === 'hymn' && song.parts.length >= 3) {
    for (const p of song.parts) for (const e of song.events[p] ?? []) add(e.start, e.dur, sounding(p, e));
  } else {
    const chords = songChords(song);
    const bpb = song.beatsPerBar || 4;
    // The chord held over its run of beats (Hymn), or played beat by beat.
    for (let i = 0; i < chords.length; i++) {
      const c = chords[i];
      const tones = voiced(c.pcs);
      const strong = c.beat % bpb === 0 || (bpb >= 4 && c.beat % bpb === bpb / 2);
      if (style === 'hymn') {
        const prev = chords[i - 1];
        if (prev && prev.beat === c.beat - 1 && prev.pcs.join() === c.pcs.join()) continue;
        let len = 1;
        while (chords[i + len] && chords[i + len].beat === c.beat + len && chords[i + len].pcs.join() === c.pcs.join()) len++;
        for (const t of tones) add(c.beat, len - 0.05, t);
        add(c.beat, len - 0.05, low(c.root));
      } else if (style === 'gentle') {
        // Bass on the strong beats; the chord broken in quavers between.
        if (strong) add(c.beat, bpb >= 4 ? 2 : 1, low(c.root));
        const up = [...tones, tones[0] + 12];
        add(c.beat, 0.5, up[(c.beat * 2) % up.length]);
        add(c.beat + 0.5, 0.5, up[(c.beat * 2 + 1) % up.length]);
      } else {
        // Praise: the bass on the strong beats, short chords on the off-beats.
        if (strong) add(c.beat, 0.9, low(c.root));
        for (const t of tones) add(c.beat + 0.5, 0.35, t);
      }
    }
  }
  notes.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  return { source: 'made', label: `${info.label} (made by SolfaScores)`, instrument: info.instrument, notes: notes.filter(([s, d]) => s >= 0 && d > 0 && s < song.total) };
}
