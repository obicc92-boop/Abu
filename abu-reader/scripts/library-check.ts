/**
 * Proves data/library/final.json is safe to put in the library: each song's sol-fa reads with no errors, every part
 * has exactly the notes the checked upload had (same beats, same pitches: the words were all that changed), every note
 * keeps a syllable where it had one, and the syllables differ only where a typo was put right.
 *
 *   npx tsx scripts/library-check.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseSolfa } from '../../abu-app/src/solfa';

const songs = JSON.parse(readFileSync(join(__dirname, '..', 'data', 'library', process.argv.includes('--review') ? 'final-review.json' : 'final.json'), 'utf8')) as { work: string; time: string; doh: number; solfa: string; original: string }[];
const letters = (s: string | undefined) => (s ?? '').toLowerCase().replace(/[^a-z]/g, '');
let bad = 0;
for (const s of songs) {
  const issues: string[] = [];
  const now = parseSolfa(s.solfa, { time: s.time, key: s.doh });
  const was = parseSolfa(s.original);
  if (now.errors.length) issues.push(`errors: ${now.errors.map((e) => e.message).join('; ')}`);
  for (const part of Object.keys(was.events)) {
    const a = was.events[part] ?? [];
    const b = now.events[part] ?? [];
    if (a.length !== b.length) {
      issues.push(`${part}: ${b.length} notes, was ${a.length}`);
      continue;
    }
    const moved = a.findIndex((e, i) => e.start !== b[i].start || e.dur !== b[i].dur || e.deg !== b[i].deg || e.oct !== b[i].oct);
    if (moved >= 0) issues.push(`${part}: note ${moved + 1} changed`);
    const words = a.map((e, i) => [letters(e.lyric), letters(b[i].lyric)]).filter(([x, y]) => x !== y);
    if (words.length) issues.push(`${part}: ${words.length} syllables changed: ${words.slice(0, 4).map(([x, y]) => `${x}→${y}`).join(', ')}`);
    const lost = a.filter((e, i) => !!e.lyric && !b[i].lyric).length;
    if (lost) issues.push(`${part}: ${lost} notes lost their syllable`);
  }
  if (issues.length) bad++;
  console.log(`${issues.length ? 'CHECK' : 'ok   '} ${s.work.padEnd(22)} ${issues.join(' | ')}`);
}
console.log(songs.length, 'songs,', bad, 'to look at');
