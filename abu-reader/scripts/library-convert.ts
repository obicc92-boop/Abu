/**
 * Converts each PDMX upload found by scripts/library-pick.py with SolfaScores' converter, and records what's needed
 * to choose the right one of each work: exact (the sol-fa plays back exactly the score's notes, nothing rounded), the
 * parts, words, and the melody (the soprano, as sol-fa from doh) to compare independent uploads, as a copy made
 * with a mistake in it won't agree with the others. Writes data/library/converted.json.
 *
 *   npx tsx scripts/library-convert.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { musicXmlToSolfa, readMusicXml, unzipMxl } from '../../abu-app/src/musicxml';
import { parseSolfa } from '../../abu-app/src/solfa';

import { quality } from './library-quality';

const PDMX = process.env.PDMX_DIR ?? '/Users/somtoo/Desktop/Somtoo projects/Sonkomusic app/apps/reader/data/pdmx';
const dir = join(__dirname, '..', 'data', 'library');
const { found } = JSON.parse(readFileSync(join(dir, 'candidates.json'), 'utf8')) as { found: Record<string, Record<string, string>[]> };

const out: Record<string, unknown[]> = {};
let n = 0;
for (const [work, uploads] of Object.entries(found)) {
  out[work] = [];
  for (const u of uploads) {
    n++;
    try {
      const bytes = new Uint8Array(readFileSync(join(PDMX, u.mxl)));
      const c = musicXmlToSolfa(bytes);
      // The score's parts by name, to tell a choir's score from one for instruments.
      const partNames = readMusicXml(unzipMxl(bytes)).parts.map((p) => p.name);
      const parsed = parseSolfa(c.text);
      // The melody: the top part's notes as semitones from doh (repeats of a note run together), for comparing.
      const top = c.parts[0];
      const melody: number[] = [];
      for (const e of parsed.events[top] ?? []) {
        const v = e.deg + 12 * e.oct;
        if (melody.at(-1) !== v) melody.push(v);
      }
      // Every part's notes the same way, to compare each part with the same part of other uploads.
      // With each run's start (`starts`), and every note as [start, length, note] (`events`), for the chords the
      // parts make where one differs from another upload's.
      const voices: Record<string, number[]> = {};
      const starts: Record<string, number[]> = {};
      const events: Record<string, number[][]> = {};
      for (const p of c.parts) {
        const seq: number[] = (voices[p] = []);
        const at: number[] = (starts[p] = []);
        events[p] = [];
        for (const e of parsed.events[p] ?? []) {
          const v = e.deg + 12 * e.oct;
          events[p].push([e.start, e.dur, v]);
          if (seq.at(-1) !== v) {
            seq.push(v);
            at.push(e.start);
          }
        }
      }
      const exact = c.verified && c.problems.length === 0;
      const words = c.text.split('\n').filter((l) => /^W\b/.test(l)).join(' ').replace(/^W\s+/gm, '').replace(/\s+/g, ' ').trim();
      out[work].push({
        mxl: u.mxl,
        title: c.title || u.title,
        upload: u.title,
        composer: c.composer || u.composer_name,
        license: u.license,
        // Proven note for note against its edition's own MIDI (scripts/mutopia-messiah.py): the chooser trusts it.
        verified: u.verified,
        views: Number(u.n_views),
        rating: Number(u.rating),
        parts: c.parts.join(''),
        partNames,
        bars: c.bars,
        key: c.key,
        time: c.time,
        tempo: c.tempo,
        exact,
        problems: [...c.problems, ...c.mismatches].slice(0, 3),
        errors: parsed.errors.length,
        melody,
        voices,
        starts,
        events,
        quality: exact ? quality(c.text, u.mxl) : null,
        words: words.slice(0, 400),
        text: c.text,
      });
    } catch (e) {
      out[work].push({ mxl: u.mxl, upload: u.title, failed: (e as Error).message.slice(0, 80) });
    }
  }
}
writeFileSync(join(dir, 'converted.json'), JSON.stringify(out));
const exact = Object.values(out).flat().filter((x) => (x as { exact?: boolean }).exact).length;
console.log(n, 'uploads converted;', exact, 'exact');
