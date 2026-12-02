/**
 * Where each bar and each part's staff is in the library's line pictures (the owner, 2 December 2026, on Check line
 * by line: "both the staff score & the solfa score move across the screen depending on which part or the whole
 * choir parts the reviewer selected"): the bars' left and right edges, from the boxes MuseScore drew them in
 * (data/library/review/<work>/bars.mpos, as library-review.ts cut the lines), and each voice's staff, its top and
 * bottom line, found in the picture (its five lines, the only rows dark nearly all the way across) and named by the
 * score's parts (findVoices: which part and staff each voice was taken from). A line whose staves can't all be found
 * keeps its bars only. Matched to the songs by title (data/library/*final-review.json, and the songs' JSON given:
 * [{ id, title }]). Writes data/library/line-layout.sql.
 *
 *   npx tsx scripts/library-line-layout.ts <songs.json>
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readMusicXml, unzipMxl } from '../../abu-app/src/musicxml';
import { findVoices } from '../../abu-app/src/musicxml/satb';

const PDMX = process.env.PDMX_DIR ?? '/Users/somtoo/Desktop/Somtoo projects/Sonkomusic app/apps/reader/data/pdmx';
const data = join(__dirname, '..', 'data');
const UNIT = 1 / 12;
const songs = JSON.parse(readFileSync(process.argv[2], 'utf8')) as { id: string; title: string }[];
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

interface Review {
  work: string;
  mxl: string;
  lines: { line: number; file: string; width: number; height: number; bars: number[] }[];
}

/** A picture's pixels as lightness 0–255, row by row from the top (sips makes it a BMP, read here). */
function pixels(png: string): { w: number; h: number; at(x: number, y: number): number } {
  const bmp = join(tmpdir(), `layout_${process.pid}_${Math.random().toString(36).slice(2)}.bmp`);
  execFileSync('sips', ['-s', 'format', 'bmp', png, '--out', bmp], { stdio: 'ignore' });
  const b = readFileSync(bmp);
  unlinkSync(bmp);
  const offset = b.readUInt32LE(10);
  const header = b.readUInt32LE(14);
  const w = b.readInt32LE(18);
  const rawH = b.readInt32LE(22);
  const h = Math.abs(rawH);
  const bpp = b.readUInt16LE(28);
  const row = Math.ceil((w * bpp) / 32) * 4;
  const palette = bpp <= 8 ? 14 + header : 0;
  const top = rawH > 0; // bottom-up rows
  return {
    w,
    h,
    at(x, y) {
      const r = top ? h - 1 - y : y;
      const p = offset + r * row;
      if (bpp === 8) {
        const i = palette + 4 * b[p + x];
        return (b[i] + b[i + 1] + b[i + 2]) / 3;
      }
      const i = p + (x * bpp) / 8;
      return (b[i] + b[i + 1] + b[i + 2]) / 3;
    },
  };
}

/** The staves in a picture, top to bottom: each its top and bottom line's height, between x0 and x1. */
function staves(png: string, x0: number, x1: number): [number, number][] {
  const img = pixels(png);
  const from = Math.max(0, Math.round(x0));
  const to = Math.min(img.w, Math.round(x1));
  const step = Math.max(1, Math.floor((to - from) / 400));
  const lines: number[] = [];
  let run: number[] = [];
  for (let y = 0; y < img.h; y++) {
    let dark = 0;
    let n = 0;
    for (let x = from; x < to; x += step, n++) if (img.at(x, y) < 140) dark++;
    if (dark / n > 0.75) run.push(y);
    else if (run.length) {
      lines.push((run[0] + run[run.length - 1]) / 2);
      run = [];
    }
  }
  if (run.length) lines.push((run[0] + run[run.length - 1]) / 2);
  // Five lines at the same spacing make a staff.
  const out: [number, number][] = [];
  for (let i = 0; i + 4 < lines.length; ) {
    const gaps = [1, 2, 3, 4].map((k) => lines[i + k] - lines[i + k - 1]);
    const mean = gaps.reduce((a, g) => a + g, 0) / 4;
    if (mean >= 6 && mean <= 40 && gaps.every((g) => Math.abs(g - mean) <= mean * 0.25)) {
      out.push([Math.round(lines[i]), Math.round(lines[i + 4])]);
      i += 5;
    } else i++;
  }
  return out;
}

const reviews: { review: Review; dir: string }[] = [];
for (const [file, dir] of [
  [join(data, 'library', 'review.json'), join(data, 'library')],
  [join(data, 'library-round1', 'review.json'), join(data, 'library-round1')],
]) {
  if (existsSync(file)) for (const r of JSON.parse(readFileSync(file, 'utf8')) as Review[]) reviews.push({ review: r, dir });
}
const titles = new Map<string, string>();
for (const f of [join(data, 'library', 'final-review.json'), join(data, 'library-round1', 'final-review.json')]) {
  if (existsSync(f)) for (const x of JSON.parse(readFileSync(f, 'utf8')) as { work: string; title: string }[]) if (!titles.has(x.work)) titles.set(x.work, x.title);
}

const sql: string[] = [];
let withStaves = 0;
let lineCount = 0;
for (const { review, dir } of reviews) {
  const title = titles.get(review.work);
  const song = title ? songs.find((s) => s.title.toLowerCase() === title.toLowerCase()) : undefined;
  if (!song) continue;
  const work = join(dir, 'review', review.work);
  if (!existsSync(join(work, 'bars.mpos'))) continue;
  const boxes = new Map<number, { x: number; w: number }>();
  for (const m of readFileSync(join(work, 'bars.mpos'), 'utf8').matchAll(/id="(\d+)" x="([\d.]+)" y="([\d.]+)" sx="([\d.]+)" sy="([\d.]+)"/g)) {
    boxes.set(Number(m[1]), { x: Number(m[2]) * UNIT, w: Number(m[4]) * UNIT });
  }
  // Which staff (counted down the system) each voice was taken from: every part's staves in order.
  const score = readMusicXml(unzipMxl(new Uint8Array(readFileSync(join(PDMX, review.mxl)))));
  const first = score.parts.map((_, i) => score.parts.slice(0, i).reduce((n, p) => n + p.staves, 0));
  const total = score.parts.reduce((n, p) => n + p.staves, 0);
  const voices = findVoices(score).lines.filter((l) => l.from).map((l) => ({ part: l.part, staff: first[l.from!.part] + l.from!.staff - 1 }));
  const counts: number[] = [];
  for (const l of review.lines) {
    const bars = l.bars.map((b) => boxes.get(b)).filter(Boolean) as { x: number; w: number }[];
    if (bars.length !== l.bars.length) continue;
    const x0 = Math.min(...bars.map((b) => b.x));
    const x1 = Math.max(...bars.map((b) => b.x + b.w));
    const png = join(dir, l.file);
    const found = existsSync(png) ? staves(png, x0, x1) : [];
    counts.push(found.length);
    const named = found.length === total && voices.length ? Object.fromEntries(voices.map((v) => [v.part, found[v.staff]])) : null;
    if (named) withStaves++;
    lineCount++;
    const layout = { bars: bars.map((b) => [Math.round(b.x), Math.round(b.x + b.w)]), ...(named ? { staves: named } : {}) };
    sql.push(`update song_line_sheets set layout = ${q(JSON.stringify(layout))} where song_id = ${q(song.id)} and line = ${l.line} and width = ${l.width} and height = ${l.height};`);
  }
  console.log(`${review.work.padEnd(26)} ${review.lines.length} lines; ${total} staves, found ${counts.join(',')}${counts.every((c) => c === total) ? '' : '  (some lines: bars only)'}`);
}
writeFileSync(join(data, 'library', 'line-layout.sql'), sql.join('\n') + '\n');
console.log(`${lineCount} lines with their bars, ${withStaves} with every voice's staff`);
