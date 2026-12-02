/**
 * The library songs' accompaniments (abu-app/src/solfa/accompaniment.ts): each song's score's piano, organ or strings
 * beside its voices, note for note, as the app's converter takes it (`accompaniment` of musicXmlToSolfa). For the
 * songs in data/library/final-review.json, matched to the live songs by title (data/library/songs-now.json: id, title,
 * solfa), checked against the sol-fa the database has (the same notes, so the same beats and doh). Writes
 * data/library/accompaniment.sql; the admin listens to each before the song goes live.
 *
 * A song whose own upload has no accompaniment can take the one its composer wrote from another upload of the same
 * piece (the owner, 1 December 2026: "songs that has official accompaniments like Hallelujah chorus… you should make
 * some research to add the accompaniments"): library-works.json's "accompaniment" ({ mxl, parts?, label? }: the
 * upload, which of its parts (a pattern on their names; all its instruments if none) and the name to show). Taken
 * only if that upload's voices sing every note of the song's at the same beat (in one key or another: the
 * accompaniment is moved by the same step), so its bars are the song's.
 *
 * Its "layers" ([{ parts, label }]) are more of the upload's instruments, each played on its own sound beside the
 * main one (the owner, 2 December 2026: Handel's trumpets and timpani over the Hallelujah's strings, "add … as extra
 * layers"; abu-app/src/solfa/accompaniment.ts, AccLayer), taken note for note the same way.
 *
 *   npx tsx scripts/library-accompaniment.ts                         every song
 *   npx tsx scripts/library-accompaniment.ts --only hallelujah-chorus  one work (the others' checks kept)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { accompanimentOf, musicXmlToSolfa, readMusicXml, unzipMxl } from '../../abu-app/src/musicxml';
import type { XScore } from '../../abu-app/src/musicxml/read';
import { accompanimentParts } from '../../abu-app/src/musicxml/satb';
import { parseSolfa } from '../../abu-app/src/solfa';
import { instrumentFor, layerSoundFor, type AccLayer } from '../../abu-app/src/solfa/accompaniment';

const PDMX = process.env.PDMX_DIR ?? '/Users/somtoo/Desktop/Somtoo projects/Sonkomusic app/apps/reader/data/pdmx';
const dir = join(__dirname, '..', 'data', 'library');
const songs = JSON.parse(readFileSync(join(dir, 'final-review.json'), 'utf8')) as { work: string; title: string; mxl: string; time: string; doh: number; original: string }[];
const live = JSON.parse(readFileSync(join(dir, 'songs-now.json'), 'utf8')) as { id: string; title: string; solfa: string }[];
const works = JSON.parse(readFileSync(join(__dirname, 'library-works.json'), 'utf8')) as {
  id: string;
  accompaniment?: { mxl: string; parts?: string; label?: string; layers?: { parts: string; label: string }[] };
}[];
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const KEY_OF: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11 };

/** Every part's notes as [beat, length, pitch]. */
function voices(text: string, doh: number) {
  const out: Record<string, number[][]> = {};
  for (const [part, evs] of Object.entries(parseSolfa(text).events)) out[part] = evs.map((e) => [e.start, e.dur, doh + e.deg + 12 * e.oct]);
  return out;
}

/** The step from the other upload's voices to the song's, if they sing every one of its notes at the same beat; else null. */
function sameVoices(song: Record<string, number[][]>, other: Record<string, number[][]>): number | null {
  let shift: number | null = null;
  for (const [part, evs] of Object.entries(song)) {
    const theirs = other[part];
    if (!theirs || theirs.length !== evs.length) return null;
    for (let i = 0; i < evs.length; i++) {
      const [a, b] = [evs[i], theirs[i]];
      if (Math.abs(a[0] - b[0]) > 1e-6 || Math.abs(a[1] - b[1]) > 1e-6) return null;
      const d = a[2] - b[2];
      if (shift === null) shift = d;
      else if (d !== shift) return null;
    }
  }
  return shift;
}

const sql: string[] = [];
for (const s of songs) {
  if (only && s.work !== only) continue;
  const row = live.find((r) => r.title.toLowerCase() === s.title.toLowerCase());
  if (!row) continue;
  // The beats and doh of the song as the database has it (its key kept beside it), which the player goes by.
  const text = `key: ${KEYS[s.doh]}\ntime: ${s.time}\n${row.solfa}`;
  const from = works.find((w) => w.id === s.work)?.accompaniment;
  let score: XScore;
  let label: string | undefined;
  let note = '';
  const layers: AccLayer[] = [];
  if (from) {
    const bytes = new Uint8Array(readFileSync(join(PDMX, from.mxl)));
    const c = musicXmlToSolfa(bytes);
    const shift = sameVoices(voices(s.original, s.doh), voices(c.text, KEY_OF[c.key] ?? 0));
    if (shift === null) {
      console.log(`${s.work.padEnd(22)} NOT TAKEN: ${from.mxl}'s voices don't sing the song's notes`);
      continue;
    }
    const all = readMusicXml(unzipMxl(bytes));
    const keep = new Set(accompanimentParts(all).filter((p) => !from.parts || new RegExp(from.parts, 'i').test(p.name)));
    // The voices stay (they tell the instruments from the singers); the instruments not wanted go.
    score = { ...all, parts: all.parts.filter((p) => !accompanimentParts(all).includes(p) || keep.has(p)).map((p) => (keep.has(p) ? { ...p, notes: p.notes.map((n) => ({ ...n, midi: n.midi === null ? null : n.midi + shift })) } : p)) };
    label = from.label;
    note = ` from ${from.mxl.split('/').pop()!.slice(0, 12)}…${shift ? ` moved ${shift > 0 ? '+' : ''}${shift}` : ''} (${[...keep].map((p) => p.name.replace(/\s+/g, ' ')).join(', ')})`;
    // Each layer the same way: the voices, and only its own instruments.
    for (const layer of from.layers ?? []) {
      const mine = new Set(accompanimentParts(all).filter((p) => new RegExp(layer.parts, 'i').test(p.name)));
      if (!mine.size) throw new Error(`${s.work}: no part for the layer ${layer.label} (/${layer.parts}/)`);
      const layerScore = { ...all, parts: all.parts.filter((p) => !accompanimentParts(all).includes(p) || mine.has(p)).map((p) => (mine.has(p) ? { ...p, notes: p.notes.map((n) => ({ ...n, midi: n.midi === null ? null : n.midi + shift })) } : p)) };
      const got = accompanimentOf(layerScore, text);
      if (!got?.notes.length) throw new Error(`${s.work}: the layer ${layer.label} has no notes`);
      layers.push({ label: layer.label, instrument: layerSoundFor(layer.label), notes: got.notes });
      note += `; ${layer.label} (${[...mine].map((p) => p.name.replace(/\s+/g, ' ')).join(', ')}): ${got.notes.length} notes, from beat ${got.notes[0][0]}`;
    }
  } else {
    score = readMusicXml(unzipMxl(new Uint8Array(readFileSync(join(PDMX, s.mxl)))));
  }
  const acc = accompanimentOf(score, text);
  if (!acc) continue;
  if (label) Object.assign(acc, { label, instrument: instrumentFor(label) });
  const total = parseSolfa(text).total;
  const lastEnd = Math.max(...acc.notes.map(([st, d]) => st + d));
  console.log(`${s.work.padEnd(22)} ${acc.label.padEnd(12)} ${acc.instrument.padEnd(8)} ${acc.notes.length} notes, to beat ${lastEnd} of ${total}${note}`);
  const layersSql = layers.length ? q(JSON.stringify(layers)) : 'null';
  sql.push(
    `insert into song_accompaniments (song_id, source, label, instrument, notes, layers) values (${q(row.id)}, 'score', ${q(acc.label)}, '${acc.instrument}', ${q(JSON.stringify(acc.notes))}, ${layersSql})
     on conflict (song_id) do update set source = 'score', label = excluded.label, instrument = excluded.instrument, notes = excluded.notes, layers = excluded.layers, checked_by = null, checked_at = null;`,
  );
}
writeFileSync(join(dir, only ? `accompaniment-${only}.sql` : 'accompaniment.sql'), sql.join('\n') + '\n');
console.log(sql.length, 'songs with an accompaniment');
