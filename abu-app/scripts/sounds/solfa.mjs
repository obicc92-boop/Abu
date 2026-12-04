// Builds the sol-fa voice (src/audio/sung-names.ts): the sixteen sung names (doh ray me fah soh lah te; de re fe se
// le; ra ma lo ta), each sung by a woman's voice and a man's every four semitones. Sung by SoulX-Singer (Apache 2.0,
// https://github.com/Soul-AILab/SoulX-Singer), run on the owner's Mac, in the voices of two singers of VocalSet 1.2
// (CC BY 4.0, https://doi.org/10.5281/zenodo.1442513: a woman's and a man's "Row, Row, Row Your Boat" as the voices
// to copy), from a score of every name at one pitch, held 1.3 s with a rest after (README.md, "The sol-fa voice").
// Each name is cut from its consonant to its fade and looped in its held vowel; a voice's sixteen names at
// one pitch go in one file, one after another (`at`: where each starts), as AAC in MPEG-4 (.m4a) by macOS's own encoder
// at 24 kHz (the singer's own rate): a file each would be half container (about 8 KB for 4 KB of sound). The player
// cuts out the names a song needs (instruments.ts, SungNames). With an AAC click the player measures each phone's
// decoder by; added to public/sounds/manifest.json beside the other sounds (left as they are).
// Since 3 December 2026 it builds from the renders as solfa/clean.py leaves them (each name on its note, its
// consonant shortened and softened, its voice starting where the score's note does), and writes where each name's
// voice starts (`vowel`), so the player sings the consonant before the beat and the vowel on it.
// usage: node solfa.mjs <cleanedRendersDir> <outDir>     (macOS)
//   cleanedRendersDir holds <voice>-<midi>.wav (24 kHz) and targets/<voice>-<midi>.json, the scores they were sung from.
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { decodeF32, wrapTest } from './choir.mjs';

const [rendersDir, outDir] = process.argv.slice(2);
const SR = 24000;
// 48 since 4 December 2026 (32 before), as the files trimmed the top of the voice further (the owner: the soprano
// "doesn't sound so great and like a human soprano").
const KBPS = 48;
const CLICK = 'click-aac-24000.m4a';
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const noteName = (midi) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
const tmp = (ext) => path.join(os.tmpdir(), `solfa_${process.pid}_${Math.random().toString(36).slice(2)}.${ext}`);
// The names in the order the scores sing them (scratch scripts' syllables.py), and the phonemes they were sung to.
const SUNG = { 'en_D-OW1': 'd', 'en_R-EY1': 'r', 'en_M-IY1': 'm', 'en_F-AA1': 'f', 'en_S-OW1': 's', 'en_L-AA1': 'l', 'en_T-IY1': 't', 'en_D-IY1': 'de', 'en_R-IY1': 're', 'en_F-IY1': 'fe', 'en_S-IY1': 'se', 'en_L-IY1': 'le', 'en_R-AO1': 'ra', 'en_M-AO1': 'ma', 'en_L-AO1': 'lo', 'en_T-AO1': 'ta' };
// As build.mjs: about this RMS over the held vowel (the synth plays at about 0.4), no peak above CAP.
const TARGET_RMS = 0.3;
const CAP = 2;
// Where the vowel is held, after the note's start: looped from about LOOP_FROM for LOOP_LEN.
const LOOP_FROM = [0.42, 0.5, 0.36, 0.3, 0.56];
const LOOP_LEN = [0.42, 0.5, 0.34, 0.6];

function writeWav(file, x) {
  const h = Buffer.alloc(44), n = x.length;
  h.write('RIFF', 0); h.writeUInt32LE(36 + 4 * n, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(4 * n, 40);
  const d = Buffer.alloc(4 * n); for (let i = 0; i < n; i++) d.writeFloatLE(x[i], 4 * i);
  fs.writeFileSync(file, Buffer.concat([h, d]));
}
function encode(x, file) {
  const wav = tmp('wav'); writeWav(wav, x);
  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', String(KBPS * 1000), '-s', '0', '-q', '127', wav, file]);
  fs.unlinkSync(wav);
  return fs.statSync(file).size;
}
function clickFile(file) {
  const pcm = new Float32Array(SR), c = SR / 2; for (let i = -8; i <= 8; i++) pcm[c + i] = (20000 / 32767) * Math.cos(i / 8 * Math.PI / 2) ** 2;
  encode(pcm, file);
  const [y] = decodeF32(file, SR); let k = 0; for (let i = 1; i < y.length; i++) if (Math.abs(y[i]) > Math.abs(y[k])) k = i;
  return k / SR - 0.5;
}
const rms = (x, a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };

/** The period of the held vowel near `at`, in samples, by normalised autocorrelation around the written note's. */
function periodAt(x, at, midi) {
  const guess = SR / (440 * 2 ** ((midi - 69) / 12)), len = Math.round(0.08 * SR);
  const nac = (lag) => { let s = 0, a = 0, b = 0; for (let i = at; i < at + len; i++) { s += x[i] * x[i + lag]; a += x[i] * x[i]; b += x[i + lag] * x[i + lag]; } return s / Math.sqrt(a * b || 1); };
  let best = -2, bl = 0; for (let lag = Math.floor(guess * 0.94); lag <= Math.ceil(guess * 1.06); lag++) { const v = nac(lag); if (v > best) { best = v; bl = lag; } }
  const y0 = nac(bl - 1), y2 = nac(bl + 1);
  return bl + (y0 - y2) / (2 * (y0 - 2 * best + y2));
}

/**
 * Loops in the held vowel: whole periods long, starting and ending where the waveform matches best. With a steady
 * vibrato (`vibrato`: its speed, and where the voice starts, from clean.py's vibrato.json: the four parts'), from once
 * it's at its full depth and two or three whole cycles of it long, so a long note's vibrato carries on evenly through
 * the loop (the owner, 4 December 2026: on long notes the soprano's vibrato was "really kind of unsteady": her loops
 * repeated a stretch where it grew or changed).
 */
function loopsIn(x, midi, vibrato) {
  const out = [];
  const froms = vibrato ? [0.55, 0.62, 0.7, 0.5].map((t) => vibrato.from + t) : LOOP_FROM;
  const lens = vibrato ? [2, 3].map((k) => k / vibrato.hz) : LOOP_LEN;
  for (const from of froms) for (const len of lens) {
    const s = Math.round(from * SR), p = periodAt(x, s, midi);
    const e0 = s + Math.round(vibrato ? len * SR : Math.round((len * SR) / p) * p);
    let best = Infinity, be = e0;
    for (let e = e0 - Math.round(p / 2); e <= e0 + Math.round(p / 2); e++) {
      let d = 0; for (let k = -96; k < 0; k++) { const v = x[e + k] - x[s + k]; d += v * v; }
      if (d < best) { best = d; be = e; }
    }
    if (be + Math.round(0.12 * SR) < x.length) out.push([s, be]);
  }
  return out;
}

/** The note as a file: up to the loop's end (its last 60 ms crossfaded into what's before its start), then 0.1 s of the loop again. */
function unroll(x, [s, e]) {
  const xf = Math.round(0.06 * SR), tail = Math.round(0.1 * SR), y = new Float32Array(e + tail);
  y.set(x.subarray(0, e));
  for (let i = 0; i < xf; i++) { const t = i / xf; y[e - xf + i] = x[e - xf + i] * Math.cos(t * Math.PI / 2) + x[s - xf + i] * Math.sin(t * Math.PI / 2); }
  y.set(x.subarray(s, s + tail), e);
  return y;
}

/** How far the held vowel is from the note, in cents (three places in the loop). */
function centsOff(x, midi, [s, e]) {
  const guess = SR / (440 * 2 ** ((midi - 69) / 12));
  const at = [s, Math.round((s + e) / 2), e - Math.round(0.09 * SR)];
  const c = at.map((a) => 1200 * Math.log2(guess / periodAt(x, a, midi)));
  return Math.round(c.reduce((p, q) => p + q, 0) / c.length);
}

fs.mkdirSync(path.join(outDir, 'solfa'), { recursive: true });
for (const f of fs.readdirSync(path.join(outDir, 'solfa'))) fs.rmSync(path.join(outDir, 'solfa', f), { recursive: true });
const delay = clickFile(path.join(outDir, CLICK));
console.log(`AAC click at ${SR} Hz: the decoder here adds ${(delay * 1000).toFixed(1)} ms`);
const manifestFile = path.join(outDir, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
// The names' list in a file of its own (solfa/names.json), so the manifest every sound downloads stays small.
const names = { notes: [] };
manifest.solfa = { sampleRate: SR, kbps: KBPS, click: CLICK, names: 'solfa/names.json', notes: [] };
let total = 0;

// Each steady vibrato's speed (clean.py): the four parts'.
const speedsFile = path.join(rendersDir, 'vibrato.json');
const speeds = fs.existsSync(speedsFile) ? JSON.parse(fs.readFileSync(speedsFile, 'utf8')) : {};
const renders = fs.readdirSync(rendersDir).filter((f) => /^(soprano|alto|tenor|bass|women|men)-\d+\.wav$/.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
// The silence between names in a file, so one name's loop and fade never reach the next.
const GAP = 0.08;
const FRAME = 1024;
for (const file of renders) {
  const [, voice, m] = /^(soprano|alto|tenor|bass|women|men)-(\d+)\.wav$/.exec(file);
  const midi = Number(m);
  const [y] = decodeF32(path.join(rendersDir, file), SR);
  const score = JSON.parse(fs.readFileSync(path.join(rendersDir, 'targets', `${voice}-${midi}.json`), 'utf8'));
  const sung = [];
  for (const seg of score) {
    const durs = seg.duration.split(' ').map(Number), phs = seg.phoneme.split(' ');
    let t = seg.time[0] / 1000;
    for (let i = 0; i < phs.length; i++) {
      const name = SUNG[phs[i]];
      const start = t, dur = durs[i];
      t += dur;
      if (!name) continue;
      // From where the consonant begins (clean.py keeps at most 0.09 s of it before the note; the name before ends
      // 0.2 s before) to the note's end and fade.
      const a = Math.round((start - 0.15) * SR), b = Math.round((start + dur + 0.2) * SR);
      const region = y.slice(Math.max(0, a), Math.min(y.length, b));
      const peak = region.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
      // Left out by clean.py (not sung on its note): the player sings it with its nearest other recording.
      if (peak < 1e-4) {
        console.log(`  ${voice} ${noteName(midi)} ${name}: left out by clean.py`);
        continue;
      }
      // The renders are cleaned (clean.py): silence, then the consonant (a fade-in), then the voice from the note's start.
      let on = 0; while (on < region.length && Math.abs(region[on]) < 0.001 * peak) on++;
      on = Math.max(0, on - Math.round(0.01 * SR));
      const x = region.slice(on);
      // Where the voice starts in the name, after its consonant: the player sings that much before the beat.
      const vowel = Math.max(0, start - (Math.max(0, a) + on) / SR);
      for (let k = 0; k < Math.round(0.005 * SR); k++) x[k] *= k / (0.005 * SR);
      const gain = +Math.min(TARGET_RMS / rms(x, Math.round(0.3 * SR), Math.round(0.9 * SR)), CAP / peak).toFixed(2);
      // The first loop that's seamless through the codec on its own (every name has one: the best tried, else).
      const hz = speeds[`${voice}-${midi}`]?.[name];
      let tries = hz ? loopsIn(x, midi, { hz, from: vowel }) : [];
      if (!tries.length) tries = loopsIn(x, midi, null);
      let lp = tries[0];
      const one = tmp('m4a');
      for (const cand of tries) {
        encode(unroll(x, cand), one);
        if (wrapTest(one, delay, cand[0] / SR, cand[1] / SR).ok) { lp = cand; break; }
      }
      if (fs.existsSync(one)) fs.unlinkSync(one);
      // The others to try in the file, from the one after it.
      const k0 = tries.indexOf(lp);
      const others = [...tries.slice(k0 + 1), ...tries.slice(0, k0)];
      const sound = unroll(x, lp);
      const off = centsOff(x, midi, lp);
      // A name sung far off its note (the model at the edge of a voice's range) is left out: the player sings that
      // name with its nearest other recording.
      if (!(Math.abs(off) < 80)) {
        console.log(`  ${voice} ${noteName(midi)} ${name}: ${Number.isFinite(off) ? `${off} cents off` : 'no steady pitch'}, left out`);
        continue;
      }
      // Not tuned here: clean.py put every name on its note by pYIN, which follows a low voice better than this period
      // (it read two men's names, on their note, 21 and 28 cents off). Told, so a big difference is looked at.
      if (Math.abs(off) >= 15) console.log(`  ${voice} ${noteName(midi)} ${name}: read ${off} cents off here, left as clean.py tuned it`);
      sung.push({ name, x, others, sound, lp, gain, vowel, cents: 0 });
    }
  }
  if (!sung.length) continue;
  // One file: the names one after another, GAP apart.
  const rel = `solfa/${voice}-${noteName(midi)}.m4a`, out = path.join(outDir, rel);
  // Each name starting on an AAC frame (1024 samples), as it did when its loop was tried through the codec alone: the
  // codec then treats its loop alike (4 December 2026: placed anywhere, 23 of the tenors' 127 loops ticked in the file
  // that had passed alone). A loop that still ticks in the file is given its next choice, and the file made again, up
  // to five times (the codec's state differs in a file of many names).
  let at, len, bytes, ticking;
  for (let round = 0; ; round++) {
    at = []; len = 0;
    for (const n of sung) { at.push(len); len = Math.ceil((len + n.sound.length + Math.round(GAP * SR)) / FRAME) * FRAME; }
    const pack = new Float32Array(len + Math.round(0.2 * SR));
    sung.forEach((n, k) => pack.set(n.sound, at[k]));
    bytes = encode(pack, out);
    ticking = sung.filter((n, k) => !wrapTest(out, delay, at[k] / SR + n.lp[0] / SR, at[k] / SR + n.lp[1] / SR).ok);
    if (!ticking.length || round === 5) break;
    for (const n of ticking) {
      if (!n.others.length) continue;
      n.others.push(n.lp);
      n.lp = n.others.shift();
      n.sound = unroll(n.x, n.lp);
    }
  }
  total += bytes;
  const ticks = ticking.length;
  sung.forEach((n, k) => {
    const from = at[k] / SR;
    const e = { syllable: n.name, voice, midi, note: noteName(midi), file: rel, at: +from.toFixed(6), seconds: +(n.sound.length / SR).toFixed(4), gain: n.gain, vowel: +n.vowel.toFixed(4), loopStart: +(n.lp[0] / SR).toFixed(7), loopEnd: +(n.lp[1] / SR).toFixed(7) };
    if (n.cents) e.cents = n.cents;
    names.notes.push(e);
  });
  console.log(`${rel}: ${sung.length} names, ${(len / SR).toFixed(1)} s, ${bytes} bytes${ticks ? `, ${ticks} loops tick a little` : ''}`);
}
const list = path.join(outDir, manifest.solfa.names);
fs.writeFileSync(list, JSON.stringify(names) + '\n');
manifest.solfa.totalBytes = total + fs.statSync(list).size;
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 1) + '\n');
console.log('solfa', names.notes.length, 'names in', renders.length, 'files,', manifest.solfa.totalBytes, 'bytes with their list');
