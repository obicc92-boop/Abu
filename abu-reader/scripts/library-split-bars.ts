/**
 * The library songs whose bars were padded with rests by the converter (the owner, 3 December 2026, of When I Survey
 * the Wondrous Cross: "This song is originally on 3/4 time but it's transcribed in 4/4 time"): two causes, both fixed
 * in src/musicxml/read.ts and to-solfa.ts.
 *  - A file with no time signature (When I Survey, Shenandoah) was read as 4/4: each 3-beat bar got a beat of rest.
 *  - A bar a sheet splits at a line break (a hymn's line ending "died," and the next starting on its pickup "my"): each
 *    half was filled out to a whole bar, a beat or more of rest at every such line break.
 * Each song in the database (data/library/songs-now.json: id, title, solfa, doh, time_signature; and
 * accompaniments-now.json) is matched by title to the upload it came from (final-review.json of both rounds; its score,
 * read again by the fixed reader, says how full each bar really is). In the text as it is now (an admin's fixes kept):
 * each bar's empty beats past what it really holds come out (only beats with nothing in them, in every part's row): a
 * split bar's halves stay where the sheet has them, ending one line and starting the next, which the reader takes for
 * one bar (as the owner fixed some by hand that day). The time is set to the score's. A live song whose only change
 * would be the empty beat after its last note is left as it is. Proved: every note, its length and syllable the same, each a
 * number of beats sooner that only grows through the song, no new problems. A hymn's organ made from its parts is
 * made again; a score's accompaniment moves the same way. Each song goes back to Waiting with a note for the admin on the
 * lines corrected (the owner, the same day: "the corrected songs should go back to the admin with a note on the
 * corrected lines"); those lines' checks no longer match their text, so Check line by line asks for them again, and the
 * others stay checked. Writes data/library/split-bars.sql.
 *
 *   npx tsx scripts/library-split-bars.ts
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { readMusicXml, unzipMxl } from '../../abu-app/src/musicxml';
import { parseSolfa, type ParsedSong } from '../../abu-app/src/solfa';
import { makeAccompaniment } from '../../abu-app/src/solfa/made-accompaniment';

const PDMX = process.env.PDMX_DIR ?? '/Users/somtoo/Desktop/Somtoo projects/Sonkomusic app/apps/reader/data/pdmx';
const dir = join(__dirname, '..', 'data', 'library');
const songs = JSON.parse(readFileSync(join(dir, 'songs-now.json'), 'utf8')) as { id: string; title: string; solfa: string; doh: number; time_signature: string; audience: string; review: string | null }[];
const TODAY = process.env.TODAY ?? new Date().toISOString().slice(0, 10).split('-').reverse().join('-');
/** "1", "1 and 3", "1–5", "1, 2 and 4–6": line numbers as a person reads them. */
function numbers(ns: number[]): string {
  const runs: string[] = [];
  for (let i = 0; i < ns.length; ) {
    let j = i;
    while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++;
    runs.push(j - i >= 2 ? `${ns[i]}–${ns[j]}` : j > i ? `${ns[i]}, ${ns[j]}` : `${ns[i]}`);
    i = j + 1;
  }
  const all = runs.join(', ').split(', ');
  return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}` : all[0];
}
const rounds = [join(dir, 'final-review.json'), join(dir, '..', 'library-round1', 'final-review.json')].filter((f) => existsSync(f));
const sources = rounds.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')) as { work?: string; title: string; mxl: string }[]);
const accs = JSON.parse(readFileSync(join(dir, 'accompaniments-now.json'), 'utf8')) as { song_id: string; label: string; notes: string }[];
const ORGAN = 'Organ (the hymn’s parts)';
const EPS = 1e-6;
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Splits at `sep`, not inside braces (a mark such as {:|}). */
function splitOut(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '{') depth++;
    if (ch === '}') depth = Math.max(0, depth - 1);
    if (ch === sep && depth === 0) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

const PART_ROW = /^([A-Z][A-Za-z0-9]*)(\s+)(.*)$/;
interface Row {
  at: number;
  kind: 'part' | 'words';
  label: string;
  /** A part's bars (beats as written), and what comes after its last barline. */
  bars?: string[][];
  tail?: string;
  /** Words: the part they're under. */
  under?: string;
}
interface Line {
  rows: Row[];
}

/** The lines of music in the text: blocks of rows with parts, up to a [Verses] block. */
function linesOf(text: string[]): Line[] {
  const out: Line[] = [];
  let cur: Line | null = null;
  let lastPart = '';
  for (let i = 0; i < text.length; i++) {
    const t = text[i];
    if (/^\s*\[verses\]\s*$/i.test(t)) break;
    const m = PART_ROW.exec(t);
    if (!t.trim() || !m) {
      if (cur && !t.trim()) cur = null;
      continue;
    }
    if (m[1] === 'W') {
      if (cur) cur.rows.push({ at: i, kind: 'words', label: 'W', under: lastPart });
      continue;
    }
    if (!m[3].includes('|')) continue;
    if (!cur) out.push((cur = { rows: [] }));
    const pieces = splitOut(m[3], '|');
    lastPart = m[1];
    cur.rows.push({ at: i, kind: 'part', label: m[1], bars: pieces.slice(0, -1).map((b) => splitOut(b, ':')), tail: pieces[pieces.length - 1] });
  }
  return out;
}

const empty = (beat: string) => !beat.trim();
const barText = (beats: string[]) => beats.map((b) => b.trim()).join(' :').replace(/^\s+/, '');

/** Takes off a part's empty beats past `keep` (null when one of them isn't empty). */
function cut(beats: string[], keep: number): string[] | null {
  if (beats.length <= keep) return beats;
  if (beats.slice(keep).some((b) => !empty(b))) return null;
  return beats.slice(0, keep);
}

const sql: string[] = [];
let changed = 0;
for (const s of songs) {
  const src = sources.find((x) => x.title.toLowerCase() === s.title.toLowerCase());
  if (!src) continue;
  const reviewed = src.work ? join(dir, 'review', src.work, 'score.mxl') : '';
  const file = reviewed && existsSync(reviewed) ? reviewed : join(PDMX, src.mxl);
  if (!existsSync(file)) continue;
  const score = readMusicXml(unzipMxl(new Uint8Array(readFileSync(file))));
  const time = score.times[0] ?? { at: 0, beats: 4, beatType: 4 };
  const beatQ = 4 / time.beatType;
  const timeText = `${time.beats}/${time.beatType}`;
  const measures = score.measures;
  // What each bar really holds, in beats: a whole bar, or a pickup's, a split half's, a closing bar's beats.
  const holds = measures.map((m, i) => (m.implicit || m.split || (i === measures.length - 1 && m.length < time.beats * beatQ - EPS) ? Math.ceil(m.length / beatQ - EPS) : time.beats));
  const text = s.solfa.split('\n');
  const lines = linesOf(text);
  const parts = lines[0]?.rows.filter((r) => r.kind === 'part').map((r) => r.label) ?? [];
  const barsIn = lines.map((l) => l.rows.find((r) => r.kind === 'part')?.bars?.length ?? 0);
  const total = barsIn.reduce((a, b) => a + b, 0);
  const timeWrong = s.time_signature !== timeText;
  const anyPadded = lines.some((l, li) => l.rows.some((r) => r.kind === 'part' && r.bars!.some((b, bi) => b.length > holds[barsIn.slice(0, li).reduce((a, x) => a + x, 0) + bi])));
  if (!timeWrong && !anyPadded) continue;
  if (total !== measures.length || lines.some((l) => l.rows.some((r) => r.kind === 'part' && r.bars!.length !== l.rows.find((x) => x.kind === 'part')!.bars!.length))) {
    console.log(`?  ${s.title}: its bars (${total}) don't match its score's (${measures.length}); left as it is`);
    continue;
  }
  const before = parseSolfa(s.solfa, { time: s.time_signature, key: s.doh });
  // Where each bar starts as written now (beats from the song's start), before anything is cut.
  const firstRows = lines.map((l) => l.rows.find((r) => r.kind === 'part')!);
  const oldLens = firstRows.flatMap((r) => r.bars!.map((b) => b.length));
  const oldStart = oldLens.map((_, i) => oldLens.slice(0, i).reduce((a, x) => a + x, 0));
  // Each bar's beats cut to what it holds, in every part's row.
  let g = 0;
  let bad = '';
  for (const l of lines) {
    const n = barsIn[lines.indexOf(l)];
    for (const r of l.rows.filter((x) => x.kind === 'part')) {
      r.bars = r.bars!.map((b, bi) => {
        const kept = cut(b, holds[g + bi]);
        if (!kept) bad ||= `${r.label}, bar ${g + bi + 1} has notes past its ${holds[g + bi]} beats`;
        return kept ?? b;
      });
    }
    g += n;
  }
  if (bad) {
    console.log(`?  ${s.title}: ${bad}; left as it is`);
    continue;
  }
  // The rows written again.
  for (const l of lines) {
    for (const r of l.rows.filter((x) => x.kind === 'part')) {
      const m = PART_ROW.exec(text[r.at])!;
      text[r.at] = `${m[1]}${m[2]}${r.bars!.map(barText).join(' | ')} |${r.tail ?? ''}`;
    }
  }
  const fixed = text.join('\n').replace(/^time:\s*\S+/m, `time: ${timeText}`);
  const after = parseSolfa(fixed, { time: timeText, key: s.doh });
  // Proof: the same notes, lengths and syllables, each sooner by a number of beats that only grows.
  const problems: string[] = [];
  const known = new Set(before.errors.map((e) => e.message));
  const fresh = after.errors.filter((e) => !known.has(e.message));
  if (fresh.length) problems.push(fresh[0].message);
  for (const p of parts) {
    const a = before.events[p] ?? [];
    const b = after.events[p] ?? [];
    if (a.length !== b.length) problems.push(`${p}: ${b.length} notes, was ${a.length}`);
    let shift = 0;
    a.forEach((e, i) => {
      const f = b[i];
      if (!f) return;
      const d = e.start - f.start;
      if (d < shift - EPS || f.dur !== e.dur || f.deg !== e.deg || f.oct !== e.oct || (f.lyric ?? '') !== (e.lyric ?? '') || !!f.slurred !== !!e.slurred) problems.push(`${p} note ${i + 1}`);
      shift = Math.max(shift, d);
    });
  }
  if (problems.length) {
    console.log(`!  ${s.title}: ${problems.slice(0, 3).join('; ')}`);
    continue;
  }
  // Only the empty beat after its last note, on a song already live: not worth taking it down for.
  const cutBars = firstRows.flatMap((r) => r.bars!.map((b) => b.length));
  const changedBars = cutBars.flatMap((n, i) => (n !== oldLens[i] ? [i] : []));
  if (s.review === 'approved' && s.time_signature === timeText && changedBars.every((i) => i === cutBars.length - 1)) {
    console.log(`=  ${s.title}: live, and only its last bar's empty beat to take out; left as it is`);
    continue;
  }
  changed++;
  const out = before.total - after.total;
  // The lines of music corrected (counted from 1, as Check line by line counts them), for the admin's note.
  const was = s.solfa.split('\n');
  const corrected = lines.flatMap((l, li) => (l.rows.some((r) => was[r.at] !== text[r.at]) ? [li + 1] : []));
  const note =
    `Corrected ${TODAY}: rests the converter had added are taken out (every note and word the same)` +
    (s.time_signature === timeText ? '' : `; the time is ${timeText}, not ${s.time_signature}`) +
    `. Check again: line${corrected.length === 1 ? '' : 's'} ${numbers(corrected)}.`;
  // Back to Waiting with the note; a song an admin said no to stays so, with what they said.
  const back = s.audience === 'everyone' && s.review !== 'declined' ? `, review = 'pending', review_note = ${q(note)}, reviewed_by = null, reviewed_at = null` : '';
  sql.push(
    `update songs set solfa = ${q(fixed)}, time_signature = ${q(timeText)}${back}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where id = ${q(s.id)} and solfa = ${q(s.solfa)};`,
  );
  console.log(`   ${note}`);
  // Where each old beat is now: the beats taken out before it.
  const soprano = parts[0];
  const pairs = (before.events[soprano] ?? []).map((e, i) => [e.start, after.events[soprano][i].start] as const);
  const now = (beat: number) => {
    let best: readonly [number, number] = [0, 0];
    for (const p of pairs) if (p[0] <= beat + EPS) best = p;
    return beat - (best[0] - best[1]);
  };
  const acc = accs.find((a) => a.song_id === s.id);
  let accNote = '';
  if (acc?.label === ORGAN) {
    sql.push(`update song_accompaniments set notes = ${q(JSON.stringify(makeAccompaniment(after as ParsedSong, 'hymn').notes))}, checked_by = null, checked_at = null where song_id = ${q(s.id)};`);
    accNote = ', its organ made again';
  } else if (acc) {
    const notes = (JSON.parse(acc.notes) as [number, number, number][]).map(([st, d, f]) => [now(st), d, f]);
    sql.push(`update song_accompaniments set notes = ${q(JSON.stringify(notes))}, checked_by = null, checked_at = null where song_id = ${q(s.id)};`);
    accNote = `, its ${acc.label.toLowerCase()} moved too`;
  }
  console.log(`+  ${s.title.padEnd(40)} ${s.time_signature === timeText ? timeText : `${s.time_signature} → ${timeText}`}: ${out} beat${out === 1 ? '' : 's'} of rest out${accNote}${s.review === 'approved' ? ' (was live: back to Waiting)' : s.review === 'declined' ? ' (said no to: stays so)' : ''}`);
}
writeFileSync(join(dir, 'split-bars.sql'), sql.join('\n') + '\n');
console.log(`${changed} songs, ${sql.length} statements`);
