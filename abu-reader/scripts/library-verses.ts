/**
 * The verses after the first, as the original sheet prints them under the notes (the owner, 30 November 2026: "the
 * extra hymn verses should go under the songs… everything should be checked by the admin before they go live").
 * For each song in data/library/final-review.json, every lyric line of its MusicXML after the first (`<lyric
 * number="2">`…) is read along the part that sings the most of them, its syllables joined into words, a line of
 * text for each line of the sheet (as the song's lines of music are set: scripts/library-review.ts), so each can be
 * checked against that line's picture. Writes data/library/sheet-verses.json: { work: [verse lines…][] }.
 *
 *   npx tsx scripts/library-verses.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { unzipMxl } from '../../abu-app/src/musicxml';

const PDMX = process.env.PDMX_DIR ?? '/Users/somtoo/Desktop/Somtoo projects/Sonkomusic app/apps/reader/data/pdmx';
const dir = join(__dirname, '..', 'data', 'library');
const songs = JSON.parse(readFileSync(join(dir, 'final-review.json'), 'utf8')) as { work: string; mxl: string; lines: { bars: number[] }[] }[];

interface Syl {
  bar: number;
  verse: string;
  text: string;
  syllabic: string;
}

/** Each part's syllables in the order written, with the bar (counted from 0) they're under. */
function syllables(xml: string): Syl[][] {
  const parts = [...xml.matchAll(/<part\b[^>]*>([\s\S]*?)<\/part>/g)].map((m) => m[1]);
  return parts.map((part) => {
    const out: Syl[] = [];
    [...part.matchAll(/<measure\b[^>]*>([\s\S]*?)<\/measure>/g)].forEach((m, bar) => {
      for (const note of m[1].matchAll(/<note\b[^>]*>([\s\S]*?)<\/note>/g)) {
        for (const ly of note[1].matchAll(/<lyric\b([^>]*)>([\s\S]*?)<\/lyric>/g)) {
          const verse = ly[1].match(/number="([^"]+)"/)?.[1] ?? '1';
          const text = [...ly[2].matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((t) => t[1]).join('');
          const syllabic = ly[2].match(/<syllabic>(\w+)<\/syllabic>/)?.[1] ?? 'single';
          if (text.trim()) out.push({ bar, verse, text: decode(text.trim()), syllabic });
        }
      }
    });
    return out;
  });
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&apos;|&#39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

/** Syllables as words: a word's syllables (begin, middle, end) run together. */
function words(syls: Syl[]): string {
  let out = '';
  for (const s of syls) {
    out += s.text;
    out += s.syllabic === 'begin' || s.syllabic === 'middle' ? '' : ' ';
  }
  // A verse's number before its first word ("2.", "2", "2 ") is the verse's, not a word.
  return out.replace(/\s+/g, ' ').replace(/^\d+\s*\.?\s*/, '').trim();
}

const out: Record<string, string[][]> = {};
for (const s of songs) {
  const parts = syllables(unzipMxl(new Uint8Array(readFileSync(join(PDMX, s.mxl)))));
  // The part with the most syllables of verses after the first sings them.
  const best = parts.map((p) => p.filter((x) => x.verse !== '1')).sort((a, b) => b.length - a.length)[0] ?? [];
  const numbers = [...new Set(best.map((x) => x.verse))].sort((a, b) => Number(a) - Number(b));
  const verses = numbers.map((v) => s.lines.map((line) => words(best.filter((x) => x.verse === v && line.bars.includes(x.bar)))));
  out[s.work] = verses.filter((lines) => lines.join('').trim());
  console.log(`${s.work.padEnd(22)} ${out[s.work].length ? `verses ${numbers.join(',')}: ${out[s.work].map((l) => l.join(' / ').slice(0, 60)).join(' | ').slice(0, 150)}` : '-'}`);
}
writeFileSync(join(dir, 'sheet-verses.json'), JSON.stringify(out, null, 1));
