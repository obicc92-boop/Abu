/**
 * The library songs' signs and directions the converter used to leave out (the owner, 2 December 2026, of Adoramus
 * te's pauses: "the AI reader didn't know what to do about it and so didn't effect in the solfa score not minding
 * it's on the staff score"): each song's upload converted again (src/musicxml now writes `{pause}`, `{breath}`,
 * `{caesura}`, `{stacc}`, `{accent}`, `{ten}`, `{marc}`, and directions such as `{dolce}` and `{meno mosso}`), and
 * those marks put into the song's text as it is now (an admin's fixes kept), before the note at the same beat in
 * the same part. Proved: every note and syllable the same, and only these marks more. Songs waiting for an admin
 * are changed (a line changed is checked again); live ones only with `--live` (the owner asked for Adoramus te's
 * pauses after it went live), said-no-to ones never.
 *
 *   npx tsx scripts/library-signs.ts <songs.json> [--live]    songs: [{ id, title, solfa, doh, time_signature, review }]
 *
 * Writes data/library/signs.sql.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { musicXmlToSolfa } from '../../abu-app/src/musicxml';
import { parseSolfa, readExpressions } from '../../abu-app/src/solfa';

const PDMX = process.env.PDMX_DIR ?? '/Users/somtoo/Desktop/Somtoo projects/Sonkomusic app/apps/reader/data/pdmx';
const dir = join(__dirname, '..', 'data', 'library');
const songs = JSON.parse(readFileSync(process.argv[2], 'utf8')) as { id: string; title: string; solfa: string; doh: number; time_signature: string; review: string }[];
const sources = [join(dir, 'final-review.json'), join(dir, '..', 'library-round1', 'final-review.json')]
  .filter((f) => existsSync(f))
  .flatMap((f) => JSON.parse(readFileSync(f, 'utf8')) as { title: string; mxl: string }[]);
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const EPS = 1e-6;

interface Token {
  part: string;
  beat: number;
  /** Where its text starts in the song's text. */
  at: number;
}
interface Mark {
  part: string;
  beat: number;
  text: string;
}

/** Every note (and rest) of every part's rows, with its beat and place in the text; and the marks before each. */
function walk(text: string): { tokens: Token[]; marks: Mark[] } {
  const tokens: Token[] = [];
  const marks: Mark[] = [];
  const beatOf: Record<string, number> = {};
  let pos = 0;
  let verses = false;
  for (const line of text.split('\n')) {
    const lineAt = pos;
    pos += line.length + 1;
    const trimmed = line.trim();
    if (/^\[verses\]$/i.test(trimmed)) verses = true;
    else if (/^\[/.test(trimmed)) verses = false;
    if (verses) continue;
    const head = line.match(/^(S|A|T|B)\s+/);
    if (!head) continue;
    const part = head[1];
    const bodyAt = lineAt + head[0].length;
    const body = line.slice(head[0].length);
    const found = [...body.matchAll(/\{([^}]*)\}/g)].map((m) => ({ end: (m.index ?? 0) + m[0].length, text: m[1] }));
    const plain = body.replace(/\{[^}]*\}/g, (m) => ' '.repeat(m.length));
    let beat = beatOf[part] ?? 0;
    const rowTokens: Token[] = [];
    let barFrom = 0;
    for (const bar of plain.split(/[|‖]/)) {
      const from = barFrom;
      barFrom += bar.length + 1;
      if (!bar.trim()) continue;
      let beatFrom = from;
      for (const b of bar.split(/[:/¦]/)) {
        const bStart = beatFrom;
        beatFrom += b.length + 1;
        const halves = b.split('.');
        let idx = 0;
        halves.forEach((h, hi) => {
          const qs = h.split(',');
          qs.forEach((qq, qi) => {
            const first = qq.search(/\S/);
            if (first >= 0) rowTokens.push({ part, beat: beat + hi / halves.length + qi / qs.length / halves.length, at: bodyAt + bStart + idx + first });
            idx += qq.length + 1;
          });
        });
        beat += 1;
      }
    }
    for (const m of found) {
      const next = rowTokens.find((t) => t.at >= bodyAt + m.end);
      marks.push({ part, beat: next ? next.beat : beat, text: m.text });
    }
    tokens.push(...rowTokens);
    beatOf[part] = beat;
  }
  return { tokens, marks };
}

/** A mark the converter used to leave out: a sign, a direction, a tempo from the one before, Tempo I. */
function wasLeftOut(text: string): boolean {
  const read = readExpressions(text);
  return !!read?.some((r) => r.kind === 'sign' || r.kind === 'direction' || (r.kind === 'tempo' && r.scale !== undefined) || (r.kind === 'atempo' && r.primo));
}
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const sql: string[] = [];
const live: string[] = [];
let changed = 0;
for (const s of songs) {
  const src = sources.find((x) => x.title.toLowerCase() === s.title.toLowerCase());
  if (!src) continue;
  let fresh: string;
  try {
    fresh = musicXmlToSolfa(new Uint8Array(readFileSync(join(PDMX, src.mxl)))).text;
  } catch {
    continue;
  }
  const now = walk(s.solfa);
  const want = walk(fresh).marks.filter((m) => wasLeftOut(m.text) && !now.marks.some((x) => x.part === m.part && Math.abs(x.beat - m.beat) < EPS && same(x.text, m.text)));
  if (!want.length) continue;
  if (s.review !== 'pending' && !(s.review === 'approved' && process.argv.includes('--live'))) {
    live.push(`${s.title} (${s.review}): ${want.length} marks`);
    continue;
  }
  // Each before the note at its beat in its part, as it is now.
  const inserts: { at: number; text: string }[] = [];
  const missed: string[] = [];
  for (const m of want) {
    const t = now.tokens.find((x) => x.part === m.part && Math.abs(x.beat - m.beat) < EPS);
    if (t) inserts.push({ at: t.at, text: `{${m.text}}` });
    else missed.push(`${m.part} ${m.text} @${m.beat}`);
  }
  let text = s.solfa;
  // From the end, so the places before stay where they are; marks at one place in the order they came.
  inserts.forEach((x, i) => Object.assign(x, { order: i }));
  for (const x of [...inserts].sort((a, b) => b.at - a.at || (b as { order: number }).order - (a as { order: number }).order)) text = text.slice(0, x.at) + x.text + text.slice(x.at);
  // Proof: the same notes and words, no new errors, and only these marks more.
  const opts = { time: s.time_signature, key: s.doh };
  const before = parseSolfa(s.solfa, opts);
  const after = parseSolfa(text, opts);
  const problems: string[] = [];
  if (after.errors.length > before.errors.length) problems.push(after.errors[0].message);
  for (const p of before.parts) {
    const a = before.events[p] ?? [];
    const b = after.events[p] ?? [];
    if (a.length !== b.length || a.some((e, i) => e.start !== b[i].start || e.dur !== b[i].dur || e.deg !== b[i].deg || e.oct !== b[i].oct || (e.lyric ?? '') !== (b[i].lyric ?? ''))) problems.push(`${p}: notes or words changed`);
  }
  if (after.expressions.length <= before.expressions.length) problems.push('no marks added');
  if (problems.length) {
    console.log(`!  ${s.title}: ${problems.slice(0, 2).join('; ')}`);
    continue;
  }
  changed++;
  const counts: Record<string, number> = {};
  for (const x of inserts) counts[x.text] = (counts[x.text] ?? 0) + 1;
  console.log(`${s.review === 'approved' ? 'L' : '+'}  ${s.title.padEnd(40)} ${Object.entries(counts).map(([k, n]) => `${k}×${n}`).join(' ')}${missed.length ? `  (not placed: ${missed.slice(0, 3).join(', ')})` : ''}`);
  sql.push(`update songs set solfa = ${q(text)}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where id = ${q(s.id)} and solfa = ${q(s.solfa)};`);
}
writeFileSync(join(dir, 'signs.sql'), sql.join('\n') + '\n');
console.log(`${changed} songs changed (L: live); left as they are: ${live.length ? `\n   ${live.join('\n   ')}` : 'none'}`);
