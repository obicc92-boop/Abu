// Builds the sounds only an accompaniment's layers play (src/solfa/accompaniment.ts, AccLayer): a trumpet and the
// timpani, for Handel's trumpets and timpani over the Hallelujah Chorus's strings (the owner, 2 December 2026). From
// VSCO 2 Community Edition (CC0), as the strings are; see README.md. Written as AAC in MPEG-4 (.m4a) by macOS's own
// encoder (afconvert), with an AAC click the player measures each phone's decoder by (as the MP3s' clicks), and added
// to public/sounds/manifest.json beside the other sounds (which are left as they are).
// usage: node orchestra.mjs <sourcesDir> <outDir>     (macOS)
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { decodeF32, loops, unroll, wrapTest } from './choir.mjs';

const [soundsDir, outDir] = process.argv.slice(2);
const SR = 44100;
const KBPS = 56;
const CLICK = 'click-aac-44100.m4a';
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const noteName = (midi) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
const tmp = (ext) => path.join(os.tmpdir(), `orch_${process.pid}_${Math.random().toString(36).slice(2)}.${ext}`);

// As build.mjs: each note about this RMS over its first second (the synth plays at about 0.4), no peak above CAP.
const TARGET_RMS = 0.3;
const CAP = 2;

/** Float mono as a 32-bit float WAV. */
function writeWav(file, x) {
  const h = Buffer.alloc(44), n = x.length;
  h.write('RIFF', 0); h.writeUInt32LE(36 + 4 * n, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(4 * n, 40);
  const d = Buffer.alloc(4 * n); for (let i = 0; i < n; i++) d.writeFloatLE(x[i], 4 * i);
  fs.writeFileSync(file, Buffer.concat([h, d]));
}

/** AAC-LC, constant bit rate, mono, in MPEG-4: by macOS's encoder. */
function encode(x, file) {
  const wav = tmp('wav'); writeWav(wav, x);
  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', String(KBPS * 1000), '-s', '0', '-q', '127', wav, file]);
  fs.unlinkSync(wav);
  return fs.statSync(file).size;
}

const mono = (file) => { const ch = decodeF32(file, SR); return ch.length === 1 ? ch[0] : ch[0].map((v, i) => ch.reduce((s, c) => s + c[i], 0) / ch.length); };

/** A note's level in the app (TARGET_RMS): from its RMS over the first second after it starts, and its peak. */
function levelOf(x) {
  let st = 0; while (st < x.length && Math.abs(x[st]) < 0.01) st++;
  let s = 0, n = 0, peak = 0; for (let i = st; i < Math.min(x.length, st + SR); i++) { s += x[i] * x[i]; n++; }
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  return +Math.min(TARGET_RMS / Math.sqrt(s / n), CAP / peak).toFixed(2);
}

/** How far a held note is from its root, in cents: normalised autocorrelation in the loop, interpolated (build.mjs's). */
function centsOff(x, midi, at) {
  const guess = SR / (440 * 2 ** ((midi - 69) / 12)), len = Math.round(0.25 * SR);
  const nac = (from, lag) => { let s = 0, a = 0, b = 0; for (let i = from; i < from + len; i++) { s += x[i] * x[i + lag]; a += x[i] * x[i]; b += x[i + lag] * x[i + lag]; } return s / Math.sqrt(a * b); };
  const period = (from) => {
    let best = -2, bl = 0; for (let lag = Math.floor(guess * 0.94); lag <= Math.ceil(guess * 1.06); lag++) { const v = nac(from, lag); if (v > best) { best = v; bl = lag; } }
    const y0 = nac(from, bl - 1), y2 = nac(from, bl + 1); return bl + (y0 - y2) / (2 * (y0 - 2 * best + y2));
  };
  const c = [0, 1, 2].map((k) => 1200 * Math.log2(guess / period(at + Math.round((k * len) / 2))));
  return Math.round((c[0] + c[1] + c[2]) / 3);
}

/** The decoder's delay for files encoded like these: a click at exactly 0.5 s, encoded and decoded again. */
function clickFile(file) {
  const pcm = new Float32Array(SR), c = SR / 2; for (let i = -8; i <= 8; i++) pcm[c + i] = (20000 / 32767) * Math.cos(i / 8 * Math.PI / 2) ** 2;
  encode(pcm, file);
  const y = mono(file); let k = 0; for (let i = 1; i < y.length; i++) if (Math.abs(y[i]) > Math.abs(y[k])) k = i;
  return k / SR - 0.5;
}

/** Where the recording starts: its first sound (a hundredth of its peak), with a short fade in. */
function trimmed(x) {
  const thresh = 0.01 * x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  let st = 0; while (st < x.length && Math.abs(x[st]) < thresh) st++;
  const y = x.slice(Math.max(0, st - 32)); for (let i = 0; i < 32; i++) y[i] *= i / 32;
  return y;
}

fs.mkdirSync(outDir, { recursive: true });
const delay = clickFile(path.join(outDir, CLICK));
console.log(`AAC click: the decoder here adds ${(delay * 1000).toFixed(1)} ms`);
const manifestFile = path.join(outDir, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));

/** Writes one sound's notes (each { midi, x, loop? in seconds, tune? }), one gain for all of them (-1 dBFS). */
function instrument(name, items) {
  fs.mkdirSync(path.join(outDir, name), { recursive: true });
  const peak = Math.max(...items.map((it) => it.x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
  const gain = 0.89 / peak;
  manifest[name] = { sampleRate: SR, kbps: KBPS, click: CLICK, notes: [] };
  let total = 0;
  for (const it of items) {
    const note = noteName(it.midi), file = `${name}/${note}.m4a`, out = path.join(outDir, file);
    let x = it.x.map((v) => v * gain), chosen = null;
    // A held note: the first place to loop whose jump back doesn't tick through the codec.
    for (const [k, lp] of (it.loops ?? [null]).entries()) {
      x = (lp ? unroll(it.x, SR, lp) : it.x).map((v) => v * gain);
      const bytes = encode(x, out);
      if (!lp) { chosen = { bytes }; break; }
      const wrap = wrapTest(out, delay, lp[0] / SR, lp[1] / SR);
      if (wrap.ok) { chosen = { bytes, lp, k, wrap }; break; }
      console.log(`  ${file}: loop ${k + 1} ticks (${wrap.join} against its own ${wrap.own})`);
    }
    if (!chosen) throw new Error(`${file}: every loop ticks through the codec`);
    total += chosen.bytes;
    const e = { note, midi: it.midi, file, bytes: chosen.bytes, seconds: +(x.length / SR).toFixed(3), gain: levelOf(x) };
    if (chosen.lp) Object.assign(e, { loopStart: +(chosen.lp[0] / SR).toFixed(7), loopEnd: +(chosen.lp[1] / SR).toFixed(7) });
    if (it.tune && chosen.lp) { const off = centsOff(x, it.midi, chosen.lp[0]); if (Math.abs(off) >= 3) e.cents = -off; }
    manifest[name].notes.push(e);
    console.log(`  ${file} from ${it.src}: ${e.seconds} s${chosen.lp ? `, loop ${e.loopStart.toFixed(3)}-${e.loopEnd.toFixed(3)} s (try ${chosen.k + 1}, jump ${chosen.wrap.join})` : ''}${e.cents ? `, ${e.cents} cents` : ''}, ${chosen.bytes} bytes`);
  }
  manifest[name].totalBytes = total;
  console.log(name, items.length, 'files', total, 'bytes');
}

// TRUMPET: VSCO 2 CE's trumpet, held with no vibrato ("sus"), loud (v3); every 3 or 4 semitones from A3 to C6, by the
// pitch its own SFZ (TrumpetSus.sfz) gives each (pitch_keycenter; VSCO names notes an octave low). Looped from about
// 1 s, as the choir is (choir.mjs's loops and unroll), and tuned by its loop.
{
  const dir = path.join(soundsDir, 'vsco_trumpet');
  const notes = [['A2', 57], ['C3', 60], ['D#3', 63], ['G3', 67], ['A#3', 70], ['D4', 74], ['F4', 77], ['A4', 81], ['C5', 84]];
  instrument('trumpet', notes.map(([n, midi]) => {
    const src = `Sum_SHTrumpet_sus_${n}_v3_rr1.wav`;
    const x = trimmed(mono(path.join(dir, src)));
    return { midi, x, loops: loops(x, SR), tune: true, src };
  }));
}
// TIMPANI: VSCO 2 CE's five drums struck (v3, the first of two strokes), each at the pitch Timpani.sfz gives it
// (F#2, Bb2, C#3, E3, F#3); a stroke is 2.5 s, its last 0.6 s faded. Not looped: a drum dies away.
{
  const dir = path.join(soundsDir, 'vsco_timpani');
  const drums = [[1, 42], [2, 46], [3, 49], [4, 52], [5, 54]];
  instrument('timpani', drums.map(([d, midi]) => {
    const src = `Timpani${d}_Hit_v3_rr1_Sum.wav`;
    const x = trimmed(mono(path.join(dir, src))).slice(0, Math.round(2.5 * SR));
    const n = Math.round(0.6 * SR); for (let i = 0; i < n; i++) x[x.length - n + i] *= Math.cos((i / n) * Math.PI / 2);
    return { midi, x, src };
  }));
}
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 1) + '\n');
