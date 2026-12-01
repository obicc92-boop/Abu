/**
 * The organ for the library's hymns (the owner, 1 December 2026, asked whether every four-part hymn should play with
 * its organ from the start: "Yes, I would like that"). A hymnal's four parts are what its organist plays, so a hymn's
 * written accompaniment is those parts, note for note, as they sound (tenor and bass from the doh below): the same
 * notes as SolfaScores' own Hymn style (src/solfa/made-accompaniment.ts), kept beside the song as written ones are, so
 * it plays from the start and an admin listens to it. For each song in data/library/songs-all.json (id, title, tags,
 * solfa, doh, time_signature, acc: whether it has an accompaniment already) with all four parts, tagged Hymn, or a
 * carol or hymn for a season (Christmas, Advent, Lent, Easter) that isn't a classical piece, a spiritual or a folk
 * song, and with no accompaniment yet (a written one is never replaced). Writes data/library/hymn-organ.sql.
 *
 *   npx tsx scripts/library-hymn-organ.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseSolfa } from '../../abu-app/src/solfa';
import { makeAccompaniment } from '../../abu-app/src/solfa/made-accompaniment';

const dir = join(__dirname, '..', 'data', 'library');
const songs = JSON.parse(readFileSync(join(dir, 'songs-all.json'), 'utf8')) as { id: string; title: string; tags: string; solfa: string; doh: number; time_signature: string; acc: number }[];
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const SEASON = ['Christmas', 'Advent', 'Lent', 'Easter'];
const NOT = ['Classical', 'Spiritual', 'Traditional'];
export const LABEL = 'Organ (the hymn’s parts)';

const sql: string[] = [];
for (const s of songs) {
  const tags = JSON.parse(s.tags || '[]') as string[];
  const hymn = tags.includes('Hymn') || (tags.some((t) => SEASON.includes(t)) && !tags.some((t) => NOT.includes(t)));
  const song = parseSolfa(s.solfa, { time: s.time_signature, key: s.doh });
  const four = ['S', 'A', 'T', 'B'].every((p) => (song.events[p] ?? []).length > 0);
  const why = s.acc ? 'has one' : !hymn ? 'not a hymn' : !four ? `parts ${song.parts.join('')}` : song.errors.length ? 'errors' : '';
  if (why) {
    console.log(`-  ${s.title.slice(0, 44).padEnd(44)} ${why}`);
    continue;
  }
  const acc = makeAccompaniment(song, 'hymn');
  console.log(`+  ${s.title.slice(0, 44).padEnd(44)} ${acc.notes.length} notes, to beat ${Math.max(...acc.notes.map(([a, d]) => a + d))} of ${song.total}`);
  sql.push(
    `insert into song_accompaniments (song_id, source, label, instrument, notes) values (${q(s.id)}, 'score', ${q(LABEL)}, 'organ', ${q(JSON.stringify(acc.notes))}) on conflict (song_id) do nothing;`,
  );
}
writeFileSync(join(dir, 'hymn-organ.sql'), sql.join('\n') + '\n');
console.log(sql.length, 'hymns get their organ');
