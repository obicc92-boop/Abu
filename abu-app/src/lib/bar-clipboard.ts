/**
 * Copy, cut and paste whole bars in the song editor (the owner, 5 December 2026: "I can copy a part of a song from
 * where it is wrongly placed and paste it where I want it to be"): bars `from` to `to` (as numbered), every part's
 * notes in them and the syllables sung on those notes, every verse's, moved or copied together, so the words stay
 * with their notes (as typing keeps them: src/scan/line-text.ts `wordsFromSpaced`).
 *
 * The words go by what the song sings: each note's syllable as the checker gives it (`NoteEvent.lyric`, `verses`),
 * so words that run on from one line of music into the next keep their notes too. The rows of words of the parts
 * whose bars change are written again from that, a syllable or `-` a note, in every line. A song with syllables its
 * notes don't take (the checker's "too many for its notes") isn't changed: they'd be lost.
 *
 * The clipboard lasts while the app is open, so bars can be copied from one song into another.
 */
import { parseSolfa, type ParsedSong } from '@/solfa';

import { versed, type LineRow } from '@/scan/line-text';

import { barsBefore, songPieces, type Piece } from './song-pieces';

/** Bars copied or cut: each part's bars as written, and the syllables sung on their notes, verse by verse. */
export interface BarClip {
  count: number;
  parts: { part: string; bars: string[]; words: Record<number, string[][]> }[];
}

let clipboard: BarClip | null = null;
export const clipped = (): BarClip | null => clipboard;
export const clip = (c: BarClip | null) => {
  clipboard = c;
};

/** What the clipboard holds, in words ("2 bars"). */
export const clipName = (c: BarClip) => (c.count === 1 ? '1 bar' : `${c.count} bars`);

type Result = { text: string; clip?: BarClip } | { error: string };

/** A row's bars as written: split at its bar lines (not inside a mark), a mark alone between two kept with the bar before. */
export function rowBars(text: string): string[] {
  const kept = text.replace(/\{[^{}]*\}/g, (m) => m.replace(/[|‖]/g, '\u0000'));
  const pieces = kept.split(/[|‖]/).map((p) => p.replace(/\u0000/g, '|').trim());
  const bars: string[] = [];
  pieces.forEach((p, i) => {
    if (!p) return;
    const notes = p.replace(/\{[^{}]*\}/g, '').trim();
    if (!notes && bars.length) bars[bars.length - 1] = `${bars[bars.length - 1]} | ${p}`;
    else if (!notes && i === pieces.length - 1) bars.push(p);
    else bars.push(p);
  });
  return bars;
}

const rowText = (bars: string[]) => (bars.length ? `${bars.join(' | ')} |` : '');

/** A bar of rests as long as `bar`: its beats' marks only. */
const restsLike = (bar: string) => ` ${bar.replace(/\{[^{}]*\}/g, '').replace(/[^:/]/g, ' ').replace(/\s+/g, ' ').trim()} `.replace(/\s+/g, ' ');

interface PartRow {
  part: string;
  /** Its index in the line's rows. */
  row: number;
  bars: string[];
  /** The syllables on each bar's notes, by verse (1 for the first), a syllable or `-` a note. */
  words: Record<number, string[][]>;
}

interface Line {
  piece: number;
  from: number;
  to: number;
  rows: LineRow[];
  labels: string[];
  parts: PartRow[];
  /** The number of its first bar, less one. */
  before: number;
}

function model(text: string, time: string): { lines: Line[]; song: ParsedSong } | { error: string } {
  const song = parseSolfa(text, { time });
  if (song.warnings.some((w) => /too many for its notes|Some words won’t show/.test(w.message))) {
    return { error: 'Some words here have more syllables than their notes take. Put those right first, so none are lost.' };
  }
  const pieces = songPieces(text);
  const before = barsBefore(pieces);
  // Each note's syllables, by part and bar (as numbered), verse by verse.
  const sung: Record<string, Map<number, Record<number, string[]>>> = {};
  for (const [part, events] of Object.entries(song.events)) {
    const bars = (sung[part] = new Map());
    for (const e of events) {
      if (e.slurred) continue;
      const at = bars.get(e.bar) ?? {};
      bars.set(e.bar, at);
      (at[1] ??= []).push(e.lyric ?? '-');
      for (let v = 2; v <= song.verseCount; v++) (at[v] ??= []).push(e.verses?.[v] ?? '-');
    }
  }
  const lines: Line[] = [];
  pieces.forEach((p: Piece, i) => {
    if (p.kind !== 'music') return;
    const parts: PartRow[] = [];
    p.rows.forEach((r, k) => {
      if (!r.part) return;
      const bars = rowBars(r.text);
      const words: Record<number, string[][]> = {};
      bars.forEach((_, b) => {
        const at = sung[r.part!]?.get(before[i] + b + 1) ?? {};
        for (let v = 1; v <= song.verseCount; v++) (words[v] ??= []).push(at[v] ?? []);
      });
      parts.push({ part: r.part, row: k, bars, words });
    });
    lines.push({ piece: i, from: p.from, to: p.to, rows: p.rows, labels: p.labels, parts, before: before[i] });
  });
  return { lines, song };
}

/** The line holding bar `bar` (as numbered) and the bar's place in it. */
function place(lines: Line[], bar: number): { line: Line; at: number } | null {
  for (const line of lines) {
    const count = Math.max(0, ...line.parts.map((p) => p.bars.length));
    if (bar > line.before && bar <= line.before + count) return { line, at: bar - line.before - 1 };
  }
  return null;
}

/** The syllables of a row of words, a syllable or `-` a note, the notes with none at its end left off. */
function tokens(bars: string[][]): string {
  const all = bars.flat();
  while (all.length && all[all.length - 1] === '-') all.pop();
  return all.join(' ');
}

/** The text with the lines' rows written again from the model: the parts' bars, and their rows of words. */
function written(text: string, lines: Line[], changed: Set<string>): string {
  const out = text.split('\n');
  // From the last line up, so the earlier lines' places stay as they are.
  for (const line of [...lines].reverse()) {
    const rows: string[] = [];
    let owner: PartRow | null = null;
    const hadWords = new Set<string>();
    line.rows.forEach((r, k) => {
      const label = line.labels[k];
      if (r.part) {
        owner = line.parts.find((p) => p.row === k) ?? null;
        rows.push(owner ? `${label.padEnd(2)} ${rowText(owner.bars)}` : out[line.from + k]);
        return;
      }
      if (!owner || !changed.has(owner.part)) return rows.push(out[line.from + k]);
      const v = r.verse ?? 1;
      hadWords.add(`${owner.part}:${v}`);
      const body = tokens(owner.words[v] ?? []);
      rows.push(body || r.verse ? `W  ${r.verse ? versed({ text: body, verse: r.verse }) : body}` : 'W');
    });
    // A part given words in this line that had no row of words for them here (pasted, or run on from before): a row.
    for (const p of line.parts) {
      if (!changed.has(p.part)) continue;
      for (const [vs, bars] of Object.entries(p.words)) {
        const v = Number(vs);
        if (hadWords.has(`${p.part}:${v}`) || !bars.flat().some((s) => s !== '-')) continue;
        const at = rows.findIndex((x) => new RegExp(`^${p.part}\\s`).test(x)) + 1;
        let end = at;
        while (end < rows.length && /^W\b/.test(rows[end])) end++;
        rows.splice(end, 0, `W  ${v > 1 || line.rows.some((x) => x.verse) ? versed({ text: tokens(bars), verse: v }) : tokens(bars)}`);
      }
    }
    out.splice(line.from, line.to - line.from, ...rows);
  }
  return out.join('\n');
}

/** Bars `from` to `to` (as numbered), every part's, as a clip; with `cut`, the text without them. */
function take(text: string, time: string, from: number, to: number, cut: boolean): Result {
  const m = model(text, time);
  if ('error' in m) return m;
  const { lines } = m;
  if (!place(lines, from) || !place(lines, to) || to < from) return { error: 'Those bars aren’t in the song.' };
  const parts = new Map<string, { bars: string[]; words: Record<number, string[][]> }>();
  for (let bar = from; bar <= to; bar++) {
    const { line, at } = place(lines, bar)!;
    for (const p of line.parts) {
      const got = parts.get(p.part) ?? { bars: [], words: {} };
      parts.set(p.part, got);
      got.bars.push(p.bars[at] ?? '');
      for (const [v, bars] of Object.entries(p.words)) (got.words[Number(v)] ??= []).push(bars[at] ?? []);
    }
  }
  const clipped: BarClip = { count: to - from + 1, parts: [...parts].map(([part, x]) => ({ part, ...x })) };
  if (!cut) return { text, clip: clipped };
  // Every line's bars in that stretch go, last first.
  for (let bar = to; bar >= from; bar--) {
    const { line, at } = place(lines, bar)!;
    for (const p of line.parts) {
      p.bars.splice(at, 1);
      for (const bars of Object.values(p.words)) bars.splice(at, 1);
    }
  }
  // A line left with no bars goes, with a blank line beside it.
  let next = written(text, lines, new Set(lines.flatMap((l) => l.parts.map((p) => p.part))));
  const empty = songPieces(next).flatMap((p, i) => (p.kind === 'music' && p.rows.filter((r) => r.part).every((r) => !rowBars(r.text).length) ? [i] : []));
  for (const i of empty.reverse()) {
    const p = songPieces(next)[i];
    if (p.kind !== 'music') continue;
    const all = next.split('\n');
    let { from: a, to: b } = p;
    if (b < all.length && !all[b].trim()) b++;
    all.splice(a, b - a);
    next = all.join('\n');
  }
  return { text: next, clip: clipped };
}

export const copyBars = (text: string, time: string, from: number, to: number): Result => take(text, time, from, to, false);
export const cutBars = (text: string, time: string, from: number, to: number): Result => take(text, time, from, to, true);

/** The clip pasted before or after bar `bar` (as numbered): into that line, each part's bars and words where they go. */
export function pasteBars(text: string, time: string, bar: number, where: 'before' | 'after', c: BarClip): Result {
  const m = model(text, time);
  if ('error' in m) return m;
  const got = place(m.lines, bar);
  if (!got) return { error: 'That bar isn’t in the song.' };
  const { line } = got;
  const at = got.at + (where === 'after' ? 1 : 0);
  const ref = c.parts[0];
  for (const p of line.parts) {
    const mine = c.parts.find((x) => x.part === p.part);
    // A part the clip doesn't have rests through its bars.
    const bars = mine ? mine.bars : ref.bars.map(restsLike);
    p.bars.splice(at, 0, ...bars);
    const verses = new Set([...Object.keys(p.words), ...Object.keys(mine?.words ?? {})].map(Number));
    for (const v of verses) {
      const into = (p.words[v] ??= p.bars.slice(bars.length).map(() => []));
      into.splice(at, 0, ...(mine?.words[v] ?? bars.map(() => [])));
    }
  }
  return { text: written(text, m.lines, new Set(m.lines.flatMap((l) => l.parts.map((p) => p.part)))) };
}
