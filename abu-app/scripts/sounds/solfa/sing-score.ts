// A song's parts as scores for SoulX-Singer, the words as the sol-fa gives them (never typed: from the file):
// node sing-score.js SONG.solfa CMUDICT OUTDIR DOH [tempo]   (DOH: semitones above C, as songs.doh keeps it)
//   ->  OUTDIR/<part>.json, a segment a phrase or a few, each with a pitch line for the model's melody control, and
//       OUTDIR/meta.json: the tempo, the lead-in, each part's voice. Bundled with esbuild (it uses the app's "@/" paths):
//       esbuild scripts/sounds/solfa/sing-score.ts --bundle --platform=node --tsconfig=tsconfig.json --outfile=…
// Exits 3, saying why on stderr as JSON ({"error"}), for a song it can't sing: no words, or words not in the English
// dictionary (Igbo, Yoruba, Latin…: the model would mispronounce them).
//
// Timed as the app's player plays the song at its starting tempo (src/audio/expression-curve.ts: its rit., accel. and
// pauses too), each part starting LEAD_IN before beat 0, so the player can play each note's stretch of the recording
// (src/audio/engine.ts `sungWords`). The song as written, once: repeats replay its stretches.
//
// Sung as a choir sings it (the owner, 3 December 2026, on the first trial: "the voices are not flowing well between
// the solfa notes and the pronunciation of the words needs serious improvement"):
// - Each note carries only its own syllable's sounds: a word's CMU sounds split where its written syllables split
//   ("a-bide": AH0 on the first note, B AY1 D on the second). A note slurred on from the one before carries the same
//   syllable, as its continuation (type 3). A word whose sounds can't be split so is sung whole over its notes, as
//   the model's own data writes a word over several notes.
// - A syllable's first consonants come just before the beat, so its vowel lands on it.
// - A breath at the end of a phrase (a held note whose word ends in , ; : . ! or ?), taken from that note.
// - The pitch line: sung straight through from note to note, gliding into each new one, with light vibrato on long
//   notes; silent only for rests and the unvoiced consonants (s, t, f, h…), so the voice never stops between notes.
// - Cut into pieces at breaths and rests only, so no piece ends mid-phrase.
// Parts with no words of their own (a hymn's alto, tenor and bass under the soprano's) sing the soprano's syllables
// where they start with them.
import { readFileSync, writeFileSync, mkdirSync } from 'fs';

import { startingTempo, tempoCurve } from '../../../src/audio/expression-curve';
import { dohAt, dohTimeline, isAccPart, noteMidi, parseSolfa } from '../../../src/solfa';
import type { NoteEvent } from '../../../src/solfa/types';

const [file, dictFile, outDir, dohArg, tempoArg] = process.argv.slice(2);
const text = readFileSync(file, 'utf8');
const song = parseSolfa(text);
// The player's starting tempo (`defaultTempo` in src/audio/engine.ts) and its time for each beat at that tempo.
const tempo = Number(tempoArg) || Math.max(40, Math.min(180, Math.round(startingTempo(song))));
const spb = 60 / tempo;
const pace = tempoCurve(song, tempo);

/** Silence before the first note, so its consonants and breath have room (every part starts this much early). */
const LEAD_IN = 0.3;
/** When a beat sounds in the recording. */
const timeOf = (beat: number) => LEAD_IN + pace.span(0, beat) * spb;
/** The longest piece the model sings at once, in seconds, where the music allows a cut. */
const MOST_SECONDS = 12;
const FPS = 50;

const dict = new Map<string, string[]>();
/** Words not in the dictionary: too many, and the song isn't English (see the top). */
const unknown = new Set<string>();
let wordCount = 0;
for (const line of readFileSync(dictFile, 'utf8').split('\n')) {
  const m = /^([a-z']+)(?:\(\d\))?\s+(.+)$/.exec(line.trim());
  if (m && !dict.has(m[1])) dict.set(m[1], m[2].split(/\s+/).filter((p) => !p.startsWith('#')));
}
function sounds(word: string): string[] {
  // Letters English doesn't have (Igbo's ị, ọ, ụ, ṅ; Yoruba's ẹ, ṣ; an é): not English.
  const letters = word.toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}']/gu, '');
  if (/[^a-z']/.test(letters)) {
    unknown.add(letters);
    return ['AH1'];
  }
  const w = letters;
  if (dict.has(w)) return dict.get(w)!;
  // Two words run together ("eventide": even + tide).
  for (let i = 3; i <= w.length - 3; i++) if (dict.has(w.slice(0, i)) && dict.has(w.slice(i))) return [...dict.get(w.slice(0, i))!, ...dict.get(w.slice(i))!];
  if (w) unknown.add(w);
  return ['AH1'];
}

const isVowel = (p: string) => /\d$/.test(p);
const UNVOICED = new Set(['P', 'T', 'K', 'F', 'TH', 'S', 'SH', 'HH', 'CH']);
/** How long each consonant takes when sung, in seconds. */
const SECONDS: Record<string, number> = {
  P: 0.07, T: 0.07, K: 0.07, B: 0.05, D: 0.05, G: 0.05, F: 0.09, TH: 0.08, S: 0.1, SH: 0.1, HH: 0.06, CH: 0.09,
  V: 0.06, DH: 0.05, Z: 0.07, ZH: 0.07, JH: 0.07, M: 0.06, N: 0.06, NG: 0.06, L: 0.05, R: 0.05, W: 0.05, Y: 0.05,
};
const ONSETS = new Set(
  ('P R,B R,T R,D R,K R,G R,F R,TH R,SH R,P L,B L,K L,G L,F L,S L,S P,S T,S K,S M,S N,S W,S F,T W,D W,K W,G W,TH W,' +
    'P Y,B Y,K Y,F Y,M Y,HH Y,V Y,S P R,S T R,S K R,S P L,S K W,S K Y,S P Y').split(','),
);
const legalOnset = (c: string[]) => c.length === 0 || (c.length === 1 ? c[0] !== 'NG' && c[0] !== 'ZH' : ONSETS.has(c.join(' ')));

/** A word's sounds split into its sung syllables (as many as its vowels), each consonant run going to the next
 *  syllable as far as English lets a syllable start so ("dark-ness": D AA1 R K | N AH0 S). */
function splitSyllables(ph: string[], n: number): string[][] | null {
  const v = ph.flatMap((p, i) => (isVowel(p) ? [i] : []));
  if (v.length !== n || n === 0) return null;
  const cuts = [0];
  for (let k = 1; k < n; k++) {
    const cluster = ph.slice(v[k - 1] + 1, v[k]);
    let onset = cluster.length;
    while (!legalOnset(cluster.slice(cluster.length - onset))) onset--;
    cuts.push(v[k] - onset);
  }
  return cuts.map((c, i) => ph.slice(c, cuts[i + 1] ?? ph.length));
}
const leading = (ph: string[]) => ph.slice(0, Math.max(0, ph.findIndex(isVowel)));
const trailing = (ph: string[]) => ph.slice(ph.length - [...ph].reverse().findIndex(isVowel));

interface Syllable {
  /** The sounds sung on its notes. */
  ph: string[];
  type: 2 | 3;
  /** Its first consonants (sung before the beat) and last (sung at the end of its last note). */
  on: string[];
  coda: string[];
  spelled: string;
  /** The end of a phrase: its word ends in punctuation. */
  pause: boolean;
}

/** The syllables a part's words give, by the beat each starts on. */
function syllablesOf(events: NoteEvent[]): Map<number, Syllable> {
  const out = new Map<number, Syllable>();
  let word: { syl: string; start: number }[] = [];
  const flush = () => {
    if (!word.length) return;
    const spelled = word.map((w) => w.syl.replace(/-$/, ''));
    wordCount++;
    const ph = sounds(spelled.join(''));
    const split = splitSyllables(ph, word.length);
    const pause = /[,;:.!?]["'’”)\]]*$/.test(spelled[spelled.length - 1]);
    word.forEach((w, i) => {
      const own = split?.[i];
      out.set(Math.round(w.start * 1000), {
        ph: own ?? ph,
        type: own || i === 0 ? 2 : 3,
        on: own ? leading(own) : i === 0 ? leading(ph) : [],
        coda: own ? trailing(own) : i === word.length - 1 ? trailing(ph) : [],
        spelled: spelled[i],
        pause: pause && i === word.length - 1,
      });
    });
    word = [];
  };
  for (const e of events) {
    if (!e.lyric || e.slurred) continue;
    const syl = e.lyric.trim();
    word.push({ syl, start: e.start });
    if (!syl.endsWith('-')) flush();
  }
  flush();
  return out;
}

interface Item {
  ph: string;
  /** Start and length, in seconds. */
  t: number;
  d: number;
  midi: number;
  type: 1 | 2 | 3;
  on: string[];
  coda: string[];
  text: string;
}
const SP = (t: number, d: number): Item => ({ ph: '<SP>', t, d, midi: 0, type: 1, on: [], coda: [], text: '<SP>' });
const consonantSeconds = (cs: string[]) => cs.reduce((s, c) => s + (SECONDS[c] ?? 0.06), 0);
const unvoicedRun = (cs: string[]) => {
  let s = 0;
  for (const c of cs) {
    if (!UNVOICED.has(c)) break;
    s += SECONDS[c] ?? 0.06;
  }
  return s;
};

/** A part's notes and rests, in seconds, as sung: syllables, breaths and consonants before the beat. */
function partItems(part: string, worded: Map<number, Syllable>): Item[] {
  const own = syllablesOf(song.events[part]);
  const syls = own.size ? own : worded;
  const first = syls.values().next().value as Syllable | undefined;
  const timeline = dohTimeline(song, Number(dohArg) || 0, part);
  const notes: { item: Item; syl: Syllable; begins: boolean }[] = [];
  let current = first;
  for (const e of song.events[part]) {
    const midi = noteMidi(part, e, dohAt(timeline, e.start));
    const here = e.slurred ? undefined : syls.get(Math.round(e.start * 1000));
    if (here) current = here;
    const syl = current ?? { ph: ['AH1'], type: 2, on: [], coda: [], spelled: 'ah', pause: false };
    const begins = !!here || notes.length === 0;
    notes.push({
      item: { ph: 'en_' + syl.ph.join('-'), t: timeOf(e.start), d: timeOf(e.start + e.dur) - timeOf(e.start), midi, type: here ? syl.type : notes.length ? 3 : 2, on: begins ? syl.on : [], coda: [], text: syl.spelled },
      syl,
      begins,
    });
  }
  // The last note of each syllable sings its last consonants; a phrase's last held note gives up its end to a breath.
  const items: Item[] = [];
  let at = 0;
  notes.forEach((n, i) => {
    const next = notes[i + 1];
    const lastOfSyllable = !next || next.begins || next.item.t > n.item.t + n.item.d + 1e-6;
    if (lastOfSyllable) n.item.coda = n.syl.coda;
    if (n.item.t > at + 1e-6) items.push(SP(at, n.item.t - at));
    items.push(n.item);
    at = n.item.t + n.item.d;
    if (lastOfSyllable && n.syl.pause && next && next.item.t <= at + 1e-6 && n.item.d >= 1.5 * spb) {
      const breath = Math.min(0.3, 0.25 * n.item.d);
      n.item.d -= breath;
      items.push(SP(at - breath, breath));
    }
  });
  items.push(SP(at, 0.3));
  // Each syllable's first consonants before its beat, taken from what comes before (at most 40% of a note).
  for (let i = 1; i < items.length; i++) {
    const it = items[i];
    if (it.ph === '<SP>' || !it.on.length) continue;
    const prev = items[i - 1];
    const room = prev.ph === '<SP>' ? prev.d - 0.02 : 0.4 * prev.d;
    const lead = Math.max(0, Math.min(consonantSeconds(it.on), 0.2, room));
    prev.d -= lead;
    it.t -= lead;
    it.d += lead;
  }
  return items.filter((it) => it.d > 0.005);
}

/** Pieces of at most MOST_SECONDS where the music allows, cut in the middle of rests and breaths. */
function pieces(items: Item[]): [number, number][] {
  const end = items[items.length - 1].t + items[items.length - 1].d;
  const cuts = items.filter((it) => it.ph === '<SP>' && it.t > 0 && it.t + it.d < end - 1e-6).map((it) => it.t + it.d / 2);
  const out: [number, number][] = [];
  let from = 0;
  let last = -1;
  for (const c of cuts) {
    if (c - from > MOST_SECONDS && last > from) {
      out.push([from, last]);
      from = last;
    }
    last = c;
  }
  if (end - from > MOST_SECONDS && last > from) {
    out.push([from, last]);
    from = last;
  }
  out.push([from, end]);
  return out;
}

/** A small, repeatable random number source (so a render can be made again the same). */
function random(seed: string) {
  let s = [...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 2166136261);
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** The pitch line for a piece, a frame every 20 ms: see the top of this file. */
function pitchLine(items: Item[], frames: number[], vib: { rate: number; cents: number }, rnd: () => number): number[] {
  const n = frames[frames.length - 1];
  const m = new Array<number>(n).fill(NaN);
  const glide = 4; // 80 ms
  const drift = [rnd() * 6.28, rnd() * 6.28];
  items.forEach((it, i) => {
    if (it.ph === '<SP>') return;
    const a = frames[i];
    const b = frames[i + 1];
    const prev = items[i - 1];
    const from = prev && prev.ph !== '<SP>' ? prev.midi : it.midi - 0.25;
    const vowel = a + Math.round(consonantSeconds(it.on) * FPS);
    const phase = rnd() * 6.28;
    for (let f = a; f < b; f++) {
      const k = f - a;
      let p = k < glide ? from + (it.midi - from) * (0.5 - 0.5 * Math.cos((Math.PI * k) / glide)) : it.midi;
      const inNote = (f - vowel) / FPS - 0.35;
      if (inNote > 0) p += (Math.min(1, inNote / 0.3) * vib.cents * Math.sin(2 * Math.PI * vib.rate * (f / FPS) + phase)) / 100;
      p += (3 * Math.sin(2 * Math.PI * 0.31 * (f / FPS) + drift[0]) + 2 * Math.sin(2 * Math.PI * 0.73 * (f / FPS) + drift[1])) / 100;
      m[f] = p;
    }
    // Unvoiced consonants: the first ones of the syllable, and its last ones at the end of its last note.
    const on = Math.round(unvoicedRun(it.on) * FPS);
    for (let f = a; f < Math.min(b, a + on); f++) m[f] = NaN;
    const coda = Math.round(unvoicedRun([...it.coda].reverse()) * FPS);
    for (let f = Math.max(a, b - coda); f < b; f++) m[f] = NaN;
  });
  return m.map((x) => (Number.isNaN(x) ? 0 : 440 * 2 ** ((x - 69) / 12)));
}

const VIBRATO: Record<string, { rate: number; cents: number }> = {
  S: { rate: 5.4, cents: 20 }, A: { rate: 5.0, cents: 18 }, T: { rate: 5.3, cents: 16 }, B: { rate: 4.9, cents: 14 },
};

/**
 * Who sings a part: each part its own voice, as with the sol-fa names (`nameVoice` in src/audio/sung-names.ts; the
 * owner, 5 December 2026, of the words: "move them to the new part voices"): S, S1, SoloS the sopranos'; A the altos';
 * T the tenors'; B the basses'. A part of no fixed voice (a plain Solo) by its middle note: a woman's at G3 and above,
 * then whichever of the two voices' names lie nearer it. (Before, the women's voice sang sopranos and altos and the
 * men's tenors and basses, and a plain Solo, a SoloT and a SoloB were all sung by the women's.)
 */
type PartVoice = 'soprano' | 'alto' | 'tenor' | 'bass';
const OWN: Record<string, PartVoice> = { s: 'soprano', a: 'alto', t: 'tenor', b: 'bass' };
/** The middle of each voice's names in the app (public/sounds/solfa): sopranos C4 to G5, altos G3 to D♭5, tenors C3 to A4, basses E2 to D♭4. */
const MIDDLE: Record<PartVoice, number> = { soprano: 69.5, alto: 64, tenor: 58.5, bass: 50.5 };
function voiceOf(part: string, events: NoteEvent[]): PartVoice {
  const p = part.match(/^solo\s*([satb])$/i)?.[1] ?? part;
  const letter = /^([satb])\d*$/i.exec(p)?.[1].toLowerCase();
  if (letter) return OWN[letter];
  const timeline = dohTimeline(song, Number(dohArg) || 0, part);
  const pitches = events.map((e) => noteMidi(part, e, dohAt(timeline, e.start))).sort((a, b) => a - b);
  const middle = pitches[Math.floor(pitches.length / 2)] ?? 60;
  const [one, two]: PartVoice[] = middle >= 57 ? ['alto', 'soprano'] : ['tenor', 'bass'];
  return Math.abs(MIDDLE[two] - middle) < Math.abs(MIDDLE[one] - middle) ? two : one;
}
const cantSing = (error: string) => {
  process.stderr.write(JSON.stringify({ error }) + '\n');
  process.exit(3);
};

mkdirSync(outDir, { recursive: true });
const sung = song.parts.filter((p) => !isAccPart(p) && song.events[p].length);
const wordedPart = sung.find((p) => song.events[p].some((e) => e.lyric));
if (!wordedPart) cantSing('It has no words under its notes to sing.');
const worded = syllablesOf(song.events[wordedPart!]);
if (wordCount && unknown.size / wordCount > 0.15) {
  cantSing(`Its words aren’t all English (${[...unknown].slice(0, 4).join(', ')}…): the singing model would say them wrong.`);
}
const meta = { tempo, lead_in: LEAD_IN, words: wordCount, unknown: [...unknown], parts: [] as { part: string; voice: PartVoice; file: string }[] };
for (const part of sung) {
  const items = partItems(part, worded);
  const rnd = random(part);
  const segments = pieces(items).map(([from, to], k) => {
    const inPiece: Item[] = [];
    for (const it of items) {
      const a = Math.max(it.t, from);
      const b = Math.min(it.t + it.d, to);
      if (b - a > 0.005) inPiece.push({ ...it, t: a, d: b - a, on: a > it.t ? [] : it.on, coda: b < it.t + it.d ? [] : it.coda });
    }
    const frames = [0];
    let at = 0;
    for (const it of inPiece) frames.push(Math.round((at += it.d) * FPS));
    const f0 = pitchLine(inPiece, frames, VIBRATO[part] ?? VIBRATO.S, rnd);
    f0.push(f0[f0.length - 1] ?? 0, f0[f0.length - 1] ?? 0); // a frame or two over: the model trims it to the notes
    return {
      index: `${part}-${k}`,
      language: 'English',
      time: [Math.round(from * 1000), Math.round(to * 1000)],
      duration: inPiece.map((x) => x.d.toFixed(3)).join(' '),
      text: inPiece.map((x) => x.text.replace(/\s+/g, '')).join(' '),
      phoneme: inPiece.map((x) => x.ph).join(' '),
      note_pitch: inPiece.map((x) => String(x.midi)).join(' '),
      note_type: inPiece.map((x) => String(x.type)).join(' '),
      f0: f0.map((x) => x.toFixed(1)).join(' '),
    };
  });
  writeFileSync(`${outDir}/${part}.json`, JSON.stringify(segments, null, 1));
  meta.parts.push({ part, voice: voiceOf(part, song.events[part]), file: `${part}.json` });
  const sung = items.filter((x) => x.ph !== '<SP>');
  console.log(part, sung.length, 'notes,', segments.length, 'pieces', segments.map((s) => ((s.time[1] - s.time[0]) / 1000).toFixed(1) + 's').join(' '), 'range', Math.min(...sung.map((n) => n.midi)), '-', Math.max(...sung.map((n) => n.midi)));
}
writeFileSync(`${outDir}/meta.json`, JSON.stringify(meta, null, 1));
console.log('syllables:', worded.size, 'tempo', tempo, `(every part starts ${LEAD_IN} s early)`, unknown.size ? `not in the dictionary: ${[...unknown].join(', ')}` : '');
