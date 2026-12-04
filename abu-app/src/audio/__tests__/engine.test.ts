import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { OLD100 } from '@/data/demo-songs';
import { ACC_PART, midiToHz, parseSolfa, type Accompaniment } from '@/solfa';

import {
  ACC_BASE,
  defaultTempo,
  ENSEMBLE,
  ENSEMBLE_LEVEL,
  FOCUS_LEVEL,
  LAYER_LEVEL,
  LEGATO_S,
  NAME_FADE_S,
  NAME_LEAD_S,
  NAME_XFADE_S,
  partLevel,
  READY_WAIT_S,
  SongPlayer,
  TICK_MS,
  TIMPANI_RING_S,
  WORDS_PICKUP_S,
  WORDS_POST_S,
  WORDS_PRE_S,
  WORDS_XFADE_S,
  type MixSettings,
} from '../engine';
import { HALL_GAP_S, HALL_RT60, HALL_S, HALL_SEND, hallImpulse } from '../hall';
import { CLICK_AT, NOTE_SHAPES, SoundLibrary } from '../instruments';
import type { AudioContextLike } from '../types';

/* ---------- A fake Web Audio context with a clock we control ---------- */

class FakeParam {
  /** Every ramp asked for: [value, time]. A note's envelope rises to its loudness first. */
  ramps: [number, number][] = [];
  /** Every value set at a time: [value, time]. */
  sets: [number, number][] = [];
  constructor(public value = 0) {}
  setValueAtTime(v: number, at: number) {
    this.sets.push([v, at]);
    return this;
  }
  linearRampToValueAtTime(v: number, at: number) {
    this.ramps.push([v, at]);
    return this;
  }
  setTargetAtTime(v: number) {
    this.value = v;
    return this;
  }
}
class FakeNode {
  /** What it's connected to. */
  to: FakeNode[] = [];
  connect(n: FakeNode) {
    this.to.push(n);
  }
  disconnect() {}
}
class FakeGain extends FakeNode {
  gain = new FakeParam(1);
}
class FakeFilter extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
}
/** A recording playing: what it plays, how fast, from where, and its loop. */
class FakeSource extends FakeNode {
  buffer: { file: string } | null = null;
  playbackRate = new FakeParam(1);
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  onended: (() => void) | null = null;
  at = -1;
  offset = -1;
  stops: (number | undefined)[] = [];
  constructor(private readonly ctx: FakeContext) {
    super();
  }
  start(at = 0, offset = 0) {
    this.at = at;
    this.offset = offset;
    this.ctx.sources.push(this);
  }
  stop(at?: number) {
    this.stops.push(at);
  }
}
class FakeContext {
  currentTime = 0;
  state = 'running';
  destination = new FakeNode();
  /** Every oscillator started: its frequency, start time, and the clock when it was scheduled. */
  started: { hz: number; at: number; now: number }[] = [];
  /** Every recording started. */
  sources: FakeSource[] = [];
  gains: FakeGain[] = [];
  /** Decodes what a test's sounds fetched (see `recorded`). */
  decoder: ((b: ArrayBuffer) => Promise<unknown>) | null = null;
  createBufferSource() {
    return new FakeSource(this);
  }
  decodeAudioData(b: ArrayBuffer) {
    return this.decoder ? this.decoder(b) : Promise.reject(new Error('Nothing to decode'));
  }
  resume() {
    return Promise.resolve();
  }
  createGain() {
    const g = new FakeGain();
    this.gains.push(g);
    return g;
  }
  createBiquadFilter() {
    return new FakeFilter();
  }
  createOscillator() {
    const ctx = this;
    return new (class extends FakeNode {
      type = 'sine';
      frequency = new FakeParam();
      detune = new FakeParam();
      onended: (() => void) | null = null;
      start(at = 0) {
        ctx.started.push({ hz: this.frequency.value, at, now: ctx.currentTime });
      }
      stop() {}
    })();
  }
}

/** The hall's reverb (src/audio/hall.ts): what it plays, and whether it scales it again. */
class FakeConvolver extends FakeNode {
  buffer: { getChannelData(i: number): Float32Array } | null = null;
  normalize = true;
}
class FakePanner extends FakeNode {
  pan = new FakeParam(0);
}
/** A phone whose audio has a hall and puts sounds to the left and right (the plain fake has neither: heard dry). */
class FakeRoomContext extends FakeContext {
  sampleRate = 8000;
  convolvers: FakeConvolver[] = [];
  panners: FakePanner[] = [];
  createConvolver() {
    const c = new FakeConvolver();
    this.convolvers.push(c);
    return c;
  }
  createBuffer(channels: number, length: number, sampleRate: number) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { sampleRate, duration: length / sampleRate, getChannelData: (i: number) => data[i] };
  }
  createStereoPanner() {
    const p = new FakePanner();
    this.panners.push(p);
    return p;
  }
}

const round = (hz: number) => Math.round(hz * 100) / 100;
/** The notes' envelopes (the only gains that ramp), each as its ramps. */
const envelopes = (ctx: FakeContext) => ctx.gains.map((g) => g.gain.ramps).filter((r) => r.length);
/** How loud each note starting at a time rises to. */
const peaksAt = (ctx: FakeContext, at: number) => envelopes(ctx).filter((r) => Math.abs(r[0][1] - at - 0.05) < 1e-6).map((r) => r[0][0]);
/** Each note's envelope, set and ramped: { sets, ramps }, in the order the notes start. */
const shapes = (ctx: FakeContext) =>
  ctx.gains
    .filter((g) => g.gain.ramps.length)
    .map((g) => ({ sets: g.gain.sets, ramps: g.gain.ramps }))
    .sort((a, b) => a.sets[0][1] - b.sets[0][1]);
/** Rounded to a billionth, for comparing. */
const near = (pairs: [number, number][]) => pairs.map(([v, at]) => [Math.round(v * 1e9) / 1e9, Math.round(at * 1e9) / 1e9]);
/** Every time a note starts, in order. */
const startTimes = (ctx: FakeContext) => [...new Set(ctx.started.map((s) => s.at))].sort((a, b) => a - b);
/** Unique pitches started at a time, in Hz. */
const pitchesAt = (ctx: FakeContext, at: number) =>
  [...new Set(ctx.started.filter((s) => Math.abs(s.at - at) < 1e-6).map((s) => round(s.hz)))].sort((a, b) => b - a);

/* ---------- The recorded instruments: public/sounds, fetched from disk and decoded by a fake decoder ---------- */

const SOUNDS = join(__dirname, '../../../public/sounds');
type ManifestNote = { midi: number; file: string; gain: number; cents?: number; loopStart?: number; loopEnd?: number };
const manifest = JSON.parse(readFileSync(join(SOUNDS, 'manifest.json'), 'utf8')) as Record<string, { notes: ManifestNote[] }>;
const noteFile = (file: string) => Object.values(manifest).flatMap((i) => i.notes).find((n) => n.file === file)!;
/** The silence this fake phone's decoder puts first (Chrome's). */
const DELAY = 0.0345;

/** A library of the real sounds, `offline` while that says so, each download held until `gate` (if given) opens. */
function recorded(offline: () => boolean = () => false, gate?: Promise<unknown>) {
  const files = new Map<ArrayBuffer, string>();
  const library = new SoundLibrary('/sounds/', async (url: string) => {
    if (gate) await gate;
    const file = url.replace(/^\/sounds\//, '').replace(/\?.*$/, '');
    const ok = !offline();
    return {
      ok,
      status: ok ? 200 : 503,
      json: async () => JSON.parse(readFileSync(join(SOUNDS, file), 'utf8')) as unknown,
      arrayBuffer: async () => {
        const b = new ArrayBuffer(8);
        files.set(b, file);
        return b;
      },
    };
  });
  const decode = async (b: ArrayBuffer) => {
    const file = files.get(b)!;
    const x = new Float32Array(file.startsWith('click-') ? 48000 : 0);
    if (file.startsWith('click-')) x[Math.round((CLICK_AT + DELAY) * 48000)] = 0.6;
    return { file, sampleRate: 48000, duration: 4, getChannelData: () => x };
  };
  return { library, decode };
}

function setup(text = OLD100, opts: { time: string; key?: number } = { time: '4/4', key: 7 }, sounds?: ReturnType<typeof recorded>, make: () => FakeContext = () => new FakeContext()) {
  const ctx = make();
  if (sounds) ctx.decoder = sounds.decode;
  const onBeat = jest.fn<(b: number) => void>();
  const onFinish = jest.fn<() => void>();
  const onStop = jest.fn<() => void>();
  const onEnd = jest.fn<() => void>();
  const player = new SongPlayer(() => ctx as unknown as AudioContextLike, { onBeat, onFinish, onStop, onEnd }, sounds?.library);
  const song = parseSolfa(text, opts);
  player.load(song, opts.key ?? 0);
  player.setTempo(60); // one beat per second keeps the arithmetic easy
  /** Moves the audio clock and lets the scheduler run. */
  const advance = (seconds: number) => {
    const steps = Math.round((seconds * 1000) / TICK_MS);
    for (let i = 0; i < steps; i++) {
      ctx.currentTime += TICK_MS / 1000;
      jest.advanceTimersByTime(TICK_MS);
    }
  };
  return { ctx, player, song, onBeat, onFinish, onStop, onEnd, advance };
}

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('SongPlayer', () => {
  it('plays all four parts of Old Hundredth in G, tenor and bass from the lower doh', async () => {
    const { ctx, player } = setup();
    await expect(player.play()).resolves.toBe(true);
    // S d = G4, A s1 = D4, T m = B3 (written an octave up), B d1 = G2.
    expect(pitchesAt(ctx, 0.08)).toEqual([392, 293.66, 246.94, 98]);
    // Three oscillators per note.
    expect(ctx.started.filter((s) => s.at === 0.08)).toHaveLength(12);
  });

  it('schedules notes just ahead of time as the clock moves', async () => {
    const { ctx, player, advance } = setup();
    await player.play();
    expect(ctx.started.every((s) => s.at < 0.3)).toBe(true);
    advance(2);
    // Beat 2 (second soprano "d") starts at 0.08 + 2 s.
    expect(pitchesAt(ctx, 2.08)).toContain(392);
    expect(ctx.started.some((s) => s.at > 2.5)).toBe(false);
  });

  it('reports each beat as it sounds, then -1 when stopped', async () => {
    const { player, onBeat, onStop, advance } = setup();
    await player.play();
    advance(3);
    expect(onBeat.mock.calls.map((c) => c[0])).toEqual([0, 1, 2]);
    player.stop();
    expect(onBeat).toHaveBeenLastCalledWith(-1);
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('transposes by semitones (moving doh)', async () => {
    const { ctx, player } = setup();
    player.setTranspose(2);
    await player.play();
    expect(pitchesAt(ctx, 0.08)[0]).toBe(round(midiToHz(69))); // A4
  });

  it('keeps time when the tempo changes mid-song', async () => {
    const { player, advance } = setup();
    await player.play();
    advance(1.08);
    const before = player.beatNow();
    player.setTempo(120);
    expect(player.beatNow()).toBeCloseTo(before, 5);
    advance(1);
    expect(player.beatNow()).toBeCloseTo(before + 2, 1);
  });

  it('counts a finish and stops at the end, or goes round again when looping', async () => {
    const short = 'S  d :r /m :f |';
    const once = setup(short);
    await once.player.play();
    once.advance(4.5);
    expect(once.onFinish).toHaveBeenCalledTimes(1);
    expect(once.player.playing).toBe(false);

    const looped = setup(short);
    looped.player.setLoop(true);
    await looped.player.play();
    looped.advance(8.6);
    expect(looped.onFinish).toHaveBeenCalledTimes(2);
    expect(looped.player.playing).toBe(true);
    // The first note (d in G) is played again each time round: 3 oscillators x 3 rounds.
    expect(looped.ctx.started.filter((s) => round(s.hz) === 392)).toHaveLength(9);
  });

  it('follows a key change', async () => {
    const text = ['key: G', 'S  d :- /- :- |', 'key: D', 'S  d :- /- :- |'].join('\n');
    const { ctx, player, advance } = setup(text, { time: '4/4' });
    await player.play();
    advance(4);
    expect(pitchesAt(ctx, 0.08)).toEqual([392]); // G4
    expect(pitchesAt(ctx, 4.08)).toEqual([round(midiToHz(62))]); // D4, the nearest D
  });

  it('sets each part’s volume from the mix', async () => {
    const { ctx, player } = setup();
    await player.play();
    const partGain = () => ctx.gains.slice(1, 5).map((g) => round(g.gain.value)); // after the master
    expect(partGain()).toEqual([0.16, 0.15, 0.15, 0.2]);
    player.setMix({ muted: {}, solo: 'T', mine: null, focus: false });
    expect(partGain()).toEqual([0, 0, 0.15, 0]);
  });

  describe('with its accompaniment', () => {
    // Old Hundredth in G (doh G4): doh and me (a G chord's G4 and B4) on beat 0, soh on beat 1.
    const piano = { notes: [[0, 1, 0], [0, 1, 4], [1, 1, 7]] as [number, number, number][] };
    const withPiano = () => {
      const t = setup();
      t.player.load(t.song, 7, piano);
      t.player.setTempo(60);
      return t;
    };

    it('plays it along with the voices, from doh where it sounds', async () => {
      const { ctx, player, advance } = withPiano();
      expect(player.hasAccompaniment).toBe(true);
      await player.play();
      // The voices (G4, D4, B3, G2) and the accompaniment's G4 and B4.
      expect(pitchesAt(ctx, 0.08)).toEqual([round(midiToHz(71)), 392, 293.66, 246.94, 98]);
      advance(1.2);
      expect(pitchesAt(ctx, 1.08)).toContain(round(midiToHz(74))); // its soh, D5
    });

    it('moves with the key, and can be turned off', async () => {
      const { ctx, player } = withPiano();
      player.setTranspose(2);
      player.setAccompaniment({ on: false, instrument: 'piano', level: 1 });
      await player.play();
      expect(pitchesAt(ctx, 0.08)).not.toContain(round(midiToHz(73)));
      player.stop();
      player.setAccompaniment({ on: true, instrument: 'piano', level: 1 });
      await player.play();
      expect(pitchesAt(ctx, ctx.currentTime + 0.08)).toContain(round(midiToHz(73))); // B4 up a tone: C#5
    });

    it('plays the organ as its pipes: the note and its octaves', async () => {
      const { ctx, player } = withPiano();
      player.setAccompaniment({ on: true, instrument: 'organ', level: 1 });
      await player.play();
      const g = midiToHz(67);
      expect(pitchesAt(ctx, 0.08)).toEqual(expect.arrayContaining([g, g * 2, g * 3, g * 4].map(round)));
    });

    it('has its own volume under the voices, and the mix', async () => {
      const { ctx, player } = withPiano();
      await player.play();
      const accGain = () => round(ctx.gains[5].gain.value);
      expect(accGain()).toBe(0.12);
      player.setAccompaniment({ on: true, instrument: 'piano', level: 0.5 });
      expect(accGain()).toBe(0.06);
      player.setMix({ muted: {}, solo: 'S', mine: null, focus: false });
      expect(accGain()).toBe(0);
    });
  });

  describe('with layers (Handel’s trumpets and timpani over the strings)', () => {
    // Old Hundredth in G (doh G4): the strings' me (B4) on beat 0, the trumpets' soh (D5) with it, and the timpani's
    // doh an octave down (G3) on beat 1.
    const layered: Pick<Accompaniment, 'notes' | 'layers'> = {
      notes: [[0, 1, 4]],
      layers: [
        { label: 'Trumpets', instrument: 'trumpet', notes: [[0, 1, 7]] },
        { label: 'Timpani', instrument: 'timpani', notes: [[1, 1, -12]] },
      ],
    };
    const withLayers = () => {
      const t = setup();
      t.player.load(t.song, 7, layered);
      t.player.setTempo(60);
      return t;
    };

    it('plays each layer as a part of its own, with the accompaniment and the voices', async () => {
      const { ctx, player, advance } = withLayers();
      expect(player.hasAccompaniment).toBe(true);
      await player.play();
      advance(1.2);
      expect(pitchesAt(ctx, 0.08)).toEqual(expect.arrayContaining([74, 71].map((m) => round(midiToHz(m)))));
      // The timpani, until its recording is ready: a short struck tone (not held for its beat).
      expect(pitchesAt(ctx, 1.08)).toContain(round(midiToHz(55)));
    });

    it('turns a layer off, or all of it with the accompaniment', async () => {
      const { ctx, player, advance } = withLayers();
      player.setAccompaniment({ on: true, instrument: 'strings', level: 1, layersOff: ['Trumpets'] });
      await player.play();
      expect(pitchesAt(ctx, 0.08)).not.toContain(round(midiToHz(74)));
      expect(pitchesAt(ctx, 0.08)).toContain(round(midiToHz(71)));
      player.stop();
      advance(0.5);
      player.setAccompaniment({ on: false, instrument: 'strings', level: 1 });
      const at = ctx.currentTime + 0.08;
      await player.play();
      expect(pitchesAt(ctx, at)).not.toContain(round(midiToHz(74)));
      expect(pitchesAt(ctx, at)).not.toContain(round(midiToHz(71)));
    });

    it('gives each layer its own volume, which the accompaniment’s loudness and the mix move together', async () => {
      const { ctx, player } = withLayers();
      await player.play();
      // After the master and the four parts: the strings, the trumpets, the timpani.
      const levels = () => ctx.gains.slice(5, 8).map((g) => round(g.gain.value));
      expect(levels()).toEqual([ACC_BASE, ACC_BASE * LAYER_LEVEL.trumpet!, ACC_BASE * LAYER_LEVEL.timpani!].map(round));
      player.setAccompaniment({ on: true, instrument: 'strings', level: 0.5, layersOff: ['Timpani'] });
      expect(levels()).toEqual([ACC_BASE * 0.5, ACC_BASE * 0.5 * LAYER_LEVEL.trumpet!, 0].map(round));
      // "Accompaniment only" (its solo) keeps the layers; a voice's solo silences them.
      player.setAccompaniment({ on: true, instrument: 'strings', level: 1 });
      player.setMix({ muted: {}, solo: ACC_PART, mine: null, focus: false });
      expect(levels().every((v) => v > 0)).toBe(true);
      expect(round(ctx.gains[1].gain.value)).toBe(0);
      player.setMix({ muted: {}, solo: 'S', mine: null, focus: false });
      expect(levels()).toEqual([0, 0, 0]);
    });

    it('plays the layers alone in an introduction', async () => {
      const { ctx, player } = withLayers();
      player.setPerformance({ intro: { from: 0, to: 2 }, interlude: null, verses: 1 });
      await player.play();
      // The introduction: the strings and trumpets, and no voices.
      expect(pitchesAt(ctx, 0.08)).toEqual([74, 71].map((m) => round(midiToHz(m))));
    });
  });

  describe('a play of the whole song: introduction, verses, interludes', () => {
    const TWO_BARS = 'S  d :r :m :f | s :- :- :- |\nA  d :d :d :d | m :- :- :- |';
    const keys = { notes: [[0, 4, 0], [4, 4, 7]] as [number, number, number][] };
    const make = () => {
      const t = setup(TWO_BARS, { time: '4/4', key: 0 });
      const onSection = jest.fn<(s: { kind: string; verse: number } | null) => void>();
      const player = new SongPlayer(() => t.ctx as unknown as AudioContextLike, { onSection, onFinish: t.onFinish });
      player.load(t.song, 0, keys);
      player.setTempo(60);
      player.setPerformance({ intro: { from: 4, to: 8 }, interlude: { from: 4, to: 8 }, verses: 2 });
      return { ...t, player, onSection };
    };

    it('starts with the introduction, the accompaniment alone, then the voices', async () => {
      const { ctx, player, onSection, advance } = make();
      await player.play();
      // The introduction is the last bar: the accompaniment's soh (G4) alone, no voices.
      expect(pitchesAt(ctx, 0.08)).toEqual([392]);
      expect(onSection).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'intro', verse: 1, verses: 2 }));
      advance(4.2);
      // Then verse 1 from the top: the voices' doh (C4, sounding with the alto's) and the accompaniment's doh.
      expect(pitchesAt(ctx, 4.08)).toEqual([261.63]);
      expect(onSection).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'verse', verse: 1 }));
    });

    it('sings every verse, an interlude between, as one play-through', async () => {
      const { player, onSection, onFinish, advance } = make();
      await player.play();
      advance(4 + 8 + 4 + 8 + 0.5);
      expect(onSection.mock.calls.map((c) => (c[0] ? `${c[0].kind} ${c[0].verse}` : 'end'))).toEqual(['intro 1', 'verse 1', 'interlude 2', 'verse 2', 'end']);
      expect(onFinish).toHaveBeenCalledTimes(1);
    });

    it('has no introduction or interludes without the accompaniment playing', async () => {
      const { ctx, player, onSection } = make();
      player.setAccompaniment({ on: false, instrument: 'piano', level: 1 });
      await player.play();
      expect(pitchesAt(ctx, 0.08)).toEqual([261.63]);
      expect(onSection).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'verse', verse: 1 }));
    });
  });

  it('says so when there is no sound', async () => {
    const player = new SongPlayer(() => null);
    player.load(parseSolfa(OLD100, { time: '4/4' }));
    await expect(player.play()).resolves.toBe(false);
    expect(player.playing).toBe(false);
  });
});

describe('SongPlayer following the markings', () => {
  it('plays every note at full loudness in a song with no markings', async () => {
    const { ctx, player, advance } = setup();
    await player.play();
    advance(6);
    const all = envelopes(ctx);
    expect(all.length).toBeGreaterThan(20);
    // Up to 1, then down to 0, as before.
    expect(all.every((r) => r.length === 2 && r[0][0] === 1 && r[1][0] === 0)).toBe(true);
  });

  it('plays notes louder and softer as the dynamics say', async () => {
    const { ctx, player, advance } = setup('time: 2/4\nS  {p}d :d |{f}d :d |', { time: '2/4' });
    await player.play();
    advance(4);
    expect(peaksAt(ctx, 0.08)).toEqual([0.44]);
    expect(peaksAt(ctx, 1.08)).toEqual([0.44]);
    expect(peaksAt(ctx, 2.08)).toEqual([0.9]);
    expect(peaksAt(ctx, 3.08)).toEqual([0.9]);
  });

  it('plays the signs on notes: staccato short, tenuto joined, an accent and marcato stressed, a breath before a note', async () => {
    const { ctx, player, advance } = setup('time: 4/4\nS  {stacc}d :{ten}d :{accent}d :{marc}d |d :{breath}d :d .{stacc}d :d |', { time: '4/4' });
    await player.play();
    advance(9);
    // Each note: when it starts, how loud it rises to, and when it has faded (one beat a second).
    const notes = shapes(ctx).map((n) => ({ at: n.sets[0][1], peak: n.ramps[0][0], len: n.ramps[n.ramps.length - 1][1] - n.sets[0][1] }));
    const r = (x: number) => Math.round(x * 1000) / 1000;
    // The note before the breath ends a quarter beat early; the half-beat notes are half as long, the staccato one half again.
    const lengths = [0.5, 0.995, 0.95, 0.85, 0.75 * 0.95, 0.95, 0.475, 0.25, 0.95];
    notes.forEach((n, i) => expect(n.len).toBeCloseTo(lengths[i], 9));
    expect(notes.map((n) => r(n.peak))).toEqual([1, 1.05, 1.3, 1.45, 1, 1, 1, 1, 1]);
    expect(notes[7].at).toBeCloseTo(6.58, 9); // the half-beat note's staccato is its own
  });

  it('plays the directions’ touch: staccato short and marcato stressed until another says otherwise', async () => {
    const { ctx, player, advance } = setup('time: 2/4\nS  {staccato}d :d |{marcato}d :d |{ord.}d :d |', { time: '2/4' });
    await player.play();
    advance(7);
    const notes = shapes(ctx).map((n) => ({ peak: Math.round(n.ramps[0][0] * 100) / 100, len: Math.round((n.ramps[n.ramps.length - 1][1] - n.sets[0][1]) * 1000) / 1000 }));
    expect(notes).toEqual([
      { peak: 1, len: 0.5 },
      { peak: 1, len: 0.5 },
      { peak: 1.25, len: 0.85 },
      { peak: 1.25, len: 0.85 },
      { peak: 1, len: 0.95 },
      { peak: 1, len: 0.95 },
    ]);
  });

  it('waits on a pause and stops for a caesura, everyone together', async () => {
    const { ctx, player, advance } = setup('time: 4/4\nS  {pause}d :- :d :{caesura}d |\nA  d :- :d :d |', { time: '4/4' });
    await player.play();
    advance(8);
    // The pause holds beats 0–2 for four seconds; the caesura's ¾ of a beat comes before beat 3.
    const starts = startTimes(ctx);
    expect(starts).toHaveLength(3);
    [0.08, 4.08, 5.08 - 1 / 32 + 0.75].forEach((t, i) => expect(starts[i]).toBeCloseTo(t, 9));
    // The note before the caesura ends ahead of the silence.
    const third = shapes(ctx).filter((n) => Math.abs(n.sets[0][1] - 4.08) < 1e-6);
    expect(third.every((n) => n.ramps[n.ramps.length - 1][1] < 5.08)).toBe(true);
  });

  it('moves a held note on through a cresc.', async () => {
    // p, then a cresc. from beat 1 to the f at beat 4; the note on beat 1 is held to beat 3.
    const { ctx, player, advance } = setup('time: 2/4\nS  {p}d :{cresc}d |- :d |{f}d :- |', { time: '2/4' });
    await player.play();
    advance(5);
    const [held] = envelopes(ctx).filter((r) => Math.abs(r[0][1] - 1.13) < 1e-6);
    expect(held[0][0]).toBeCloseTo(0.44, 9);
    expect(held[1][0]).toBeCloseTo(0.44 + ((0.9 - 0.44) * 2) / 3, 9);
    expect(peaksAt(ctx, 4.08)).toEqual([0.9]);
  });

  it('goes faster at a tempo mark, with the time running on', async () => {
    const { ctx, player, advance, onBeat } = setup('time: 2/4\n{M. 60}\nS  d :d |{M. 120}d .d :d |d :d |', { time: '2/4' });
    expect(defaultTempo(parseSolfa('time: 2/4\n{M. 60}\nS  d :d |', { time: '2/4' }))).toBe(60);
    await player.play();
    advance(4);
    const times = startTimes(ctx);
    [0.08, 1.08, 2.08, 2.33, 2.58, 3.08, 3.58].forEach((t, i) => expect(times[i]).toBeCloseTo(t, 9));
    expect(onBeat.mock.calls.map((c) => c[0])).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('starts at the right speed part way through, and the person’s tempo scales the marks', async () => {
    const text = 'time: 2/4\n{M. 60}\nS  d :d |{M. 120}d :d |d :d |';
    const mid = setup(text, { time: '2/4' });
    await mid.player.play(2);
    mid.advance(1);
    expect(startTimes(mid.ctx).slice(0, 3).map((t) => round(t))).toEqual([0.08, 0.58, 1.08]);

    const faster = setup(text, { time: '2/4' });
    await faster.player.play();
    faster.advance(2.58); // beat 3, in the faster bar
    const before = faster.player.beatNow();
    expect(before).toBeCloseTo(3, 1);
    faster.player.setTempo(90); // half as fast again: 180 beats a minute here
    expect(faster.player.beatNow()).toBeCloseTo(before, 9);
    faster.advance(0.5);
    expect(faster.player.beatNow()).toBeCloseTo(before + 1.5, 1);
  });

  it('slows through a rit.', async () => {
    const { ctx, player, advance } = setup('time: 4/4\n{M. 60}\nS  {rit}d :d /d :d |d :d /d :d |d :d /d :d |', { time: '4/4' });
    await player.play();
    advance(14);
    const times = startTimes(ctx);
    expect(times).toHaveLength(12);
    const gaps = times.slice(1).map((t, i) => t - times[i]);
    // Each beat longer than the one before through the rit.'s 8 beats, then held at three quarters' speed.
    gaps.slice(1, 8).forEach((g, i) => expect(g).toBeGreaterThan(gaps[i]));
    expect(gaps[8]).toBeCloseTo(1 / 0.75, 9);
    // Beat 8 sounds after 32 ln(4/3) seconds.
    expect(times[8]).toBeCloseTo(0.08 + 32 * Math.log(4 / 3), 9);
  });

  it('goes round a loop at the starting tempo again', async () => {
    const { ctx, player, advance } = setup('time: 2/4\n{M. 60}\nS  d :d |{M. 120}d :d |', { time: '2/4' });
    player.setLoop(true);
    await player.play();
    advance(5);
    const times = startTimes(ctx);
    expect(times.length).toBeGreaterThanOrEqual(6);
    expect(times[5] - times[4]).toBeCloseTo(1, 9);
  });
});

describe('SongPlayer playing slurs', () => {
  it('shapes every note as before in a song with no slurs', async () => {
    const { ctx, player, song, advance } = setup();
    await player.play();
    advance(song.total + 1);
    // As the engine always has at one beat a second: up in 0.05 s, held, down over 0.1 s, stopping at 95% of the note.
    const expected = song.parts.flatMap((part) =>
      song.events[part].map((e) => {
        const t = 0.08 + e.start;
        const len = Math.max(0.08, e.dur * 0.95);
        return JSON.stringify([near([[0, t], [1, t + Math.max(0.06, len - 0.1)]]), near([[1, t + 0.05], [0, t + len]])]);
      }),
    );
    const got = shapes(ctx).map((s) => JSON.stringify([near(s.sets), near(s.ramps)]));
    expect(got.sort()).toEqual(expected.sort());
  });

  it('joins a slurred note to the note before, in its own part only', async () => {
    const { ctx, player, advance } = setup('time: 2/4\nS  (d :r) |m :- |\nA  d :r |m :- |', { time: '2/4' });
    await player.play();
    advance(5);
    const [d, dAlto, r, rAlto, m] = shapes(ctx);
    // The d sounds its whole beat, then fades out over LEGATO_S as the r comes in over the same time.
    expect(near(d.sets)).toEqual(near([[0, 0.08], [1, 1.08]]));
    expect(near(d.ramps)).toEqual(near([[1, 0.13], [0, 1.08 + LEGATO_S]]));
    expect(near(r.ramps)).toEqual(near([[1, 1.08 + LEGATO_S], [0, 1.08 + 0.95]]));
    // A gentler rise than an ordinary note's 0.05 s.
    expect(LEGATO_S).toBeGreaterThan(0.05);
    // The altos' notes, and the m after the slur, are as ever.
    expect(near(dAlto.ramps)).toEqual(near([[1, 0.13], [0, 0.08 + 0.95]]));
    expect(near(rAlto.ramps)).toEqual(near([[1, 1.13], [0, 1.08 + 0.95]]));
    expect(near(m.ramps)).toEqual(near([[1, 2.13], [0, 2.08 + 1.9]]));
  });

  it('keeps a rest under a slur', async () => {
    const { ctx, player, advance } = setup('time: 2/4\nS  (d :x |r) :m |', { time: '2/4' });
    await player.play();
    advance(4);
    const [d, r] = shapes(ctx);
    expect(near(d.ramps)).toEqual(near([[1, 0.13], [0, 0.08 + 0.95]]));
    expect(near(r.ramps)).toEqual(near([[1, 2.13], [0, 2.08 + 0.95]]));
  });

  it('joins a quick run with a shorter crossing, at most half a note', async () => {
    const { ctx, player, advance } = setup('time: 2/4\nS  (d,r.m,f) :s |d :- |', { time: '2/4' });
    player.setTempo(180); // a quarter beat is 1/12 s
    await player.play();
    advance(3);
    const quarter = 1 / 12;
    const [d, r, m, f, s] = shapes(ctx);
    expect(near(d.ramps)).toEqual(near([[1, 0.13], [0, 0.08 + quarter + quarter / 2]]));
    expect(near(r.ramps)).toEqual(near([[1, 0.08 + quarter + quarter / 2], [0, 0.08 + 2 * quarter + quarter / 2]]));
    expect(near(m.ramps)[0]).toEqual(near([[1, 0.08 + 2 * quarter + quarter / 2]])[0]);
    // The f, last under the slur, stops a touch early as usual before the s.
    expect(near(f.ramps)[1]).toEqual(near([[0, 0.08 + 3 * quarter + Math.max(0.08, quarter * 0.95)]])[0]);
    expect(near(s.ramps)[0]).toEqual(near([[1, 0.08 + 4 * quarter + 0.05]])[0]);
  });
});

describe('SongPlayer playing recorded instruments', () => {
  const asCtx = (ctx: FakeContext) => ctx as unknown as AudioContextLike;

  it('plays an accompaniment’s layers on their own recordings: the trumpet held, the timpani struck and ringing on', async () => {
    const sounds = recorded();
    // In D (doh D4, the Hallelujah's key): the trumpets' D5 for two beats, the timpani's A2 for one (a short stroke).
    const { ctx, player, song, advance } = setup('S  d :- |- :- |', { time: '2/4', key: 2 }, sounds);
    player.load(song, 2, {
      notes: [],
      layers: [
        { label: 'Trumpets', instrument: 'trumpet', notes: [[0, 2, 12]] },
        { label: 'Timpani', instrument: 'timpani', notes: [[1, 0.25, -17]] },
      ],
    });
    player.setTempo(60);
    await Promise.all([sounds.library.load(asCtx(ctx), 'trumpet'), sounds.library.load(asCtx(ctx), 'timpani')]);
    await player.play();
    advance(1.5);
    const trumpet = ctx.sources.find((s) => s.buffer!.file.startsWith('trumpet/'))!;
    const timpani = ctx.sources.find((s) => s.buffer!.file.startsWith('timpani/'))!;
    // D5 from the trumpet's own D5, looped while held; A2 from the drum tuned to B♭2, played a semitone lower.
    expect(trumpet.buffer!.file).toBe('trumpet/D5.m4a');
    expect(trumpet.loop).toBe(true);
    expect(trumpet.playbackRate.value).toBeCloseTo(2 ** ((noteFile('trumpet/D5.m4a').cents ?? 0) / 100 / 12), 9);
    expect(timpani.buffer!.file).toBe('timpani/Bb2.m4a');
    expect(timpani.loop).toBe(false);
    expect(timpani.playbackRate.value).toBeCloseTo(2 ** (-1 / 12), 9);
    // Struck on its beat, it rings on past its quarter beat, and the stroke of a roll (a quarter of a second) is lighter.
    expect(timpani.at).toBeCloseTo(1.08, 6);
    const env = timpani.to[0] as FakeGain;
    const fade = env.gain.ramps[env.gain.ramps.length - 1];
    expect(fade[1]).toBeGreaterThanOrEqual(1.08 + TIMPANI_RING_S);
    expect(env.gain.ramps[0][0]).toBeCloseTo(noteFile('timpani/Bb2.m4a').gain * (0.25 < 0.12 ? 0.5 : 1), 9);
    expect(ctx.started).toHaveLength(3); // only the sopranos' synth notes: none for the layers
  });

  it('plays each note from the nearest recording, at the speed for its pitch, into its part', async () => {
    const sounds = recorded();
    // In G: d is G4 (MIDI 67), r A4 (69), m B4 (71).
    const { ctx, player, advance } = setup('S  d :r |m :- |', { time: '2/4', key: 7 }, sounds);
    await sounds.library.load(asCtx(ctx), 'piano');
    player.setInstrument('piano');
    await player.play();
    advance(3);
    expect(ctx.started).toHaveLength(0); // no synth
    const [d, r, m] = ctx.sources;
    expect([d, r, m].map((s) => s.buffer!.file)).toEqual(['piano/Gb4.mp3', 'piano/A4.mp3', 'piano/C5.mp3']);
    expect(d.playbackRate.value).toBeCloseTo(2 ** (1 / 12), 9);
    expect(r.playbackRate.value).toBe(1);
    expect(m.playbackRate.value).toBeCloseTo(2 ** (-1 / 12), 9);
    // On time, from after the decoder's silence; a piano note isn't looped.
    expect([d.at, r.at, m.at].map((t) => Math.round(t * 1000) / 1000)).toEqual([0.08, 1.08, 2.08]);
    expect(d.offset).toBeCloseTo(DELAY, 6);
    expect(d.loop).toBe(false);
    // Up to the recording's own level in 5 ms (its attack is in the recording), then into the sopranos' gain.
    const env = d.to[0] as FakeGain;
    expect(env.gain.ramps[0][0]).toBeCloseTo(noteFile('piano/Gb4.mp3').gain, 9);
    expect(env.gain.ramps[0][1]).toBeCloseTo(0.08 + NOTE_SHAPES.piano.attack, 9);
    expect(env.to[0]).toBe(ctx.gains[1]);
    // It fades where the synth's would start to (0.95 s - 0.1 s in), over the piano's release.
    const fadeEnd = env.gain.ramps[env.gain.ramps.length - 1];
    expect(fadeEnd[0]).toBe(0);
    expect(fadeEnd[1]).toBeCloseTo(0.08 + 0.85 + NOTE_SHAPES.piano.release, 9);
    player.stop();
    expect(d.stops[d.stops.length - 1]).toBeUndefined(); // stopped at once
  });

  it('keeps the mix: a muted part’s recordings go into its silent gain', async () => {
    const sounds = recorded();
    const { ctx, player, advance } = setup('S  d :r |\nA  m1 :f1 |', { time: '2/4', key: 7 }, sounds);
    await sounds.library.load(asCtx(ctx), 'choir');
    player.setInstrument('choir');
    player.setMix({ muted: { A: true }, solo: null, mine: null, focus: false });
    await player.play();
    advance(1);
    const alto = ctx.sources.find((s) => s.at === 0.08 && (s.to[0] as FakeGain).to[0] === ctx.gains[2])!;
    expect(alto).toBeDefined();
    expect(ctx.gains[2].gain.value).toBe(0);
  });

  it('loops the strings, moved by the decoder’s delay, and plays the choir in tune', async () => {
    const sounds = recorded();
    const strings = setup('S  d :- |- :- |', { time: '2/4', key: 7 }, sounds);
    await sounds.library.load(asCtx(strings.ctx), 'strings');
    strings.player.setInstrument('strings');
    await strings.player.play();
    strings.advance(1);
    const [held] = strings.ctx.sources;
    // G4 is as near F4 as A4: the one above, played lower.
    expect(held.buffer!.file).toBe('strings/A4.mp3');
    expect(held.playbackRate.value).toBeCloseTo(2 ** (-2 / 12), 9);
    expect(held.loop).toBe(true);
    expect(held.loopStart).toBeCloseTo(noteFile('strings/A4.mp3').loopStart! + DELAY, 6);
    expect(held.loopEnd).toBeCloseTo(noteFile('strings/A4.mp3').loopEnd! + DELAY, 6);

    // The choir: the sopranos' G4 from the women's F♯4, the tenors' (sung an octave lower, G3) from the men's F♯3.
    const choir = setup('S  d :- |\nT  d :- |', { time: '2/4', key: 7 }, sounds);
    await sounds.library.load(asCtx(choir.ctx), 'choir');
    choir.player.setInstrument('choir');
    await choir.player.play();
    // Each part's first singer (the others come in a little later: see the hall's tests below).
    const [sung, tenor] = choir.ctx.sources.filter((x) => Math.abs(x.at - 0.08) < 1e-9);
    const gb4 = noteFile('choir/women/Gb4.mp3');
    const gb3 = noteFile('choir/men/Gb3.mp3');
    expect([sung.buffer!.file, tenor.buffer!.file]).toEqual(['choir/women/Gb4.mp3', 'choir/men/Gb3.mp3']);
    expect(sung.playbackRate.value).toBeCloseTo(2 ** ((67 - 66 + (gb4.cents ?? 0) / 100) / 12), 9);
    expect(tenor.playbackRate.value).toBeCloseTo(2 ** ((55 - 54 + (gb3.cents ?? 0) / 100) / 12), 9);
    expect(sung.loop && tenor.loop).toBe(true);
    expect(tenor.loopStart).toBeCloseTo(gb3.loopStart! + DELAY, 6);
    expect((tenor.to[0] as FakeGain).to[0]).toBe(choir.ctx.gains[2]); // into the tenors' gain

    // The old choir: one set for every part.
    const old = setup('S  d :- |\nT  d :- |', { time: '2/4', key: 7 }, sounds);
    await sounds.library.load(asCtx(old.ctx), 'choir-old');
    old.player.setInstrument('choir-old');
    await old.player.play();
    expect(old.ctx.sources.map((s) => s.buffer!.file)).toEqual(['choir-old/Gb4.mp3', 'choir-old/Gb3.mp3']);
  });

  it('waits for the recordings before the first note, so it isn’t the synth’s', async () => {
    // The owner, 2 December 2026: the first note sounded like another instrument, the second like the choir.
    const sounds = recorded();
    const { ctx, player, advance } = setup('S  d :d |d :d |d :d |', { time: '2/4', key: 7 }, sounds);
    player.setInstrument('piano');
    await player.play();
    expect(sounds.library.state('piano')).toBe('ready');
    advance(3);
    expect(ctx.started).toHaveLength(0);
    expect(ctx.sources.map((s) => Math.round(s.at * 1000) / 1000)).toEqual([0.08, 1.08, 2.08, 3.08]);
  });

  it('starts on the synth when the recordings take too long, and they take over as they arrive', async () => {
    let open!: () => void;
    const sounds = recorded(() => false, new Promise<void>((r) => (open = r)));
    const { ctx, player, advance } = setup('S  d :d |d :d |d :d |', { time: '2/4', key: 7 }, sounds);
    player.setInstrument('piano');
    const playing = player.play();
    await jest.advanceTimersByTimeAsync(READY_WAIT_S * 1000 - 100);
    expect(ctx.started).toHaveLength(0); // still waiting
    await jest.advanceTimersByTimeAsync(100);
    expect(await playing).toBe(true);
    expect(ctx.started).toHaveLength(3); // the first note, the synth's
    open();
    await sounds.library.load(asCtx(ctx), 'piano'); // the same download, now through
    advance(3);
    expect(ctx.started).toHaveLength(3);
    expect(ctx.sources.map((s) => Math.round(s.at * 1000) / 1000)).toEqual([1.08, 2.08, 3.08]); // (the audio clock waited too)
  });

  it('doesn’t start after all when stopped while waiting', async () => {
    let open!: () => void;
    const sounds = recorded(() => false, new Promise<void>((r) => (open = r)));
    const { ctx, player, advance } = setup('S  d :d |', { time: '2/4', key: 7 }, sounds);
    player.setInstrument('piano');
    const playing = player.play();
    player.stop();
    open();
    expect(await playing).toBe(false);
    advance(2);
    expect(ctx.started.length + ctx.sources.length).toBe(0);
  });

  it('carries on with the synth when the recordings can’t download', async () => {
    const sounds = recorded(() => true);
    const { ctx, player, advance, onBeat } = setup('S  d :d |d :d |', { time: '2/4', key: 7 }, sounds);
    player.setInstrument('strings');
    await player.play();
    await sounds.library.load(asCtx(ctx), 'strings');
    advance(3.1);
    expect(sounds.library.state('strings')).toBe('failed');
    expect(ctx.sources).toHaveLength(0);
    expect(pitchesAt(ctx, 3.08)).toEqual([392]);
    expect(onBeat.mock.calls.map((c) => c[0])).toEqual([0, 1, 2, 3]);
  });

  it('changes sound from the next note, and back to the synth', async () => {
    const sounds = recorded();
    const { ctx, player, advance } = setup('S  d :d |d :d |', { time: '2/4', key: 7 }, sounds);
    await sounds.library.load(asCtx(ctx), 'piano');
    await player.play();
    advance(1);
    player.setInstrument('piano');
    advance(1);
    player.setInstrument('synth');
    advance(2);
    expect(startTimes(ctx).map((t) => Math.round(t * 1000) / 1000)).toEqual([0.08, 1.08, 3.08]);
    expect(ctx.sources.map((s) => Math.round(s.at * 1000) / 1000)).toEqual([2.08]);
  });

  it('joins a slurred note on the strings from their held sound, with no fresh bow', async () => {
    const sounds = recorded();
    const { ctx, player, advance } = setup('S  (d :r) |m :- |', { time: '2/4', key: 7 }, sounds);
    await sounds.library.load(asCtx(ctx), 'strings');
    player.setInstrument('strings');
    await player.play();
    advance(3);
    const [d, r, m] = ctx.sources;
    const dEnv = (d.to[0] as FakeGain).gain;
    const rEnv = (r.to[0] as FakeGain).gain;
    // The d sounds its whole beat and fades out over LEGATO_S as the r fades in over the same time.
    expect(dEnv.ramps[dEnv.ramps.length - 1][1]).toBeCloseTo(1.08 + LEGATO_S, 9);
    expect(rEnv.ramps[0][1]).toBeCloseTo(1.08 + LEGATO_S, 9);
    // The r starts in the recording's held part; the d and the m from the start, bow and all.
    expect(r.offset).toBeCloseTo(r.loopStart, 9);
    expect(d.offset).toBeCloseTo(DELAY, 6);
    expect(m.offset).toBeCloseTo(DELAY, 6);
  });
});

describe('SongPlayer playing a stretch of the song', () => {
  // In G: d G4, r A4, m B4, f C5, s D5, l E5.
  const SIX = 'S  d :r |m :f |s :l |';
  const hz = (midi: number) => round(midiToHz(midi));
  /** The note started at each time, as a pitch. */
  const tune = (ctx: FakeContext) => startTimes(ctx).map((t) => [Math.round(t * 1000) / 1000, pitchesAt(ctx, t)[0]]);
  const beats = (onBeat: { mock: { calls: number[][] } }) => onBeat.mock.calls.map((c) => c[0]);

  it('stops at `until`, with nothing from it played, and it isn’t a play-through', async () => {
    const { ctx, player, advance, onBeat, onFinish, onStop, onEnd } = setup(SIX, { time: '2/4', key: 7 });
    await player.play(2, { until: 4 });
    advance(2.05);
    expect(player.playing).toBe(true);
    advance(0.05); // beat 4 is reached at 2.08 s
    expect(player.playing).toBe(false);
    expect(tune(ctx)).toEqual([
      [0.08, hz(71)],
      [1.08, hz(72)],
    ]);
    expect(beats(onBeat)).toEqual([2, 3, -1]);
    expect(onFinish).not.toHaveBeenCalled();
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(player.counting).toBe(false);
  });

  it('stops a note held over the stretch’s end there, and doesn’t join a slur over it', async () => {
    const held = setup('S  d :- |- :- |', { time: '2/4', key: 7 });
    await held.player.play(0, { until: 1 });
    held.advance(2);
    const [note] = shapes(held.ctx);
    expect(note.ramps[note.ramps.length - 1][1]).toBeCloseTo(0.08 + 0.95, 9);

    const slur = setup('S  (d :r) |m :- |', { time: '2/4', key: 7 });
    await slur.player.play(0, { until: 1 });
    slur.advance(2);
    expect(shapes(slur.ctx)).toHaveLength(1);
    const [d] = shapes(slur.ctx);
    expect(d.ramps[d.ramps.length - 1][1]).toBeCloseTo(0.08 + 0.95, 9);
  });

  it('goes round a stretch with no gap, scheduling the notes across the join ahead of time', async () => {
    const { ctx, player, advance, onBeat, onFinish, onEnd } = setup(SIX, { time: '2/4', key: 7 });
    await player.play(2, { loop: { from: 2, to: 4 } });
    advance(5.5);
    expect(player.playing).toBe(true);
    expect(tune(ctx)).toEqual([
      [0.08, hz(71)],
      [1.08, hz(72)],
      [2.08, hz(71)],
      [3.08, hz(72)],
      [4.08, hz(71)],
      [5.08, hz(72)],
    ]);
    // Exactly a beat apart across each join, and each first note of a time round was scheduled before it sounds.
    startTimes(ctx).forEach((t, i) => expect(t).toBeCloseTo(0.08 + i, 9));
    for (const at of [2.08, 4.08]) expect(ctx.started.find((n) => Math.abs(n.at - at) < 1e-9)!.now).toBeLessThan(at);
    expect(beats(onBeat)).toEqual([2, 3, 2, 3, 2, 3]);
    expect(onFinish).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
    player.stop();
    expect(beats(onBeat).at(-1)).toBe(-1);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('goes round a stretch with a tempo mark in it at the tempo of each part of it', async () => {
    // Beat 1 at 60, beat 2 at 120: each time round takes 1.5 s, and starts again at 60.
    const { ctx, player, advance } = setup('time: 2/4\n{M. 60}\nS  d :r |{M. 120}m :f |', { time: '2/4', key: 7 });
    await player.play(1, { loop: { from: 1, to: 3 } });
    advance(4.3);
    expect(tune(ctx)).toEqual([
      [0.08, hz(69)],
      [1.08, hz(71)],
      [1.58, hz(69)],
      [2.58, hz(71)],
      [3.08, hz(69)],
      [4.08, hz(71)],
    ]);
  });

  it('plays from a bar after a tempo mark at the tempo there, and to the end isn’t practice', async () => {
    const { ctx, player, advance, onFinish, onEnd } = setup('time: 2/4\n{M. 60}\nS  d :r |{M. 120}m :f |s :l |', { time: '2/4', key: 7 });
    await player.play(3, { counts: false });
    advance(2);
    expect(tune(ctx)).toEqual([
      [0.08, hz(72)],
      [0.58, hz(74)],
      [1.08, hz(76)],
    ]);
    expect(player.playing).toBe(false);
    expect(onFinish).not.toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('counts a whole-song loop started part way from its first whole time round', async () => {
    const { player, advance, onFinish } = setup('S  d :r /m :f |', { time: '4/4', key: 7 });
    player.setLoop(true);
    await player.play(2, { counts: false });
    advance(2.2); // to the end from beat 2: not counted
    expect(onFinish).not.toHaveBeenCalled();
    advance(4.1); // the whole song once round
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('carries on inside a stretch after a pause, and goes round it again', async () => {
    const { ctx, player, advance, onBeat } = setup(SIX, { time: '2/4', key: 7 });
    const stretch = { loop: { from: 2, to: 4 } };
    await player.play(2, stretch);
    advance(3.5); // into beat 3 the second time round
    // As the hook pauses: the beat sounding now, then stop.
    const at = Math.floor(player.beatNow());
    expect(at).toBe(3);
    player.stop();
    const before = ctx.started.length;
    ctx.currentTime = 10;
    await player.play(at, stretch);
    advance(2.8);
    const after = startTimes({ ...ctx, started: ctx.started.slice(before) } as FakeContext);
    expect(after.map((t) => Math.round(t * 1000) / 1000)).toEqual([10.08, 11.08, 12.08]);
    expect(pitchesAt(ctx, 10.08)).toEqual([hz(72)]); // f, where it was paused
    expect(pitchesAt(ctx, 11.08)).toEqual([hz(71)]); // round again to m
    expect(beats(onBeat).slice(-3)).toEqual([3, 2, 3]);
  });

  it('starts a stretch at its own start when asked to carry on outside it', async () => {
    const { ctx, player, advance } = setup(SIX, { time: '2/4', key: 7 });
    await player.play(0, { loop: { from: 4, to: 6 } });
    advance(1);
    expect(tune(ctx)[0]).toEqual([0.08, hz(74)]);
  });
});

describe('SongPlayer following repeats and jumps', () => {
  // In G: d G4, r A4, m B4, f C5, s D5, l E5. Played as d r m f s l, then d r m f (D.C. al Fine).
  const DC = 'S  d :r |m :f {Fine} |s :l {D.C. al Fine} |';
  const hz = (midi: number) => round(midiToHz(midi));
  const tune = (ctx: FakeContext, from = 0) =>
    startTimes({ ...ctx, started: ctx.started.slice(from) } as FakeContext).map((t) => [Math.round(t * 1000) / 1000, pitchesAt(ctx, t)[0]]);
  const beats = (onBeat: { mock: { calls: number[][] } }) => onBeat.mock.calls.map((c) => c[0]);
  const D = hz(67);
  const R = hz(69);
  const M = hz(71);
  const F = hz(72);
  const S = hz(74);
  const L = hz(76);

  it('plays the song in its order of play with no gap at the jump, reports the written beats, and counts once at Fine', async () => {
    const { ctx, player, advance, onBeat, onFinish } = setup(DC, { time: '2/4', key: 7 });
    await player.play();
    advance(10.5);
    expect(tune(ctx)).toEqual([
      [0.08, D],
      [1.08, R],
      [2.08, M],
      [3.08, F],
      [4.08, S],
      [5.08, L],
      [6.08, D],
      [7.08, R],
      [8.08, M],
      [9.08, F],
    ]);
    // The note after the jump was scheduled before it sounds.
    expect(ctx.started.find((n) => Math.abs(n.at - 6.08) < 1e-9)!.now).toBeLessThan(6.08);
    expect(beats(onBeat)).toEqual([0, 1, 2, 3, 4, 5, 0, 1, 2, 3, -1]);
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(player.playing).toBe(false);
  });

  it('goes round a repeat and its endings: the first ending once, then the second', async () => {
    const { ctx, player, advance, onFinish } = setup('S  {|:}d :r |{1.}m :f {:|} |{2.}s :l |', { time: '2/4', key: 7 });
    await player.play();
    advance(8.5);
    expect(tune(ctx).map(([, p]) => p)).toEqual([D, R, M, F, D, R, S, L]);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('plays from a bar following the jumps from there', async () => {
    const { ctx, player, advance, onFinish, onEnd } = setup(DC, { time: '2/4', key: 7 });
    await player.play(4, { counts: false });
    advance(7);
    expect(tune(ctx).map(([, p]) => p)).toEqual([S, L, D, R, M, F]);
    expect(onFinish).not.toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('plays a bar, or loops one, as written: no repeats or jumps', async () => {
    const once = setup('S  d :r {:|} |m :f {D.C.} |', { time: '2/4', key: 7 });
    await once.player.play(0, { until: 4 });
    once.advance(5);
    expect(tune(once.ctx).map(([, p]) => p)).toEqual([D, R, M, F]);

    const looped = setup('S  d :r |m :f {D.C.} |', { time: '2/4', key: 7 });
    await looped.player.play(2, { loop: { from: 2, to: 4 } });
    looped.advance(4.5);
    expect(tune(looped.ctx).map(([, p]) => p)).toEqual([M, F, M, F, M]);
  });

  it('carries on after a pause where it was in the order of play, not taking the jump again', async () => {
    const { ctx, player, advance, onBeat, onFinish } = setup(DC, { time: '2/4', key: 7 });
    await player.play();
    advance(7.5); // beat 1 again, after the D.C.
    const place = player.place()!;
    expect([Math.floor(place.beat), place.index]).toEqual([1, 1]);
    player.stop();
    const before = ctx.started.length;
    ctx.currentTime = 20;
    await player.play(1, { resume: place });
    advance(3.5);
    expect(tune(ctx, before)).toEqual([
      [20.08, R],
      [21.08, M],
      [22.08, F],
    ]);
    expect(beats(onBeat).slice(-4)).toEqual([1, 2, 3, -1]);
    expect(onFinish).toHaveBeenCalledTimes(1);

    // The song changed since (edited while paused): it plays on from the beat, as a new play would.
    const edited = setup(DC, { time: '2/4', key: 7 });
    edited.player.load(parseSolfa(DC, { time: '2/4' }), 7);
    edited.player.setTempo(60);
    await edited.player.play(4, { resume: place });
    edited.advance(7);
    expect(tune(edited.ctx).map(([, p]) => p)).toEqual([S, L, D, R, M, F]);
  });

  it('plays the dynamics and the tempo by the written beat on every pass', async () => {
    const loud = setup('S  {p}d :r |{f}m :f {D.C.} |', { time: '2/4', key: 7 });
    await loud.player.play();
    loud.advance(8.5);
    expect([0.08, 2.08, 4.08, 6.08].map((t) => peaksAt(loud.ctx, t)[0])).toEqual([0.44, 0.9, 0.44, 0.9]);

    // Beats 0 and 1 at 60, beats 2 and 3 at 120; back at the start, 60 again.
    const paced = setup('time: 2/4\n{M. 60}\nS  d :r |{M. 120}m :f {D.C.} |', { time: '2/4', key: 7 });
    await paced.player.play();
    paced.advance(6.5);
    expect(tune(paced.ctx)).toEqual([
      [0.08, D],
      [1.08, R],
      [2.08, M],
      [2.58, F],
      [3.08, D],
      [4.08, R],
      [5.08, M],
      [5.58, F],
    ]);
  });

  it('keeps time when the tempo changes after a jump', async () => {
    const { ctx, player, advance } = setup(DC, { time: '2/4', key: 7 });
    await player.play();
    advance(6.5); // beat 0 of the pass after the D.C.
    player.setTempo(120);
    advance(2);
    const times = startTimes(ctx).filter((t) => t > 6.1);
    expect(times).toHaveLength(3);
    times.forEach((t, i) => expect(t).toBeCloseTo(6.08 + 0.42 + 0.29 + 0.5 * i, 1));
    expect(pitchesAt(ctx, times[0])).toEqual([R]);
  });

  it('says how far it has got through the song as played, never going back at the jump', async () => {
    const { player, advance } = setup(DC, { time: '2/4', key: 7 });
    await player.play();
    const seen: number[] = [];
    for (let i = 0; i < 10; i++) {
      advance(1);
      seen.push(player.done());
    }
    // Ten beats in all, the first heard 0.08 s in: a tenth more each second, through the jump back at beat 6.
    seen.forEach((d, i) => expect(d).toBeCloseTo((i + 0.92) / 10, 3));
  });

  it('goes round the whole song again, in its order of play, when looping', async () => {
    const { ctx, player, advance, onFinish } = setup(DC, { time: '2/4', key: 7 });
    player.setLoop(true);
    await player.play();
    advance(10.8);
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(player.playing).toBe(true);
    expect(tune(ctx).at(-1)?.[1]).toBe(D);
  });
});

describe('partLevel', () => {
  const mix = (m: Partial<MixSettings>): MixSettings => ({ muted: {}, solo: null, mine: null, focus: false, ...m });

  it('solo beats mute; focus softens the other parts', () => {
    expect(partLevel('S', mix({ solo: 'T' }))).toBe(0);
    expect(partLevel('T', mix({ solo: 'T', muted: { T: true } }))).toBe(1);
    expect(partLevel('S', mix({ muted: { S: true } }))).toBe(0);
    expect(partLevel('S', mix({ focus: true, mine: 'A' }))).toBe(FOCUS_LEVEL);
    expect(partLevel('A', mix({ focus: true, mine: 'A' }))).toBe(1);
  });
});

describe('defaultTempo', () => {
  it('uses the song’s tempo, else 96 in 3/4 and 84 otherwise', () => {
    expect(defaultTempo(parseSolfa('tempo: 72\nS  d :r /m :f |', { time: '4/4' }))).toBe(72);
    expect(defaultTempo(parseSolfa('tempo: 72\nS  {Andante}d :r /m :f |', { time: '4/4' }))).toBe(72);
    expect(defaultTempo(parseSolfa('S  {Andante}d :r /m :f |', { time: '4/4' }))).toBe(76);
    expect(defaultTempo(parseSolfa('S  d :r /m :f |{Andante}s :- /- :- |', { time: '4/4' }))).toBe(84);
    expect(defaultTempo(parseSolfa('S  d :r :m |', { time: '3/4' }))).toBe(96);
    expect(defaultTempo(parseSolfa('S  d :r /m :f |', { time: '4/4' }))).toBe(84);
  });
});

describe('a song that opens with silence', () => {
  // And Can It Be (2 December 2026): bars of rests, the piano's lead-in on the fourth beat of the first.
  const text = 'S  x : : : | x : : :d | r :- :- :- |';
  it('starts a play from the start at the first note heard, not through the silence before it', async () => {
    const { ctx, player, onBeat, advance } = setup(text, { time: '4/4', key: 7 });
    await player.play();
    advance(0.2);
    expect(startTimes(ctx)[0]).toBeCloseTo(0.08, 9);
    expect(onBeat.mock.calls[0][0]).toBe(7);
    player.stop();
  });
  it('counts the accompaniment’s lead-in while it plays, and not while it’s off', async () => {
    const on = setup(text, { time: '4/4', key: 7 });
    on.player.load(on.song, 7, { notes: [[3, 1, 0]] });
    await on.player.play();
    on.advance(0.2);
    expect(on.onBeat.mock.calls[0][0]).toBe(3);
    on.player.stop();
    const off = setup(text, { time: '4/4', key: 7 });
    off.player.load(off.song, 7, { notes: [[3, 1, 0]] });
    off.player.setAccompaniment({ on: false, instrument: 'piano', level: 1 });
    await off.player.play();
    off.advance(0.2);
    expect(off.onBeat.mock.calls[0][0]).toBe(7);
    off.player.stop();
  });
  it('plays a bar picked from its start as written', async () => {
    const { player, onBeat, advance } = setup(text, { time: '4/4', key: 7 });
    await player.play(0, { until: 8 });
    advance(0.2);
    expect(onBeat.mock.calls[0][0]).toBe(0);
    player.stop();
  });
});

describe('the hall, and the choir’s parts sung by several', () => {
  const asCtx = (ctx: FakeContext) => ctx as unknown as AudioContextLike;
  const energy = (x: Float32Array, from = 0, to = x.length) => {
    let e = 0;
    for (let i = from; i < to; i++) e += x[i] * x[i];
    return e;
  };

  it('makes a room’s answer: a gap, then echoes dying away, wide, and as loud as what goes in', () => {
    const rate = 8000;
    const [left, right] = hallImpulse(rate);
    expect(left).toHaveLength(HALL_S * rate);
    expect(hallImpulse(rate)[0]).toEqual(left); // the same every time
    const gap = Math.round(HALL_GAP_S * rate);
    expect(left.slice(0, gap).every((v) => v === 0)).toBe(true);
    expect(left[gap + 200]).not.toBe(0);
    expect(energy(left)).toBeCloseTo(1, 6);
    expect(energy(right)).toBeCloseTo(1, 6);
    // Down 60 dB (a millionth of the energy) by HALL_RT60: the first fifth of a second against the last.
    expect(energy(left, 0, rate / 5) / energy(left, left.length - rate / 5)).toBeGreaterThan(1e5);
    expect(HALL_RT60).toBeLessThan(HALL_S);
    // The two sides are different echoes.
    expect(Array.from(left.slice(gap, gap + 40))).not.toEqual(Array.from(right.slice(gap, gap + 40)));
  });

  it('plays every part into the hall as well as the master: the choir more than the synth, the organ by its own', async () => {
    const { ctx, player } = setup('S  d :r |\nA  m1 :f1 |', { time: '2/4', key: 7 }, undefined, () => new FakeRoomContext());
    const room = ctx as FakeRoomContext;
    player.load(parseSolfa('S  d :r |\nA  m1 :f1 |', { time: '2/4' }), 7, { notes: [[0, 2, 0]] });
    player.setAccompaniment({ on: true, instrument: 'organ', level: 1 });
    await player.play();
    expect(room.convolvers).toHaveLength(1);
    const [hall] = room.convolvers;
    const master = ctx.gains[0];
    expect(hall.to).toEqual([master]);
    expect(hall.normalize).toBe(false); // already as loud as what goes in
    expect(hall.buffer!.getChannelData(0)).toEqual(hallImpulse(8000)[0]);
    // Each part: into the master, and through its own send into the hall.
    const parts = ctx.gains.filter((g) => g.to[0] === master && g.to.length === 2);
    expect(parts).toHaveLength(3); // sopranos, altos, the accompaniment
    const sends = parts.map((g) => g.to[1] as FakeGain);
    expect(sends.every((x) => x.to[0] === hall)).toBe(true);
    expect(sends.map((x) => x.gain.value).sort()).toEqual([HALL_SEND.synth, HALL_SEND.synth, HALL_SEND.organ].sort());
    player.setInstrument('choir');
    expect(sends.map((x) => x.gain.value).sort()).toEqual([HALL_SEND.choir, HALL_SEND.choir, HALL_SEND.organ].sort());
    player.stop();
  });

  it('is heard dry, as before, where the phone’s audio has no hall', async () => {
    const { ctx, player } = setup('S  d :r |', { time: '2/4', key: 7 });
    await player.play();
    const master = ctx.gains[0];
    expect(ctx.gains.filter((g) => g.to[0] === master).every((g) => g.to.length === 1)).toBe(true);
    player.stop();
  });

  it('sings each choir note with three singers, a little out of tune, late and to the sides; a solo with one', async () => {
    const sounds = recorded();
    const { ctx, player } = setup('S  d :- |\nSoloT  d :- |', { time: '2/4', key: 7 }, sounds, () => new FakeRoomContext());
    const room = ctx as FakeRoomContext;
    await sounds.library.load(asCtx(ctx), 'choir');
    player.setInstrument('choir');
    await player.play();
    const gb4 = noteFile('choir/women/Gb4.mp3');
    const sopranos = ctx.sources.filter((x) => x.buffer!.file === 'choir/women/Gb4.mp3');
    const solo = ctx.sources.filter((x) => x.buffer!.file.startsWith('choir/men/'));
    expect(sopranos).toHaveLength(ENSEMBLE.length);
    expect(solo).toHaveLength(1);
    const base = 67 - 66 + (gb4.cents ?? 0) / 100;
    sopranos.forEach((x, i) => {
      const singer = ENSEMBLE[i];
      expect(x.playbackRate.value).toBeCloseTo(2 ** ((base + singer.cents / 100) / 12), 9);
      expect(x.at).toBeCloseTo(0.08 + singer.late, 9);
      expect(x.offset).toBeCloseTo(DELAY + singer.into, 9);
      expect(x.loop).toBe(true);
      // Each about as loud as 1/√3 of one, fading in (the later ones over at least 60 ms, so they don't click).
      const env = x.to[0] as FakeGain;
      expect(env.gain.ramps[0][0]).toBeCloseTo(gb4.gain * ENSEMBLE_LEVEL, 9);
      expect(env.gain.ramps[0][1] - x.at).toBeCloseTo(singer.late ? 0.06 : NOTE_SHAPES.choir.attack, 9);
    });
    // The first stands in the middle, the others left and right, all into the sopranos' gain.
    expect(room.panners.map((x) => x.pan.value)).toEqual(ENSEMBLE.filter((x) => x.pan).map((x) => x.pan));
    const sopranosGain = (sopranos[0].to[0] as FakeGain).to[0];
    expect(room.panners.every((x) => x.to[0] === sopranosGain)).toBe(true);
    // The solo: one voice, in the middle, at its full level.
    expect((solo[0].to[0] as FakeGain).gain.ramps[0][0]).toBeCloseTo(noteFile(solo[0].buffer!.file).gain, 9);
    player.stop();
  });

  it('keeps the old choir (already a choir’s recording) and the other sounds to one each', async () => {
    const sounds = recorded();
    for (const name of ['choir-old', 'strings', 'piano'] as const) {
      const { ctx, player } = setup('S  d :- |', { time: '2/4', key: 7 }, sounds, () => new FakeRoomContext());
      await sounds.library.load(asCtx(ctx), name);
      player.setInstrument(name);
      await player.play();
      expect(ctx.sources).toHaveLength(1);
      expect((ctx as FakeRoomContext).panners).toHaveLength(0);
      player.stop();
    }
  });
});

describe('SongPlayer singing the sol-fa names', () => {
  const asCtx = (ctx: FakeContext) => ctx as unknown as AudioContextLike;
  type Name = { syllable: string; voice: string; midi: number; file: string; at: number; cents?: number; vowel: number; loopStart: number; loopEnd: number };
  const { notes: names } = JSON.parse(readFileSync(join(SOUNDS, 'solfa/names.json'), 'utf8')) as { notes: Name[] };
  /** The recording a note should be sung with: its name and voice's nearest (of two as near, the one above). */
  const expected = (voice: string, syllable: string, midi: number) =>
    names
      .filter((n) => n.voice === voice && n.syllable === syllable)
      .sort((a, b) => Math.abs(a.midi - midi) - Math.abs(b.midi - midi) || b.midi - a.midi)[0];
  /** public/sounds from disk, each file's bytes its own name, so the copy the voice decodes is known by them. */
  function solfaSounds() {
    const library = new SoundLibrary('/sounds/', async (url: string) => {
      const file = url.replace(/^\/sounds\//, '').replace(/\?.*$/, '');
      return {
        ok: true,
        status: 200,
        json: async () => JSON.parse(readFileSync(join(SOUNDS, file), 'utf8')) as unknown,
        arrayBuffer: async () => new TextEncoder().encode(file).buffer as ArrayBuffer,
      };
    });
    const decode = async (b: ArrayBuffer) => {
      const file = new TextDecoder().decode(b);
      const x = new Float32Array(file.startsWith('click-') ? 48000 : 48000 * 20);
      if (file.startsWith('click-')) x[Math.round((CLICK_AT + DELAY) * 48000)] = 0.6;
      return { file, sampleRate: 48000, duration: x.length / 48000, getChannelData: () => x };
    };
    return { library, decode } as unknown as ReturnType<typeof recorded>;
  }

  it('sings each note to its name, the sopranos’ own voice for the sopranos and men for the tenors, from its place in its file', async () => {
    const sounds = solfaSounds();
    // In G: the sopranos' d r (G4 A4), the tenors' m (written B4, sung B3) under a slur into f.
    const { ctx, player, advance } = setup('S  d :r |\nT  (m :f) |', { time: '2/4', key: 7 }, sounds);
    await sounds.library.load(asCtx(ctx), 'solfa');
    player.setInstrument('solfa');
    await player.play();
    advance(2.5);
    const sung = ctx.sources.map((x) => ({ file: (x.buffer as unknown as { file: string }).file, at: x.at, offset: x.offset, rate: x.playbackRate.value }));
    // Beat 0 sounds after the start's delay and room for the first name's consonant.
    const t0 = 0.08 + NAME_LEAD_S;
    const check = (voice: string, syllable: string, midi: number, beat: number) => {
      const n = expected(voice, syllable, midi);
      const rate = 2 ** ((midi - n.midi + (n.cents ?? 0) / 100) / 12);
      // Its consonant before the beat, its vowel on it.
      const at = t0 + beat - n.vowel / rate;
      const s = sung.find((x) => Math.abs(x.at - at) < 1e-6 && x.file === n.file && Math.abs(x.offset - (n.at + DELAY)) < 1e-6);
      expect(s).toBeDefined();
      expect(s!.rate).toBeCloseTo(rate, 9);
      return n;
    };
    // Soh's s comes before the beat (consonants were measured on the recordings: up to 0.1 s).
    expect(check('soprano', 'd', 67, 0).vowel).toBeGreaterThan(0);
    check('soprano', 'r', 69, 1);
    check('men', 'm', 59, 0);
    // Slurred, f still starts on its own consonant (from its start in its file, not from its held vowel).
    check('men', 'f', 60, 1);
    // One singer a part, not three.
    expect(sung.filter((x) => x.at < t0 + 0.5)).toHaveLength(2);
  });

  it('sings each name on into the next with no gap, and fades the last before the rest', async () => {
    const sounds = solfaSounds();
    // In C at one beat a second: d then s (G4), a beat each, then a beat's rest.
    const { ctx, player, advance } = setup('S  d :s | :  |', { time: '2/4', key: 0 }, sounds);
    await sounds.library.load(asCtx(ctx), 'solfa');
    player.setInstrument('solfa');
    await player.play();
    advance(3.5);
    const t0 = 0.08 + NAME_LEAD_S;
    const [d, s] = ctx.sources;
    const soh = expected('soprano', 's', 67);
    // Soh's consonant starts its own length before its beat (as recorded, played at its pitch: the soprano's nearest
    // recording is F sharp 4's, played a semitone up, so its consonant is that much shorter).
    expect(s.at).toBeCloseTo(t0 + 1 - soh.vowel / 2 ** ((67 - soh.midi + (soh.cents ?? 0) / 100) / 12), 9);
    expect(soh.vowel).toBeGreaterThan(0.05);
    // Doh sounds at full to soh's beat, then fades over NAME_XFADE_S while soh comes in.
    const dEnv = (d.to[0] as FakeGain).gain;
    expect(dEnv.sets.at(-1)![1]).toBeCloseTo(t0 + 1, 9);
    expect(dEnv.ramps.at(-1)).toEqual([0, expect.closeTo(t0 + 1 + NAME_XFADE_S, 9)]);
    // Soh, before the rest, fades out by its own end.
    const sEnv = (s.to[0] as FakeGain).gain;
    expect(sEnv.sets.at(-1)![1]).toBeCloseTo(t0 + 2 - NAME_FADE_S, 9);
    expect(sEnv.ramps.at(-1)).toEqual([0, expect.closeTo(t0 + 2, 9)]);
  });
});

describe('SongPlayer singing the words', () => {
  // A song sung with its words (src/audio/sung-words.ts): each note plays its stretch of its part's recording.
  const recording = (file: string) => ({ file, sampleRate: 24000, duration: 30, getChannelData: () => new Float32Array(1) });
  const WORDS = { tempo: 60, leadIn: 0.3, delay: 0.03, parts: { S: recording('S-sung') } };
  /** Where a beat is in the recording: after the decoder's silence and the lead-in, at the tempo it was sung at. */
  const inRecording = (beat: number) => WORDS.delay + WORDS.leadIn + beat;
  const sungFrom = (ctx: FakeContext) => ctx.sources.filter((x) => x.buffer?.file === 'S-sung');
  /** When beat 0 sounds: after the start's delay and room for the first note's lead-in. */
  const t0 = 0.08 + WORDS_PRE_S;

  it('plays each note’s stretch of the recording, notes in a row straight on, a note after a rest early for its breath', async () => {
    // d r m (held two beats), a beat's rest, then s: at one beat a second, the play's beat 0 sounds at t0 (room made
    // before it for the first note's breath and consonants).
    const { ctx, player, advance } = setup('S  d :r |m :- | :s |\nA  d :d |d :- | :d |', { time: '2/4', key: 0 });
    player.setSungWords(WORDS);
    await player.play();
    advance(7);
    const sung = sungFrom(ctx);
    expect(sung).toHaveLength(4);
    // Each note's beat sounds as its place in the recording comes round: position(t) = offset + (t - start).
    const at = (k: number, beat: number) => sung[k].offset + (t0 + beat - sung[k].at);
    [0, 1, 2, 5].forEach((beat, k) => expect(at(k, beat)).toBeCloseTo(inRecording(beat), 9));
    // The first note with its lead-in (breath and consonants), the next two straight on.
    expect(sung[0].at).toBeCloseTo(t0 - WORDS_PRE_S, 9);
    expect(sung[1].at).toBeCloseTo(t0 + 1, 9);
    expect(sung[2].at).toBeCloseTo(t0 + 2, 9);
    // Each joined note stops just after the next starts (the crossfade), the one before the rest rings on into it.
    expect(sung[0].stops[0]).toBeCloseTo(t0 + 1 + WORDS_XFADE_S + 0.01, 9);
    expect(sung[2].stops[0]).toBeCloseTo(t0 + 4 + WORDS_POST_S + 0.01, 9);
    // After the rest: early, for its consonants and breath (scheduled far enough ahead for it).
    expect(sung[3].at).toBeCloseTo(t0 + 5 - WORDS_PRE_S, 9);
    // The alto has no recording: it plays the sound chosen.
    expect(ctx.started.length).toBeGreaterThan(0);
  });

  it('plays the sound chosen once the tempo or the key is moved off the recording’s, and in a later verse', async () => {
    const { ctx, player, advance } = setup('S  d :r |m :- |', { time: '2/4', key: 0 });
    player.setSungWords(WORDS);
    player.setTempo(64);
    expect(player.wordsHeard).toBe(false);
    await player.play();
    advance(4);
    expect(sungFrom(ctx)).toHaveLength(0);
    player.stop();
    player.setTempo(60);
    player.setTranspose(2);
    await player.play();
    advance(4);
    expect(sungFrom(ctx)).toHaveLength(0);
    player.stop();
    player.setTranspose(0);
    expect(player.wordsHeard).toBe(true);
    // Two verses: the words in the first only.
    player.setPerformance({ intro: null, interlude: null, verses: 2 });
    await player.play();
    advance(10);
    expect(sungFrom(ctx)).toHaveLength(3);
  });

  it('starts a play from a bar with its first note’s consonant, faded in', async () => {
    const { ctx, player, advance } = setup('S  d :r |m :- |', { time: '2/4', key: 0 });
    player.setSungWords(WORDS);
    await player.play(1);
    advance(3);
    const [first] = sungFrom(ctx);
    expect(first.at).toBeCloseTo(t0 - WORDS_PICKUP_S, 9);
    expect(first.offset + (t0 - first.at)).toBeCloseTo(inRecording(1), 9);
  });
});
