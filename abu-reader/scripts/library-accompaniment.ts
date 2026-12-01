/**
 * The library songs' accompaniments (abu-app/src/solfa/accompaniment.ts): each song's score's piano, organ or strings
 * beside its voices, note for note, as the app's converter takes it (`accompaniment` of musicXmlToSolfa). For the
 * songs in data/library/final-review.json, matched to the live songs by title (data/library/songs-now.json: id, title,
 * solfa), checked against the sol-fa the database has (the same notes, so the same beats and doh). Writes
 * data/library/accompaniment.sql; the admin listens to each before the song goes live.
 *
 *   npx tsx scripts/library-accompaniment.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { accompanimentOf, readMusicXml, unzipMxl } from '../../abu-app/src/musicxml';
import { parseSolfa } from '../../abu-app/src/solfa';

const PDMX = process.env.PDMX_DIR ?? '/Users/somtoo/Desktop/Somtoo projects/Sonkomusic app/apps/reader/data/pdmx';
const dir = join(__dirname, '..', 'data', 'library');
const songs = JSON.parse(readFileSync(join(dir, 'final-review.json'), 'utf8')) as { work: string; title: string; mxl: string; time: string; doh: number }[];
const live = JSON.parse(readFileSync(join(dir, 'songs-now.json'), 'utf8')) as { id: string; title: string; solfa: string }[];
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

const sql: string[] = [];
for (const s of songs) {
  const row = live.find((r) => r.title.toLowerCase() === s.title.toLowerCase());
  if (!row) continue;
  const score = readMusicXml(unzipMxl(new Uint8Array(readFileSync(join(PDMX, s.mxl)))));
  // The beats and doh of the song as the database has it (its key kept beside it), which the player goes by.
  const text = `key: ${['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'][s.doh]}\ntime: ${s.time}\n${row.solfa}`;
  const acc = accompanimentOf(score, text);
  if (!acc) continue;
  const total = parseSolfa(text).total;
  const lastEnd = Math.max(...acc.notes.map(([st, d]) => st + d));
  console.log(`${s.work.padEnd(22)} ${acc.label.padEnd(12)} ${acc.instrument.padEnd(8)} ${acc.notes.length} notes, to beat ${lastEnd} of ${total}`);
  sql.push(
    `insert into song_accompaniments (song_id, source, label, instrument, notes) values (${q(row.id)}, 'score', ${q(acc.label)}, '${acc.instrument}', ${q(JSON.stringify(acc.notes))})
     on conflict (song_id) do update set source = 'score', label = excluded.label, instrument = excluded.instrument, notes = excluded.notes, checked_by = null, checked_at = null;`,
  );
}
writeFileSync(join(dir, 'accompaniment.sql'), sql.join('\n') + '\n');
console.log(sql.length, 'songs with an accompaniment');
