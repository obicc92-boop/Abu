/**
 * One library song transcribed again from its score, as the converter reads it now, line for line beside the sheet's
 * pictures it already has (the owner, 3 December 2026, of It Is Well with My Soul (Tenor and Bass): "transcribe it again
 * from its file as four parts, with its sheet pictures, and put it back in Waiting for you to check"; it had been read
 * as one tenor and one bass: src/musicxml/satb.ts). Its lines of sol-fa are the score's own (MuseScore's bars' boxes in
 * data/library/review/<work>/bars.mpos, set as library-review.ts sets them), so each stays beside its picture; there
 * must be as many as the song has pictures. Kept from the song as it is (data/library/songs-now.json): its heading
 * lines (an admin's fixes to them) and its [Verses] block. Writes data/library/reconvert-<work>.sql: the text, key,
 * time and voices, back to Waiting with a note for the admin (every line's check goes, its text being new), and its
 * accompaniment from the same score (to listen to again).
 *
 *   esbuild-bundled: node <bundle> <work> <song id> <lines with pictures>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { musicXmlToSolfa, readMusicXml, unzipMxl } from '../../abu-app/src/musicxml';
import { parseKey, parseSolfa, partName, songVoices } from '../../abu-app/src/solfa';

const [work, songId, picturesArg] = process.argv.slice(2);
const dir = join(__dirname, '..', 'data', 'library');
const UNIT = 1 / 12;
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

const song = (JSON.parse(readFileSync(join(dir, 'songs-now.json'), 'utf8')) as { id: string; title: string; solfa: string; doh: number; time_signature: string }[]).find((s) => s.id === songId);
if (!song) throw new Error(`No song ${songId} in songs-now.json`);
const w = join(dir, 'review', work);
const bytes = new Uint8Array(readFileSync(join(w, 'score.mxl')));
const score = readMusicXml(unzipMxl(bytes));

// The sheet's lines: bars on the same page at the same height (library-review.ts).
const boxes = [...readFileSync(join(w, 'bars.mpos'), 'utf8').matchAll(/id="(\d+)" x="([\d.]+)" y="([\d.]+)" sx="([\d.]+)" sy="([\d.]+)" page="(\d+)"/g)].map((m) => ({
  bar: Number(m[1]),
  y: Number(m[3]) * UNIT,
  page: Number(m[6]),
}));
if (boxes.length !== score.measures.length) throw new Error(`MuseScore drew ${boxes.length} bars, the score has ${score.measures.length}`);
const systems: (typeof boxes)[] = [];
for (const b of boxes) {
  const last = systems.at(-1)?.[0];
  if (last && last.page === b.page && Math.abs(last.y - b.y) < 1) systems.at(-1)!.push(b);
  else systems.push([b]);
}
// A section starting inside a sheet's line starts a line of sol-fa of its own (library-review.ts).
const sections = new Set(
  musicXmlToSolfa(bytes)
    .lines.filter((l) => l.section)
    .map((l) => l.bars[0]),
);
const pieces: number[][] = [];
for (const s of systems) {
  let bars: number[] = [];
  for (const b of s) {
    if (bars.length && sections.has(b.bar)) {
      pieces.push(bars);
      bars = [];
    }
    bars.push(b.bar);
  }
  pieces.push(bars);
}
const c = musicXmlToSolfa(bytes, { systems: pieces });
if (c.lines.length !== Number(picturesArg)) throw new Error(`${c.lines.length} lines of sol-fa, but the song has ${picturesArg} pictures`);

// The song's heading lines as they are now (before its first line of music) and its [Verses] block, around the music.
const was = song.solfa.split('\n');
const firstMusic = was.findIndex((l) => /^[A-Z][A-Za-z0-9]*\s.*\|/.test(l) && !l.startsWith('W '));
const heading = was.slice(0, firstMusic).join('\n').trim();
const versesAt = was.findIndex((l) => /^\s*\[verses\]\s*$/i.test(l));
const verses = versesAt >= 0 ? was.slice(versesAt).join('\n').trim() : '';
const music = c.text.slice(c.text.indexOf('\n\n') + 2).trim();
const text = [heading, music, verses].filter(Boolean).join('\n\n') + '\n';

// Checked: it reads with no problems, every part's notes as the converter planned them, the time and key the score's.
const time = c.time;
const doh = parseKey(c.key)?.semitone ?? song.doh;
const parsed = parseSolfa(text, { time, key: doh });
if (!c.verified) throw new Error(`Not exact: ${c.mismatches.slice(0, 3).join('; ')}`);
if (parsed.errors.length) throw new Error(`Problems: ${parsed.errors.slice(0, 3).map((e) => e.message).join('; ')}`);
const voices = songVoices(parsed.parts, []);
const before = parseSolfa(song.solfa, { time: song.time_signature, key: song.doh }).parts;
const names = (ps: string[]) => ps.map(partName).join(', ').replace(/, ([^,]*)$/, ' and $1');
const note = `Transcribed again 03-12-2026 from its score as ${parsed.parts.length} parts (${names(parsed.parts)}): it had been read as ${names(before)} only. Check every line again, and its organ.`;
const sql = [
  `update songs set solfa = ${q(text)}, time_signature = ${q(time)}, doh = ${doh}, voices = ${q(voices ?? '')}, review = 'pending', review_note = ${q(note)}, reviewed_by = null, reviewed_at = null, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where id = ${q(song.id)} and solfa = ${q(song.solfa)};`,
  ...(c.accompaniment ? [`update song_accompaniments set notes = ${q(JSON.stringify(c.accompaniment.notes))}, checked_by = null, checked_at = null where song_id = ${q(song.id)};`] : []),
];
writeFileSync(join(dir, `reconvert-${work}.sql`), sql.join('\n') + '\n');
writeFileSync(join(dir, `reconvert-${work}.solfa`), text);
console.log(`${song.title}: ${parsed.parts.join(' ')} in ${c.lines.length} lines, ${time}, doh ${c.key}, ${voices}; ${c.accompaniment ? `its ${c.accompaniment.label.toLowerCase()} again, ${c.accompaniment.notes.length} notes` : 'no accompaniment'}`);
console.log(note);
