/**
 * Fills in who sings each song saved before songs kept their voices (migration 0026): worked out as a save does
 * (src/domain/songs.ts `voicesOf`), for every song whose voices are still empty, or with `--all` every song whose
 * voices read otherwise now (after the way they're worked out changed: "Male voices (TTBB)", 3 December 2026).
 * Changes nothing else.
 *   npm run fill:voices -- --local [--all]     the database `wrangler dev` uses
 *   npm run fill:voices -- --remote [--all]    the live one
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { voicesOf } from '../src/domain/songs';

const where = process.argv.includes('--remote') ? '--remote' : process.argv.includes('--local') ? '--local' : null;
if (!where) throw new Error('Say which database: --local or --remote.');

const run = (...args: string[]) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'abu', where, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const all = process.argv.includes('--all');
const out = JSON.parse(run('--json', '--command', `select id, solfa, tags, time_signature, doh, voices from songs${all ? '' : ' where voices is null'}`));
const rows: { id: string; solfa: string; tags: string; time_signature: string; doh: number; voices: string | null }[] = out[0].results;
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;
const lines: string[] = [];
const counts: Record<string, number> = {};
for (const r of rows) {
  const voices = voicesOf({ solfa: r.solfa, time_signature: r.time_signature, doh: r.doh, tags: JSON.parse(r.tags) });
  if (voices === r.voices) continue;
  counts[voices ?? '(none)'] = (counts[voices ?? '(none)'] ?? 0) + 1;
  if (voices) lines.push(`update songs set voices = ${quote(voices)} where id = ${quote(r.id)}${all ? '' : ' and voices is null'};`);
}
console.log(`${lines.length} of ${rows.length} songs to fill in:`, counts);
if (lines.length) {
  const file = join(mkdtempSync(join(tmpdir(), 'voices-')), 'fill.sql');
  writeFileSync(file, lines.join('\n') + '\n');
  run('--file', file, '--yes');
  console.log(`Filled in ${lines.length}.`);
}
