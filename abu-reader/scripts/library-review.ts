/**
 * The library's songs for an admin to check line by line (owner, 30 November 2026: "place the original sheets line
 * by line with the transcribed software line by line so that the admin will check… all of the lines… before any
 * songs are approved… there has to be a human check").
 *
 * For each work in data/library/review-plan.json ({ work, mxl }), MuseScore 4 draws the original score as its
 * uploader set it (a PDF, each page as a picture, and every bar's box), the score's own lines of music are found
 * from the bars' boxes, the sol-fa is written a line for each of them, and each line of the sheet is cut out as a
 * picture. Writes data/library/review/<work>/ (sheet.pdf, line-1.png…) and data/library/review.json.
 *
 *   npx tsx scripts/library-review.ts
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { musicXmlToSolfa, readMusicXml, unzipMxl } from '../../abu-app/src/musicxml';

const PDMX = process.env.PDMX_DIR ?? '/Users/somtoo/Desktop/Somtoo projects/Sonkomusic app/apps/reader/data/pdmx';
const MSCORE = process.env.MSCORE ?? '/Users/somtoo/Applications/MuseScore 4.app/Contents/MacOS/mscore';
const DPI = 200;
/** MuseScore's bar boxes, drawn with `-r`, are in twelfths of a pixel at that resolution. */
const UNIT = 1 / 12;
const dir = join(__dirname, '..', 'data', 'library');
const out = join(dir, 'review');

interface Box {
  bar: number;
  x: number;
  y: number;
  w: number;
  h: number;
  page: number;
}

const plan = JSON.parse(readFileSync(join(dir, 'review-plan.json'), 'utf8')) as { work: string; mxl: string }[];
mkdirSync(out, { recursive: true });

// 1. MuseScore draws every score at once: a PDF, the pages as pictures, and the bars' boxes.
// --drawn: a score MuseScore has already drawn (its PDF, pages and bars there) isn't drawn again.
const drawn = (work: string) => process.argv.includes('--drawn') && ['sheet.pdf', 'bars.mpos'].every((f) => existsSync(join(out, work, f)));
const jobs = plan.filter(({ work }) => !drawn(work)).map(({ work, mxl }) => {
  const w = join(out, work);
  rmSync(w, { recursive: true, force: true });
  mkdirSync(w, { recursive: true });
  copyFileSync(join(PDMX, mxl), join(w, 'score.mxl'));
  return { in: join(w, 'score.mxl'), out: [join(w, 'sheet.pdf'), join(w, 'page.png'), join(w, 'bars.mpos')] };
});
writeFileSync(join(out, 'jobs.json'), JSON.stringify(jobs));
if (jobs.length) execFileSync(MSCORE, ['-r', String(DPI), '-j', join(out, 'jobs.json')], { stdio: 'ignore' });

const pngSize = (file: string) => {
  const info = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { encoding: 'utf8' });
  return { w: Number(info.match(/pixelWidth: (\d+)/)![1]), h: Number(info.match(/pixelHeight: (\d+)/)![1]) };
};

const bottomOf = (s: Box[]) => s[0].y + Math.max(...s.map((b) => b.h));

const review = [];
for (const { work, mxl } of plan) {
  const w = join(out, work);
  const boxes: Box[] = [...readFileSync(join(w, 'bars.mpos'), 'utf8').matchAll(/id="(\d+)" x="([\d.]+)" y="([\d.]+)" sx="([\d.]+)" sy="([\d.]+)" page="(\d+)"/g)].map((m) => ({
    bar: Number(m[1]),
    x: Number(m[2]) * UNIT,
    y: Number(m[3]) * UNIT,
    w: Number(m[4]) * UNIT,
    h: Number(m[5]) * UNIT,
    page: Number(m[6]),
  }));
  const bytes = new Uint8Array(readFileSync(join(PDMX, mxl)));
  const score = readMusicXml(unzipMxl(bytes));
  if (boxes.length !== score.measures.length) {
    console.log(`SKIP ${work}: MuseScore drew ${boxes.length} bars, the score has ${score.measures.length}`);
    continue;
  }
  // 2. The sheet's lines: bars on the same page at the same height.
  const systems: Box[][] = [];
  for (const b of boxes) {
    const last = systems.at(-1)?.[0];
    if (last && last.page === b.page && Math.abs(last.y - b.y) < 1) systems.at(-1)!.push(b);
    else systems.push([b]);
  }
  // A section starting inside a sheet's line (Go Tell It's verse after the chorus's last bars) starts a line of
  // sol-fa of its own, so its name is over its own notes; both lines show that line of the sheet. Where sections
  // start: as the converter starts them when it sets the lines itself.
  const sections = new Set(
    musicXmlToSolfa(bytes)
      .lines.filter((l) => l.section)
      .map((l) => l.bars[0]),
  );
  const pieces: { bars: number[]; system: number }[] = [];
  systems.forEach((s, si) => {
    let bars: number[] = [];
    for (const b of s) {
      if (bars.length && sections.has(b.bar)) {
        pieces.push({ bars, system: si });
        bars = [];
      }
      bars.push(b.bar);
    }
    pieces.push({ bars, system: si });
  });
  const c = musicXmlToSolfa(bytes, { systems: pieces.map((p) => p.bars) });
  // 3. Each line cut from its page: down to halfway to the next line (its words, under a melody's staff, included),
  // up from halfway from the line before (or the space above it at the top of a page).
  const pages = readdirSync(w)
    .filter((f) => /^page-\d+\.png$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
  const cut = systems.map((s, i) => {
    const page = s[0].page;
    const file = join(w, pages[page]);
    const size = pngSize(file);
    // The bars must lie on the page as drawn, or the scale is wrong and the cut misses the music.
    // (A short last line is fine; the song's widest line reaches most of the way across.)
    const right = Math.max(...s.map((b) => b.x + b.w));
    const widest = Math.max(...boxes.map((b) => b.x + b.w));
    if (right > size.w || widest < size.w * 0.6 || bottomOf(s) > size.h) throw new Error(`${work}: line ${i + 1}'s bars (to ${Math.round(right)} px) don't fit the page (${size.w} px)`);
    const top = s[0].y;
    const bottom = top + Math.max(...s.map((b) => b.h));
    const prev = systems[i - 1]?.[0].page === page ? systems[i - 1] : null;
    const next = systems[i + 1]?.[0].page === page ? systems[i + 1] : null;
    const gap = next ? next[0].y - bottom : prev ? top - (prev[0].y + Math.max(...prev.map((b) => b.h))) : bottom - top;
    const y0 = Math.max(0, Math.round(prev ? (prev[0].y + Math.max(...prev.map((b) => b.h)) + top) / 2 : top - Math.min(top, Math.max(60, gap / 2))));
    const y1 = Math.min(size.h, Math.round(next ? (bottom + next[0].y) / 2 : bottom + Math.max(60, gap / 2)));
    const name = `line-${i + 1}.png`;
    execFileSync('sips', ['-c', String(y1 - y0), String(size.w), '--cropOffset', String(y0), '0', file, '--out', join(w, name)], { stdio: 'ignore' });
    return { file: join('review', work, name), width: size.w, height: y1 - y0 };
  });
  const lines = pieces.map((p, i) => ({ line: i + 1, ...cut[p.system], bars: p.bars }));
  review.push({ work, mxl, title: c.title, composer: c.composer, key: c.key, time: c.time, tempo: c.tempo, parts: c.parts.join(''), exact: c.verified && c.problems.length === 0, problems: [...c.problems, ...c.mismatches].slice(0, 3), text: c.text, lines, sheet: join('review', work, 'sheet.pdf') });
  console.log(`${work.padEnd(22)} ${systems.length} sheet lines${pieces.length > systems.length ? ` (${pieces.length} in sol-fa)` : ''}, ${boxes.length} bars, ${c.parts.join('')}${c.verified && !c.problems.length ? '' : '  NOT EXACT ' + [...c.problems, ...c.mismatches][0]}`);
}
writeFileSync(join(dir, 'review.json'), JSON.stringify(review, null, 1));
if (!existsSync(join(dir, 'review.json'))) process.exit(1);
