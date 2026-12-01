/**
 * The library songs whose pickup filled a whole bar (the owner, 1 December 2026, of O Come, All Ye Faithful's "O":
 * "why is there always this rest at the beginning of most songs?"): the converter took a short first bar for a
 * pickup only when the file marked it (src/musicxml/read.ts, fixed). Each song in data/library/songs-all.json (the
 * database's: id, title, solfa, doh, time_signature) is matched by title to the upload it came from
 * (data/library/final-review.json and data/library-round1/final-review.json); where the upload's first bar is short,
 * the empty beats after its pickup come out of the first bar of each part's row, in the text as it is now (an admin's
 * fixes kept). Proved: every note the same, those after the first bar that many beats sooner. The organ made from a
 * hymn's parts is made again from the new text; a score's accompaniment moves the same way. Writes
 * data/library/pickups.sql.
 *
 *   npx tsx scripts/library-pickups.ts
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { readMusicXml, unzipMxl } from '../../abu-app/src/musicxml';
import { parseSolfa } from '../../abu-app/src/solfa';
import { makeAccompaniment } from '../../abu-app/src/solfa/made-accompaniment';

const PDMX = process.env.PDMX_DIR ?? '/Users/somtoo/Desktop/Somtoo projects/Sonkomusic app/apps/reader/data/pdmx';
const dir = join(__dirname, '..', 'data', 'library');
const songs = JSON.parse(readFileSync(join(dir, 'songs-all.json'), 'utf8')) as { id: string; title: string; solfa: string; doh: number; time_signature: string }[];
const sources = [join(dir, 'final-review.json'), join(dir, '..', 'library-round1', 'final-review.json')]
  .filter((f) => existsSync(f))
  .flatMap((f) => JSON.parse(readFileSync(f, 'utf8')) as { title: string; mxl: string }[]);
const accs = JSON.parse(readFileSync(join(dir, 'accompaniments-now.json'), 'utf8')) as { song_id: string; label: string; notes: string }[];
const ORGAN = 'Organ (the hymn’s parts)';
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** The text with `k` empty beats taken off the end of the first bar of each part's row in its first line of music. */
function trimmed(text: string, k: number): string | null {
  const lines = text.split('\n');
  const first = lines.findIndex((l) => /^[SATB]\s/.test(l));
  if (first < 0) return null;
  for (let i = first; i < lines.length && lines[i].trim(); i++) {
    if (!/^[SATB]\s/.test(lines[i])) continue;
    const bar = lines[i].indexOf('|');
    if (bar < 0) return null;
    const head = lines[i].slice(0, bar);
    const beats = head.split(':');
    const gone = beats.slice(beats.length - k);
    // Only empty beats come off (nothing in them, not even a marking).
    if (beats.length <= k || gone.some((b) => b.trim())) return null;
    lines[i] = beats.slice(0, beats.length - k).join(':').trimEnd() + ' ' + lines[i].slice(bar);
  }
  return lines.join('\n');
}

const sql: string[] = [];
for (const s of songs) {
  const src = sources.find((x) => x.title.toLowerCase() === s.title.toLowerCase());
  if (!src) continue;
  const score = readMusicXml(unzipMxl(new Uint8Array(readFileSync(join(PDMX, src.mxl)))));
  const time = score.times[0] ?? { beats: 4, beatType: 4 };
  const m0 = score.measures[0];
  if (!m0?.implicit) continue;
  const beatQ = 4 / time.beatType;
  const pickup = Math.ceil(m0.length / beatQ - 1e-6);
  const k = time.beats - pickup;
  const before = parseSolfa(s.solfa, { time: s.time_signature, key: s.doh });
  // Already a pickup in the text (the file marked it): nothing to do.
  const row = s.solfa.split('\n').find((l) => /^[SATB]\s/.test(l)) ?? '';
  const written = row.slice(0, Math.max(0, row.indexOf('|'))).split(':').length;
  if (k <= 0 || written === pickup) continue;
  const text = trimmed(s.solfa, k);
  if (!text) {
    console.log(`?  ${s.title}: its first bar doesn't end in ${k} empty beats; left as it is`);
    continue;
  }
  const after = parseSolfa(text, { time: s.time_signature, key: s.doh });
  // Proof: the same notes, words and parts; after the first bar, k beats sooner.
  const problems: string[] = [];
  if (after.errors.length) problems.push(after.errors[0].message);
  for (const p of before.parts) {
    const a = before.events[p] ?? [];
    const b = after.events[p] ?? [];
    if (a.length !== b.length) problems.push(`${p}: ${b.length} notes, was ${a.length}`);
    a.forEach((e, i) => {
      const f = b[i];
      const want = e.start >= time.beats - 1e-6 ? e.start - k : e.start;
      if (f && (Math.abs(f.start - want) > 1e-6 || f.dur !== e.dur || f.deg !== e.deg || f.oct !== e.oct || (f.lyric ?? '') !== (e.lyric ?? ''))) problems.push(`${p} note ${i + 1}`);
    });
  }
  if (Math.abs(after.total - (before.total - k)) > 1e-6) problems.push(`total ${after.total}, was ${before.total}`);
  if (problems.length) {
    console.log(`!  ${s.title}: ${problems.slice(0, 3).join('; ')}`);
    continue;
  }
  sql.push(`update songs set solfa = ${q(text)}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where id = ${q(s.id)} and solfa = ${q(s.solfa)};`);
  const acc = accs.find((a) => a.song_id === s.id);
  let accNote = '';
  if (acc?.label === ORGAN) {
    sql.push(`update song_accompaniments set notes = ${q(JSON.stringify(makeAccompaniment(after, 'hymn').notes))}, checked_by = null, checked_at = null where song_id = ${q(s.id)};`);
    accNote = ', its organ made again';
  } else if (acc) {
    const notes = (JSON.parse(acc.notes) as [number, number, number][]).map(([st, d, f]) => [st >= time.beats - 1e-6 ? st - k : st, d, f]);
    sql.push(`update song_accompaniments set notes = ${q(JSON.stringify(notes))}, checked_by = null, checked_at = null where song_id = ${q(s.id)};`);
    accNote = `, its ${acc.label.toLowerCase()} moved too`;
  }
  console.log(`+  ${s.title.padEnd(40)} pickup of ${pickup} beat${pickup > 1 ? 's' : ''}: ${k} empty beats out${accNote}`);
}
writeFileSync(join(dir, 'pickups.sql'), sql.join('\n') + '\n');
console.log(sql.length, 'statements');
