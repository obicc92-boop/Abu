/**
 * Checks that each library song's parts are whole and singable, which the checks before it don't prove: a
 * conversion is exact when the four lines play back as read, but a line can only hold what the score gives its
 * voice. Go Tell It on the Mountain went live with its alto and bass silent through most of the verse, the
 * upload having written them as chord notes in the soprano's and tenor's voices (owner, 30 November 2026).
 *
 * For each song (data/library/final.json, or converted uploads with --candidates):
 *   dropped  the score's sung notes no line has (a chord's other notes, a voice's notes on another's stem)
 *   silent   each lower part's rest while the soprano sings, as a share of the soprano's singing (in hymns
 *            every part sings throughout), and its longest such rest in beats
 *   crossed  time the alto sings above the soprano, the tenor above the alto, the bass above the tenor
 *   leaps    a part jumping more than an octave between notes
 *   range    notes outside the voice's range (sounding)
 *
 *   npx tsx scripts/library-quality.ts            # final.json
 *   npx tsx scripts/library-quality.ts --candidates
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { findVoices, readMusicXml, unzipMxl } from '../../abu-app/src/musicxml';
import { dohAt, dohTimeline, noteMidi, parseSolfa } from '../../abu-app/src/solfa';

const PDMX = process.env.PDMX_DIR ?? '/Users/somtoo/Desktop/Somtoo projects/Sonkomusic app/apps/reader/data/pdmx';
const dir = join(__dirname, '..', 'data', 'library');
const INSTRUMENT = /piano|organ|keyboard|harmonium|accomp|guitar|drum|percussion|violin|viola|cello|flute|clarinet|trumpet|horn|sax|harp|strings|synth|bass guitar|reduction/i;
const RANGE: Record<string, [number, number]> = { S: [57, 84], A: [52, 77], T: [45, 72], B: [36, 67] };
const EPS = 1e-6;

export interface Quality {
  dropped: number;
  notes: number;
  silent: Record<string, number>;
  longestRest: Record<string, number>;
  crossed: Record<string, number>;
  leaps: string[];
  range: string[];
}

/** The score's sung notes that no S/A/T/B line took. */
function droppedNotes(mxl: string): { dropped: number; notes: number } {
  const score = readMusicXml(unzipMxl(new Uint8Array(readFileSync(join(PDMX, mxl)))));
  const sung = score.parts.filter((p) => !INSTRUMENT.test(p.name));
  const parts = sung.length ? sung : score.parts;
  const { lines } = findVoices(score);
  const used = new Set(lines.map((l) => `${l.from?.part}:${l.from?.staff}`));
  const have = new Set(lines.flatMap((l) => l.notes.map((n) => `${Math.round(n.start * 1000)}:${n.midi}`)));
  let notes = 0;
  let dropped = 0;
  for (const p of parts) {
    const index = score.parts.indexOf(p);
    for (const n of p.notes) {
      if (n.midi === null || !used.has(`${index}:${n.staff}`)) continue;
      notes++;
      if (!have.has(`${Math.round(n.start * 1000)}:${n.midi}`)) dropped++;
    }
  }
  return { dropped, notes };
}

/** The parts' sounding notes, in beats and MIDI. */
function sounding(text: string, key: number) {
  const song = parseSolfa(text);
  const out: Record<string, { start: number; end: number; midi: number }[]> = {};
  for (const part of Object.keys(song.events)) {
    const timeline = dohTimeline(song, key, part);
    out[part] = song.events[part].map((ev) => ({ start: ev.start, end: ev.start + ev.dur, midi: noteMidi(part, ev, dohAt(timeline, ev.start)) }));
  }
  return { song, notes: out };
}

const at = (notes: { start: number; end: number; midi: number }[], t: number) => notes.find((n) => n.start <= t + EPS && t < n.end - EPS);

/** `key`: doh as semitones from C, for a text with no key line (as songs.doh keeps it), as the player takes it. */
export function quality(text: string, mxl: string, key = 0): Quality {
  const { notes: parts } = sounding(text, key);
  const { dropped, notes } = droppedNotes(mxl);
  // The top part (the tenor in a song for men) is the one the others are measured against.
  const top = ['S', 'A', 'T', 'B'].find((p) => parts[p]?.length) ?? 'S';
  const soprano = parts[top] ?? [];
  const sung = soprano.reduce((s, n) => s + n.end - n.start, 0) || 1;
  // Time steps at every note's start and end in any part, the parts compared between them.
  const marks = [...new Set(Object.values(parts).flatMap((ns) => ns.flatMap((n) => [n.start, n.end])))].sort((a, b) => a - b);
  const silent: Record<string, number> = {};
  const longestRest: Record<string, number> = {};
  const crossed: Record<string, number> = { AS: 0, TA: 0, BT: 0 };
  for (const p of Object.keys(parts)) if (p !== top) {
    silent[p] = 0;
    longestRest[p] = 0;
  }
  const run: Record<string, number> = {};
  for (let i = 0; i + 1 < marks.length; i++) {
    const t = (marks[i] + marks[i + 1]) / 2;
    const len = marks[i + 1] - marks[i];
    const s = at(soprano, t);
    const now: Record<string, number | undefined> = {};
    for (const p of Object.keys(parts)) now[p] = at(parts[p], t)?.midi;
    for (const p of Object.keys(silent)) {
      if (s && now[p] === undefined) {
        silent[p] += len;
        run[p] = (run[p] ?? 0) + len;
        longestRest[p] = Math.max(longestRest[p], run[p]);
      } else run[p] = 0;
    }
    if (now.A !== undefined && now.S !== undefined && now.A > now.S) crossed.AS += len;
    if (now.T !== undefined && now.A !== undefined && now.T > now.A + 2) crossed.TA += len;
    if (now.B !== undefined && now.T !== undefined && now.B > now.T) crossed.BT += len;
  }
  for (const p of Object.keys(silent)) silent[p] = Math.round((silent[p] / sung) * 1000) / 1000;
  for (const k of Object.keys(crossed)) crossed[k] = Math.round((crossed[k] / sung) * 1000) / 1000;
  const leaps: string[] = [];
  const range: string[] = [];
  for (const [p, ns] of Object.entries(parts)) {
    ns.forEach((n, i) => {
      const prev = ns[i - 1];
      // More than an octave from the note before, with no rest between. The tune may leap up to a tenth from a
      // held note, at a breath (What Child Is This: "an-gels sing" on t1, then "Haste" on r').
      const leap = prev && Math.abs(prev.end - n.start) < EPS ? Math.abs(n.midi - prev.midi) : 0;
      const breath = p === 'S' && prev && prev.end - prev.start >= 1 - EPS && leap <= 16;
      if (leap > 12 && !breath) leaps.push(`${p} beat ${n.start}: ${prev!.midi}→${n.midi}`);
      const r = RANGE[p[0]];
      if (r && (n.midi < r[0] || n.midi > r[1])) range.push(`${p} beat ${n.start}: ${n.midi}`);
    });
  }
  return { dropped, notes, silent, longestRest, crossed, leaps, range };
}

if (require.main === module) {
  const candidates = process.argv.includes('--candidates');
  const report: Record<string, unknown> = {};
  if (candidates) {
    const converted = JSON.parse(readFileSync(join(dir, 'converted.json'), 'utf8')) as Record<string, { mxl: string; text?: string; exact?: boolean }[]>;
    for (const [work, ups] of Object.entries(converted)) {
      report[work] = ups.filter((u) => u.exact && u.text).map((u) => {
        try {
          return { mxl: u.mxl, ...quality(u.text!, u.mxl) };
        } catch (e) {
          return { mxl: u.mxl, failed: (e as Error).message };
        }
      });
    }
    writeFileSync(join(dir, 'quality-candidates.json'), JSON.stringify(report));
    console.log('wrote quality-candidates.json');
  } else {
    const final = JSON.parse(readFileSync(join(dir, 'final.json'), 'utf8')) as { work: string; solfa: string; mxl: string; doh: number; time: string }[];
    for (const s of final) {
      // The song's key and time are kept beside its text (songs.doh, songs.time), not in it.
      const q = quality(`time: ${s.time}\n${s.solfa}`, s.mxl, s.doh);
      report[s.work] = q;
      const silent = Object.entries(q.silent).map(([p, v]) => `${p} ${(v * 100).toFixed(0)}% (longest ${q.longestRest[p]})`).join(', ');
      const crossed = Object.entries(q.crossed).filter(([, v]) => v > 0).map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`).join(' ');
      console.log(`${s.work.padEnd(22)} dropped ${q.dropped}/${q.notes} | silent ${silent} | crossed ${crossed || '-'} | leaps ${q.leaps.length} | range ${q.range.length}`);
    }
    writeFileSync(join(dir, 'quality.json'), JSON.stringify(report, null, 1));
  }
}
