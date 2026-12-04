import { describe, expect, it } from '@jest/globals';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import {
  CLICK_AT,
  decoderDelay,
  INSTRUMENTS,
  isInstrument,
  LAYER_SOUND_BYTES,
  MANIFEST_VERSION,
  nearestSample,
  partVoice,
  sampleFor,
  sizeText,
  SoundLibrary,
  SOUNDS_VERSION,
  type LoadedInstrument,
  type Sample,
} from '../instruments';
import type { AudioBufferLike, AudioContextLike } from '../types';

const SOUNDS = join(__dirname, '../../../public/sounds');
type Note = { midi: number; voice?: string; file: string; bytes: number; seconds: number; gain: number; cents?: number; loopStart?: number; loopEnd?: number };
const manifest = JSON.parse(readFileSync(join(SOUNDS, 'manifest.json'), 'utf8')) as Record<string, { sampleRate: number; click: string; notes: Note[]; names?: string; totalBytes: number }>;

/** A decoded buffer: `x` as its samples, or silence `seconds` long. */
const buffer = (file: string, opts: { x?: Float32Array; seconds?: number } = {}) =>
  ({ file, sampleRate: 48000, duration: opts.seconds ?? 1, getChannelData: () => opts.x ?? new Float32Array(0) }) as AudioBufferLike & { file: string };
/** What the click decodes to on a phone whose decoder adds `delay` seconds of silence first. */
function click(delay: number) {
  const x = new Float32Array(48000);
  x[Math.round((CLICK_AT + delay) * 48000)] = 0.6;
  x[Math.round((CLICK_AT + delay) * 48000) + 1] = 0.3;
  return x;
}

/** public/sounds served from disk, decoded by a fake decoder: every URL fetched is kept. */
function fakeSounds(opts: { delay?: number; fail?: (url: string) => boolean } = {}) {
  const fetched: string[] = [];
  const bytes = new Map<ArrayBuffer, string>();
  const fetcher = async (url: string) => {
    fetched.push(url);
    const file = url.replace(/^\/sounds\//, '').replace(/\?.*$/, '');
    const ok = !opts.fail?.(url);
    return {
      ok,
      status: ok ? 200 : 404,
      json: async () => JSON.parse(readFileSync(join(SOUNDS, file), 'utf8')) as unknown,
      arrayBuffer: async () => {
        const b = new ArrayBuffer(8);
        bytes.set(b, file);
        return b;
      },
    };
  };
  const ctx = {
    createBufferSource: () => ({}),
    decodeAudioData: async (b: ArrayBuffer) => {
      const file = bytes.get(b)!;
      if (file.startsWith('click-')) return buffer(file, { x: click(opts.delay ?? 0.0345) });
      const note = Object.values(manifest)
        .flatMap((i) => i.notes)
        .find((n) => n.file === file)!;
      return buffer(file, { seconds: note.seconds });
    },
  } as unknown as AudioContextLike;
  return { library: new SoundLibrary('/sounds/', fetcher), ctx, fetched };
}

const sample = (midi: number): Sample => ({ midi, buffer: buffer(String(midi)), gain: 1, tune: 0, offset: 0, loop: null });

describe('nearestSample', () => {
  it('takes the nearest recording, and of two as near the one above', () => {
    const samples = [39, 42, 45, 48].map(sample);
    expect(nearestSample(samples, 39).midi).toBe(39);
    expect(nearestSample(samples, 40).midi).toBe(39);
    expect(nearestSample(samples, 41).midi).toBe(42);
    expect(nearestSample(samples, 30).midi).toBe(39);
    expect(nearestSample(samples, 60).midi).toBe(48);
    const strings = [55, 59].map(sample);
    expect(nearestSample(strings, 57).midi).toBe(59);
  });
});

describe('the choir’s voices', () => {
  it('gives sopranos and altos the women, tenors and basses the men, and a part of no fixed voice neither', () => {
    expect(['S', 'A', 'S1', 'A2', 'SoloS', 'SoloA'].map(partVoice)).toEqual(Array(6).fill('women'));
    expect(['T', 'B', 'T1', 'B2', 'SoloT', 'SoloB'].map(partVoice)).toEqual(Array(6).fill('men'));
    expect(['Solo', 'Keys', 'Descant'].map(partVoice)).toEqual([null, null, null]);
  });

  it('plays each part’s note from its own voice’s recordings, and a part of no fixed voice by its pitch', () => {
    const women = [58, 62, 66, 70, 74, 78].map(sample);
    const men = [46, 50, 54, 58, 62, 66].map(sample);
    const choir: LoadedInstrument = { name: 'choir', samples: [...women, ...men], voices: { women, men } };
    // A tenor's and an alto's E4: the men's F♯4 and the women's F♯4 (of D4 and F♯4, the one above).
    expect(sampleFor(choir, 'T', 64)).toBe(men[5]);
    expect(sampleFor(choir, 'A', 64)).toBe(women[2]);
    expect(sampleFor(choir, 'SoloB', 40)).toBe(men[0]); // a bass's low E, from their lowest
    expect(sampleFor(choir, 'S1', 81)).toBe(women[5]); // a soprano's high A, from their highest
    // No fixed voice: whichever voice has a recording nearer; the women's of two as near.
    expect(sampleFor(choir, 'Solo', 43)).toBe(men[0]);
    expect(sampleFor(choir, 'Solo', 72)).toBe(women[4]);
    expect(sampleFor(choir, 'Keys', 58)).toBe(women[0]);
    // Any other instrument: the nearest of all.
    const piano: LoadedInstrument = { name: 'piano', samples: [39, 42].map(sample) };
    expect(sampleFor(piano, 'T', 41).midi).toBe(42);
  });
});

describe('decoderDelay', () => {
  it('finds the click and says how much silence the decoder put first', () => {
    expect(decoderDelay(buffer('c', { x: click(0.0345) }))).toBeCloseTo(0.0345, 4);
    expect(decoderDelay(buffer('c', { x: click(0.018) }))).toBeCloseTo(0.018, 4);
    expect(decoderDelay(buffer('c', { x: click(0) }))).toBeCloseTo(0, 4);
  });

  it('says null when there’s no click to find', () => {
    expect(decoderDelay(buffer('c', { x: new Float32Array(48000) }))).toBeNull();
    const late = new Float32Array(48000);
    late[47000] = 0.6;
    expect(decoderDelay(buffer('c', { x: late }))).toBeNull();
  });
});

describe('the sounds in public/sounds', () => {
  it('download what Me says they do', () => {
    const manifestBytes = statSync(join(SOUNDS, 'manifest.json')).size;
    for (const i of INSTRUMENTS.filter((x) => x.name !== 'synth')) {
      const set = manifest[i.name];
      expect(set).toBeDefined();
      // Each file once (the sol-fa names share files: a voice's names at one note in one), with the names' own list.
      const notes = set.names ? (JSON.parse(readFileSync(join(SOUNDS, set.names), 'utf8')) as { notes: Note[] }).notes : set.notes;
      const files = [...new Set(notes.map((note) => note.file)), ...(set.names ? [set.names] : [])].reduce((n, file) => n + statSync(join(SOUNDS, file)).size, 0);
      expect(set.totalBytes).toBe(files);
      expect(i.bytes).toBe(files + statSync(join(SOUNDS, set.click)).size + manifestBytes);
    }
    expect(INSTRUMENTS.map((i) => `${i.label} ${i.bytes ? sizeText(i.bytes) : ''}`.trim())).toEqual([
      'Synth',
      'Piano 480 KB',
      'Strings 370 KB',
      'Choir 220 KB',
      'Choir 2 260 KB',
      'Sol-fa names 3.7 MB',
    ]);
    // The layers' own sounds (only an accompaniment's layers play them), with their decoder check.
    for (const name of ['trumpet', 'timpani'] as const) {
      const set = manifest[name];
      const files = set.notes.reduce((n, note) => n + statSync(join(SOUNDS, note.file)).size, 0);
      expect(set.totalBytes).toBe(files);
      expect(LAYER_SOUND_BYTES[name]).toBe(files + statSync(join(SOUNDS, set.click)).size);
    }
  });

  it('cover the parts’ range, with loops where the sound holds on', () => {
    for (const [name, set] of Object.entries(manifest)) {
      if (set.names) continue; // the sol-fa names: below
      const voiced = name === 'choir';
      const groups = voiced ? ['women', 'men'].map((v) => set.notes.filter((n) => n.voice === v)) : [set.notes];
      for (const notes of groups) {
        const midis = notes.map((n) => n.midi);
        expect(midis).toEqual([...midis].sort((a, b) => a - b));
      }
      if (name === 'trumpet' || name === 'timpani') {
        // A trumpet in D's range (D4 to D6, played up or down by Key), from A3 to C6; the timpani's five drums, F♯2 to
        // F♯3, for a D and an A (or the key's doh and soh) a tone or two either way.
        const midis = set.notes.map((n) => n.midi);
        expect([midis[0], midis[midis.length - 1]]).toEqual(name === 'trumpet' ? [57, 84] : [42, 54]);
      } else if (voiced) {
        // Every 4 semitones: the men from a bass's A♯2 (a low E is played 6 lower) to a tenor's F♯4, the women from an
        // alto's A♯3 to a soprano's F♯5 (a high A is played 3 higher).
        const [women, men] = groups.map((g) => g.map((n) => n.midi));
        expect(women.length + men.length).toBe(set.notes.length);
        expect([men[0], men[men.length - 1], women[0], women[women.length - 1]]).toEqual([46, 66, 58, 78]);
      } else {
        const midis = set.notes.map((n) => n.midi);
        expect(midis[0]).toBeLessThanOrEqual(40); // a bass's low E♭ or E
        expect(midis[midis.length - 1]).toBeGreaterThanOrEqual(81); // a soprano's high A
      }
      for (const n of set.notes) {
        expect(n.gain).toBeGreaterThan(0);
        if (name === 'piano' || name === 'timpani') expect(n.loopStart).toBeUndefined();
        else expect(n.loopStart! < n.loopEnd! && n.loopEnd! < n.seconds).toBe(true);
      }
    }
    expect(manifest.choir.notes.some((n) => n.cents)).toBe(true);
    expect(manifest['choir-old'].notes.some((n) => n.cents)).toBe(true);
    expect(Object.keys(manifest).sort()).toEqual(['choir', 'choir-old', 'piano', 'solfa', 'strings', 'timpani', 'trumpet']);
  });

  it('sing every name, each part in its own voice, every three semitones over its range, each in its file and looped', () => {
    type Name = Note & { syllable: string; voice: string; at: number; vowel: number };
    const { notes } = JSON.parse(readFileSync(join(SOUNDS, manifest.solfa.names!), 'utf8')) as { notes: Name[] };
    const names = ['d', 'r', 'm', 'f', 's', 'l', 't', 'de', 're', 'fe', 'se', 'le', 'ra', 'ma', 'lo', 'ta'];
    // The live songs' parts sing from G3 to D5 (altos), B2 to A4 (tenors, as sung) and D2 to D4 (basses); the
    // sopranos from C4 to G5 (G5 sung to a drawn pitch line, as left to itself the model sang it an octave low,
    // scripts/sounds/README.md). The women's and men's voices of before are no longer built: a part of no fixed voice
    // (a plain Solo) is sung by the nearest of these (`STAND_INS` in instruments.ts).
    const pitches = (voice: string) => [...new Set(notes.filter((n) => n.voice === voice).map((n) => n.midi))].sort((a, b) => a - b);
    expect(pitches('soprano')).toEqual([60, 63, 66, 69, 72, 75, 77, 79]);
    expect(pitches('alto')).toEqual([55, 58, 61, 64, 67, 70, 73]);
    expect(pitches('tenor')).toEqual([48, 51, 54, 57, 60, 63, 66, 69]);
    expect(pitches('bass')).toEqual([40, 43, 46, 49, 52, 55, 58, 61]);
    expect([...new Set(notes.map((n) => n.voice))].sort()).toEqual(['alto', 'bass', 'soprano', 'tenor']);
    for (const voice of ['soprano', 'alto', 'tenor', 'bass']) {
      for (const midi of pitches(voice)) {
        const here = notes.filter((n) => n.voice === voice && n.midi === midi);
        expect(here.map((n) => n.syllable)).toEqual(names);
        expect(new Set(here.map((n) => n.file)).size).toBe(1);
        // One after another in their file, none running into the next.
        here.forEach((n, k) => k && expect(n.at).toBeGreaterThanOrEqual(here[k - 1].at + here[k - 1].seconds));
        for (const n of here) {
          expect(n.gain).toBeGreaterThan(0);
          expect(n.loopStart! < n.loopEnd! && n.loopEnd! < n.seconds).toBe(true);
          // On their note as cleaned, not tuned again by the player.
          expect(n.cents ?? 0).toBe(0);
          // Their consonant short (the s of soh 0.1 s at most), the vowel after it.
          expect(n.vowel).toBeGreaterThanOrEqual(0);
          expect(n.vowel).toBeLessThanOrEqual(0.1);
          expect(n.vowel).toBeLessThan(n.loopStart!);
        }
      }
    }
  });

  it('knows its own names', () => {
    expect(isInstrument('piano')).toBe(true);
    expect(isInstrument('choir-old')).toBe(true);
    expect(isInstrument('synth')).toBe(true);
    expect(isInstrument('organ')).toBe(false);
    expect(isInstrument(null)).toBe(false);
  });
});

describe('SoundLibrary', () => {
  it('loads an instrument once, with every recording placed after the decoder’s silence', async () => {
    const { library, ctx, fetched } = fakeSounds({ delay: 0.0345 });
    expect(library.loaded(ctx, 'strings')).toBeNull();
    const states: (string | null)[] = [];
    library.subscribe(() => states.push(library.state('strings')));
    const strings = await library.load(ctx, 'strings');
    expect(states).toEqual(['loading', 'ready']);
    expect(library.loaded(ctx, 'strings')).toBe(strings);
    expect(strings!.samples.map((s) => s.midi)).toEqual(manifest.strings.notes.map((n) => n.midi));
    const first = manifest.strings.notes[0];
    expect(strings!.samples[0].offset).toBeCloseTo(0.0345, 4);
    expect(strings!.samples[0].loop!.start).toBeCloseTo(first.loopStart! + 0.0345, 4);
    expect(strings!.samples[0].loop!.end).toBeCloseTo(first.loopEnd! + 0.0345, 4);
    expect(strings!.samples[0].gain).toBe(first.gain);
    // Every file asked for with the version, so a new set isn't taken from what the phone kept.
    // The list of them by its own version: a sound added to it is fetched, while the files phones have kept still play.
    expect(fetched.filter((u) => !u.includes('manifest.json')).every((u) => u.endsWith(`?v=${SOUNDS_VERSION}`))).toBe(true);
    expect(fetched.filter((u) => u.includes('manifest.json'))).toEqual([`/sounds/manifest.json?v=${MANIFEST_VERSION}`]);
    expect(fetched).toHaveLength(1 + 1 + manifest.strings.notes.length);

    // Asked again: nothing more fetched. Another instrument shares the list of notes and, at the same rate, the check.
    await library.load(ctx, 'strings');
    expect(fetched).toHaveLength(2 + manifest.strings.notes.length);
    const piano = await library.load(ctx, 'piano');
    expect(piano!.samples.every((s) => s.loop === null)).toBe(true);
    expect(fetched).toHaveLength(2 + manifest.strings.notes.length + manifest.piano.notes.length);
  });

  it('tunes the choirs’ recordings by their cents', async () => {
    const { library, ctx } = fakeSounds();
    for (const name of ['choir', 'choir-old'] as const) {
      const choir = await library.load(ctx, name);
      const flat = manifest[name].notes.find((n) => n.cents)!;
      const s = choir!.samples.find((x) => (x.buffer as AudioBufferLike & { file: string }).file === flat.file)!;
      expect(s.tune).toBeCloseTo(flat.cents! / 100, 9);
    }
  });

  it('keeps the choir’s women’s and men’s recordings apart, by the note they were recorded at', async () => {
    const { library, ctx } = fakeSounds();
    const choir = await library.load(ctx, 'choir');
    const notes = manifest.choir.notes;
    const files = (list: Sample[]) => list.map((s) => (s.buffer as AudioBufferLike & { file: string }).file);
    expect(files(choir!.voices!.women!)).toEqual(notes.filter((n) => n.voice === 'women').map((n) => n.file));
    expect(files(choir!.voices!.men!)).toEqual(notes.filter((n) => n.voice === 'men').map((n) => n.file));
    expect(choir!.samples).toHaveLength(notes.length);
    expect(choir!.samples.map((s) => s.midi)).toEqual([...notes.map((n) => n.midi)].sort((a, b) => a - b));
    expect((await library.load(ctx, 'choir-old'))!.voices).toBeUndefined();
  });

  it('gives up for now when it can’t download, and tries again the next time', async () => {
    let offline = true;
    const { library, ctx } = fakeSounds({ fail: () => offline });
    await expect(library.load(ctx, 'piano')).resolves.toBeNull();
    expect(library.state('piano')).toBe('failed');
    expect(library.loaded(ctx, 'piano')).toBeNull();
    offline = false;
    await expect(library.load(ctx, 'piano')).resolves.not.toBeNull();
    expect(library.state('piano')).toBe('ready');
  });

  it('lets go of the other instruments when one is chosen, even one still downloading', async () => {
    const { library, ctx } = fakeSounds();
    await library.load(ctx, 'piano');
    const strings = library.load(ctx, 'strings');
    library.keepOnly(ctx, 'choir');
    await expect(strings).resolves.toBeNull();
    expect(library.loaded(ctx, 'piano')).toBeNull();
    expect(library.loaded(ctx, 'strings')).toBeNull();
    expect(library.state('piano')).toBeNull();
    // Chosen again, it loads again (from the copy the phone kept, in the app).
    await expect(library.load(ctx, 'piano')).resolves.not.toBeNull();
  });

  it('plays the synth on a phone with no recorded sound, and for the synth', async () => {
    const { library } = fakeSounds();
    const bare = {} as AudioContextLike;
    await expect(library.load(bare, 'choir')).resolves.toBeNull();
    await expect(library.load(bare, 'synth')).resolves.toBeNull();
    expect(library.state('synth')).toBeNull();
  });
});
