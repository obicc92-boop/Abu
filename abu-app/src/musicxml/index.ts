/**
 * MusicXML (and compressed .mxl) to SolfaScores sol-fa: read the score, find the
 * soprano, alto, tenor and bass, write them as sol-fa, then check the text
 * plays back exactly the notes that were meant.
 */
import { strFromU8, unzipSync } from 'fflate';

import { ACC_PART, dohAt, dohTimeline, instrumentFor, noteMidi, parseSolfa, type Accompaniment } from '../solfa';

import { readMusicXml, type XScore } from './read';
import { accompanimentParts, findVoices } from './satb';
import { scoreBars, toSolfa, type SolfaOptions, type SolfaText } from './to-solfa';

export { readMusicXml, type XClef, type XDirection, type XKey, type XMeasure, type XNote, type XPart, type XScore, type XTime } from './read';
export { accompanimentParts, findVoices, type VoiceLine } from './satb';
export { syllable, toSolfa, type SolfaLine, type SolfaOptions, type SolfaText } from './to-solfa';

/** The MusicXML inside a compressed .mxl file (a zip with META-INF/container.xml). */
export function unzipMxl(bytes: Uint8Array): string {
  const files = unzipSync(bytes);
  const container = files['META-INF/container.xml'];
  const root = container ? strFromU8(container).match(/full-path="([^"]+)"/)?.[1] : undefined;
  const name = root && files[root] ? root : Object.keys(files).find((f) => /\.(xml|musicxml)$/i.test(f) && !f.startsWith('META-INF'));
  if (!name) throw new Error('This .mxl file has no score inside.');
  return strFromU8(files[name]);
}

export interface Conversion extends SolfaText {
  /** The text reads back as exactly the planned notes, with no errors from SolfaScores' checker. */
  verified: boolean;
  /** What the check found, if anything. */
  mismatches: string[];
  layout: string;
  /** The score's piano, organ or strings beside the voices, note for note; null without. */
  accompaniment: Accompaniment | null;
}

export function musicXmlToSolfa(input: string | Uint8Array, opts: SolfaOptions = {}): Conversion {
  const xml = typeof input === 'string' ? input : isZip(input) ? unzipMxl(input) : strFromU8(input);
  return scoreToSolfa(readMusicXml(xml), opts);
}

/** A score (read from MusicXML, or from a staff sheet's picture: src/staff) as sol-fa, checked. */
export function scoreToSolfa(score: XScore, opts: SolfaOptions = {}): Conversion {
  const voices = findVoices(score);
  if (!voices.lines.length) throw new Error('No sung or played notes were found in this score.');
  const out = toSolfa(score, voices.lines, opts);
  const mismatches = checkText(out);
  return { ...out, verified: mismatches.length === 0, mismatches, layout: voices.layout, accompaniment: accompanimentOf(score, out.text) };
}

/**
 * The score's accompaniment (its parts for instruments beside the voices), every note in the song's beats as written
 * and in semitones from doh where it sounds, as the player takes the sol-fa written for the voices (`text`).
 */
export function accompanimentOf(score: XScore, text: string): Accompaniment | null {
  const parts = accompanimentParts(score);
  if (!parts.length) return null;
  const { toBeat, beatQ } = scoreBars(score);
  const song = parseSolfa(text);
  const doh = dohTimeline(song, 0, ACC_PART);
  const notes: Accompaniment['notes'] = parts
    .flatMap((p) => p.notes)
    .filter((n) => n.midi !== null && n.dur > 0)
    .map((n) => {
      const start = round(toBeat(n.start));
      return [start, round(n.dur / beatQ), n.midi! - dohAt(doh, start)] as [number, number, number];
    })
    .filter(([start]) => start >= 0 && start < song.total)
    .sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  if (!notes.length) return null;
  const label = parts[0].name.trim() || 'Piano';
  return { source: 'score', label: label.slice(0, 60), instrument: instrumentFor(label), notes };
}

const round = (n: number) => Math.round(n * 1e4) / 1e4;

const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b;

/** Reads the text back with SolfaScores' own reader and compares every note with the plan. */
export function checkText(out: SolfaText): string[] {
  const parsed = parseSolfa(out.text);
  const problems = parsed.errors.map((e) => e.message);
  for (const part of out.parts) {
    const want = out.planned[part] ?? [];
    const timeline = dohTimeline(parsed, 0, part);
    const got = (parsed.events[part] ?? []).map((ev) => ({ start: ev.start, dur: ev.dur, midi: noteMidi(part, ev, dohAt(timeline, ev.start)) }));
    if (want.length !== got.length) {
      problems.push(`${part}: ${got.length} notes read back, ${want.length} planned.`);
      continue;
    }
    const bad = want.findIndex((w, i) => Math.abs(w.start - got[i].start) > 1e-6 || Math.abs(w.dur - got[i].dur) > 1e-6 || w.midi !== got[i].midi);
    if (bad >= 0) problems.push(`${part}: note ${bad + 1} reads back as ${JSON.stringify(got[bad])}, planned ${JSON.stringify(want[bad])}.`);
  }
  return problems;
}
