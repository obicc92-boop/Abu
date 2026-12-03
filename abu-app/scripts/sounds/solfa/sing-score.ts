// A song's parts as scores for SoulX-Singer, the words as the sol-fa gives them (never typed: from the file):
// node sing-score.js SONG.solfa CMUDICT OUTDIR DOH [tempo]   (DOH: semitones above C, as songs.doh keeps it)  ->  OUTDIR/<part>.json, one segment a line of music.
// Each word sits on its first note with its sounds (CMU's), and on the notes after it, the same word as their
// continuation (type 3), as the model's own data writes a word sung over several notes. Parts with no words of their
// own (a hymn's alto, tenor and bass under the soprano's) sing the soprano's syllables where they start with them.
import { readFileSync, writeFileSync, mkdirSync } from 'fs';

import { dohAt, dohTimeline, noteMidi, parseSolfa } from '../../../src/solfa';

const [file, dictFile, outDir, dohArg, tempoArg] = process.argv.slice(2);
const text = readFileSync(file, 'utf8');
const song = parseSolfa(text);
const tempo = Number(tempoArg) || Number(/tempo:\s*M\.?\s*(\d+)/i.exec(text)?.[1]) || 80;
const spb = 60 / tempo;

const dict = new Map<string, string[]>();
for (const line of readFileSync(dictFile, 'utf8').split('\n')) {
  const m = /^([a-z']+)(?:\(\d\))?\s+(.+)$/.exec(line.trim());
  if (m && !dict.has(m[1])) dict.set(m[1], m[2].split(/\s+/).filter((p) => !p.startsWith('#')));
}
function sounds(word: string): string[] {
  const w = word.toLowerCase().replace(/[^a-z']/g, '');
  if (dict.has(w)) return dict.get(w)!;
  // Two words run together ("eventide": even + tide).
  for (let i = 3; i <= w.length - 3; i++) if (dict.has(w.slice(0, i)) && dict.has(w.slice(i))) return [...dict.get(w.slice(0, i))!, ...dict.get(w.slice(i))!];
  console.warn('no sounds for', word);
  return ['AH1'];
}

interface Note { start: number; dur: number; midi: number; ph: string; type: 1 | 2 | 3 }

// The soprano's (or first worded part's) syllables: where each starts, and the word it belongs to.
const worded = song.parts.find((p) => song.events[p].some((e) => e.lyric)) ?? song.parts[0];
const syllableAt = new Map<number, { word: number; first: boolean }>();
const words: string[] = [];
{
  let word = '';
  let startBeat: number[] = [];
  const flush = () => {
    if (!word) return;
    const w = words.length;
    words.push(word);
    startBeat.forEach((b, i) => syllableAt.set(Math.round(b * 1000), { word: w, first: i === 0 }));
    word = '';
    startBeat = [];
  };
  for (const e of song.events[worded]) {
    if (!e.lyric || e.slurred) continue;
    const syl = e.lyric.trim();
    word += syl.replace(/-$/, '');
    startBeat.push(e.start);
    if (!syl.endsWith('-')) flush();
  }
  flush();
}

mkdirSync(outDir, { recursive: true });
const lineStarts = [0, ...song.sections.flatMap(() => [])];
// Lines of music: where each W/part block starts (the parser's sections are by [Section]; lines are every 4 bars here).
const barBeats = song.beatsPerBar;
const LINE_BARS = 4;
const lines: [number, number][] = [];
for (let b = 0; b < song.total; b += LINE_BARS * barBeats) lines.push([b, Math.min(song.total, b + LINE_BARS * barBeats)]);
void lineStarts;

for (const part of song.parts) {
  const timeline = dohTimeline(song, Number(dohArg) || 0, part);
  const notes: Note[] = [];
  let current = -1;
  for (const e of song.events[part]) {
    const midi = noteMidi(part, e, dohAt(timeline, e.start));
    const here = e.slurred ? undefined : syllableAt.get(Math.round(e.start * 1000));
    let type: 2 | 3 = 3;
    if (here && (here.first || here.word !== current)) {
      current = here.word;
      type = 2;
    } else if (current < 0) {
      current = 0;
      type = 2;
    }
    notes.push({ start: e.start, dur: e.dur, midi, ph: 'en_' + sounds(words[current] ?? 'ah').join('-'), type });
  }
  const segments = lines.map(([from, to], k) => {
    const inLine = notes.filter((n) => n.start >= from - 1e-6 && n.start < to - 1e-6);
    const seq: [string, number, number, number][] = [];
    let t = from;
    for (const n of inLine) {
      if (n.start > t + 1e-6) seq.push(['<SP>', (n.start - t) * spb, 0, 1]);
      const end = Math.min(n.start + n.dur, to);
      seq.push([n.ph, (end - n.start) * spb, n.midi, n.type]);
      t = end;
    }
    if (to > t + 1e-6) seq.push(['<SP>', (to - t) * spb, 0, 1]);
    const dur = seq.reduce((s, x) => s + x[1], 0);
    const f0: number[] = [];
    let at = 0;
    for (const [ph, d, m] of seq) {
      const a = Math.round(at * 50), b = Math.round((at + d) * 50);
      for (let i = a; i < b; i++) f0.push(ph === '<SP>' ? 0 : 440 * 2 ** ((m - 69) / 12));
      at += d;
    }
    return {
      index: `${part}-${k}`,
      language: 'English',
      time: [Math.round(from * spb * 1000), Math.round(from * spb * 1000 + dur * 1000)],
      duration: seq.map((x) => x[1].toFixed(3)).join(' '),
      text: seq.map((x) => (x[0] === '<SP>' ? '<SP>' : 'w')).join(' '),
      phoneme: seq.map((x) => x[0]).join(' '),
      note_pitch: seq.map((x) => String(x[2])).join(' '),
      note_type: seq.map((x) => String(x[3])).join(' '),
      f0: f0.map((x) => x.toFixed(1)).join(' '),
    };
  });
  writeFileSync(`${outDir}/${part}.json`, JSON.stringify(segments, null, 1));
  console.log(part, notes.length, 'notes,', segments.length, 'lines,', `${(song.total * spb).toFixed(1)} s`, 'range', Math.min(...notes.map((n) => n.midi)), '-', Math.max(...notes.map((n) => n.midi)));
}
console.log('words:', words.length, 'tempo', tempo);
