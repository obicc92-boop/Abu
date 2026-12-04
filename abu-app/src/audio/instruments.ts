/**
 * The player's sounds (owner's request, 21 November 2026: free sounds, "one piano sound and strings and choir
 * sounds", chosen in settings): the synth as before, or recordings of a piano, strings or a choir (public/sounds,
 * built by scripts/sounds; credits in public/sounds/LICENSES.txt and Me's footer). The choir has a women's and a
 * men's recording of each note (owner's choice, 21 November 2026, from demos): each part sings with its own
 * (`partVoice`, `sampleFor`). A recorded instrument downloads
 * once, when it's chosen or when a song first plays with it, and the service worker keeps it on the phone
 * (scripts/offline-build.mjs). Until it's ready, or if it can't download (no data the first time), the synth plays,
 * so playing never waits.
 */
import { API_URL } from '@/api/config';

import type { SungName } from './sung-names';
import type { AudioBufferLike, AudioContextLike } from './types';

export type Instrument = 'synth' | 'piano' | 'strings' | 'choir' | 'choir-old' | 'solfa';
/**
 * Every sound there is to load: the ones Me offers, and those only an accompaniment's layers play (Handel's trumpets
 * and timpani over the Hallelujah's strings: src/solfa/accompaniment.ts, AccLayer).
 */
export type Loadable = Instrument | 'trumpet' | 'timpani';
export type Recorded = Exclude<Loadable, 'synth'>;

/** Bump when the files in public/sounds change, so phones fetch them again rather than play the copies they kept. */
export const SOUNDS_VERSION = 9;
/**
 * Bump when public/sounds/manifest.json changes (a sound added), so phones fetch the new list; the files it lists keep
 * SOUNDS_VERSION, so the copies phones have kept still play without data.
 */
export const MANIFEST_VERSION = 11;

/** The size of public/sounds/manifest.json, which every recorded instrument downloads. */
export const MANIFEST_BYTES = 13_598;
/** The sol-fa voice's recordings and their decoder check (scripts/sounds/solfa.mjs). */
export const SOLFA_BYTES = 3_668_979 + 8_474;

export interface InstrumentInfo {
  name: Instrument;
  label: string;
  /** What choosing it downloads, once: its recordings, the decoder check (a click) and the list of notes. 0 for the synth. */
  bytes: number;
}

/**
 * In the order Me shows them. The sizes are checked against public/sounds by a test. "Choir 2" is the first
 * choir (FluidR3's), kept as a choice for anyone who prefers it (owner's decision, 21 November 2026).
 */
export const INSTRUMENTS: readonly InstrumentInfo[] = [
  { name: 'synth', label: 'Synth', bytes: 0 },
  { name: 'piano', label: 'Piano', bytes: 455_616 + 7_308 + MANIFEST_BYTES },
  { name: 'strings', label: 'Strings', bytes: 352_800 + 7_308 + MANIFEST_BYTES },
  { name: 'choir', label: 'Choir', bytes: 204_336 + 6_264 + MANIFEST_BYTES },
  { name: 'choir-old', label: 'Choir 2', bytes: 241_056 + 6_264 + MANIFEST_BYTES },
  // Each note sung to its own name, doh, ray, me (src/audio/sung-names.ts).
  { name: 'solfa', label: 'Sol-fa names', bytes: SOLFA_BYTES + MANIFEST_BYTES },
];

/**
 * What the layers' own sounds download, once, when a song with them first plays: their recordings and the decoder
 * check (an AAC click: scripts/sounds/orchestra.mjs). Checked against public/sounds by a test.
 */
export const LAYER_SOUND_BYTES: Readonly<Record<'trumpet' | 'timpani', number>> = { trumpet: 213_307 + 11_512, timpani: 109_840 + 11_512 };

/**
 * How a recorded instrument's notes start and end, in seconds: the rise to full is short, as the recording has its
 * own attack (a hammer, a bow, a breath), and the fade at a note's end runs on a little past where the synth's ends.
 */
export const NOTE_SHAPES: Readonly<Record<Recorded, { attack: number; release: number }>> = {
  piano: { attack: 0.005, release: 0.3 },
  strings: { attack: 0.02, release: 0.25 },
  choir: { attack: 0.02, release: 0.2 },
  'choir-old': { attack: 0.02, release: 0.2 },
  // A sung name starts with its consonant, in the recording; it ends as a singer's does, quickly.
  solfa: { attack: 0.004, release: 0.12 },
  // A trumpet's tongued start is in its recording; it stops cleanly.
  trumpet: { attack: 0.01, release: 0.15 },
  // Struck: the recording is the whole stroke, dying away; the player lets it ring (engine.ts, TIMPANI_RING_S).
  timpani: { attack: 0.002, release: 0.5 },
};

export const isInstrument = (v: unknown): v is Instrument => INSTRUMENTS.some((i) => i.name === v);

/** "460 KB", to the nearest 10; "1.1 MB" from a megabyte. */
export const sizeText = (bytes: number): string =>
  bytes >= 995_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(10, Math.round(bytes / 10_000) * 10)} KB`;

/** One recorded note, ready to play. */
export interface Sample {
  /** The note it was recorded at, as MIDI. */
  midi: number;
  buffer: AudioBufferLike;
  /** How loud to play it, so every note sounds about as loud (and about as loud as the synth). */
  gain: number;
  /** Semitones to play it higher, to be in tune (the choir's recordings are a little flat). */
  tune: number;
  /** Where the recording starts in the decoded sound: after the silence the phone's decoder put first. */
  offset: number;
  /** The stretch that repeats while a note is held, in the decoded sound; none for the piano, which dies away. */
  loop: { start: number; end: number } | null;
  /** A sung name's: how far into it its vowel starts, after its consonant (sung before the beat, the vowel on it). */
  lead?: number;
}

/** Who sings a choir's recording: the choir has one set of women's and one of men's. */
export type Voice = 'women' | 'men';

/**
 * Who sings a sol-fa name: each part its own voice (the sopranos' since 4 December 2026, the owner: the soprano
 * "doesn't sound so great and like a human soprano"; then "Continue with other parts"), or the women's and the men's
 * they replaced. A voice the recordings don't have is sung by the ones that stand in for it (`STAND_INS`).
 */
export type NameVoice = Voice | 'soprano' | 'alto' | 'tenor' | 'bass';

/**
 * Who sings for a voice the recordings don't have: a part's by the women's or men's of before, and a part of no
 * fixed voice's ("women" or "men", by its pitch: a plain Solo) by whichever of the parts' voices has a recording
 * nearer its note.
 */
const STAND_INS: Readonly<Record<NameVoice, readonly NameVoice[]>> = {
  soprano: ['women'],
  alto: ['women'],
  tenor: ['men'],
  bass: ['men'],
  women: ['alto', 'soprano'],
  men: ['tenor', 'bass'],
};

export interface LoadedInstrument {
  name: Recorded;
  /** By the note they were recorded at. */
  samples: Sample[];
  /** The choir's: the same notes split by who sings them, each by the note it was recorded at. */
  voices?: Partial<Record<Voice, Sample[]>>;
  /** The sol-fa voice's: each name sung by women and by men at several notes, decoded as songs need them. */
  names?: SungNames;
}

/** The recording to play a note with: the nearest; of two as near, the one above (played lower sounds more natural). */
export function nearestSample(samples: readonly Sample[], midi: number): Sample {
  let best = samples[0];
  for (const s of samples) {
    const d = Math.abs(s.midi - midi);
    const bd = Math.abs(best.midi - midi);
    if (d < bd || (d === bd && s.midi > best.midi)) best = s;
  }
  return best;
}

/**
 * Who sings a part with the choir: women for sopranos and altos (S, A, S1, A2…, and their solos SoloS, SoloA), men
 * for tenors and basses (T, B, T1, B2…, SoloT, SoloB). Null for a part of no fixed voice: a plain Solo, or a part
 * named otherwise.
 */
export function partVoice(part: string): Voice | null {
  const solo = part.match(/^solo\s*([satb])$/i);
  const p = solo ? solo[1] : part;
  if (/^[sa]\d*$/i.test(p)) return 'women';
  if (/^[tb]\d*$/i.test(p)) return 'men';
  return null;
}

/**
 * The recording to play a part's note with. A choir's women's and men's recordings go to their parts (`partVoice`); a
 * part of no fixed voice takes whichever voice has a recording nearer the note (the women's, of two as near). Other
 * instruments: the nearest recording.
 */
export function sampleFor(inst: LoadedInstrument, part: string, midi: number): Sample {
  const women = inst.voices?.women?.length ? inst.voices.women : null;
  const men = inst.voices?.men?.length ? inst.voices.men : null;
  if (!women && !men) return nearestSample(inst.samples, midi);
  const voice = partVoice(part);
  if (voice === 'women' && women) return nearestSample(women, midi);
  if (voice === 'men' && men) return nearestSample(men, midi);
  const w = women && nearestSample(women, midi);
  const m = men && nearestSample(men, midi);
  if (!w || !m) return (w ?? m)!;
  return Math.abs(m.midi - midi) < Math.abs(w.midi - midi) ? m : w;
}

/** Where the click is in click-<rate>.mp3, before the decoder adds its silence. */
export const CLICK_AT = 0.5;

/**
 * How much silence this phone's MP3 decoder puts before the recording, in seconds (Chrome about 34.5 ms, Apple
 * about 18 ms): found from the click, which was at exactly CLICK_AT. Null if the click isn't there.
 */
export function decoderDelay(click: AudioBufferLike): number | null {
  const x = click.getChannelData(0);
  let at = 0;
  for (let i = 1; i < x.length; i++) if (Math.abs(x[i]) > Math.abs(x[at])) at = i;
  const delay = at / click.sampleRate - CLICK_AT;
  return Math.abs(x[at]) > 0.1 && delay > -0.005 && delay < 0.2 ? delay : null;
}

/** public/sounds/manifest.json, as scripts/sounds/build.mjs writes it. */
interface ManifestNote {
  midi: number;
  /** The choir's and the sol-fa voice's: who sings it. */
  voice?: NameVoice;
  /** The sol-fa voice's: the name sung, where it starts in its file (a voice's names at one note share one), and how long it is. */
  syllable?: SungName;
  at?: number;
  seconds?: number;
  /** The sol-fa voice's: where its vowel starts, after its consonant, in seconds from its start. */
  vowel?: number;
  file: string;
  gain?: number;
  cents?: number;
  loopStart?: number;
  loopEnd?: number;
}
/** A sound's entry; the sol-fa names' notes are in a file of their own (`names`), to keep this list small. */
type Manifest = Partial<Record<Recorded, { click: string; notes: ManifestNote[]; names?: string }>>;

type Fetcher = (url: string) => Promise<{ ok: boolean; status?: number; json(): Promise<unknown>; arrayBuffer(): Promise<ArrayBuffer> }>;

export type SoundState = 'loading' | 'ready' | 'failed';

/** What's been loaded for one audio context (the app has one; each test has its own). */
interface ContextSounds {
  loads: Map<Recorded, Promise<LoadedInstrument | null>>;
  ready: Map<Recorded, LoadedInstrument>;
  delays: Map<string, Promise<number>>;
}

/** Downloads and decodes the recorded instruments, once each, and says how it's going (for Me). */
export class SoundLibrary {
  private manifest: Promise<Manifest> | null = null;
  private readonly contexts = new WeakMap<AudioContextLike, ContextSounds>();
  private readonly states = new Map<Recorded, SoundState>();
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly base = `${API_URL}/sounds/`,
    private readonly fetcher: Fetcher = (url) => fetch(url),
  ) {}

  /** The instrument's recordings, if they're ready: the player asks before every note. */
  loaded(ctx: AudioContextLike, name: Loadable): LoadedInstrument | null {
    return name === 'synth' ? null : (this.of(ctx).ready.get(name) ?? null);
  }

  /**
   * Downloads (or takes from the phone) and decodes an instrument's recordings, once. Null if it can't (no data the
   * first time, or no recorded sound on this phone); a failed load is tried again the next time it's asked for.
   */
  load(ctx: AudioContextLike, name: Loadable): Promise<LoadedInstrument | null> {
    if (name === 'synth') return Promise.resolve(null);
    const c = this.of(ctx);
    let p = c.loads.get(name);
    if (!p) {
      this.setState(name, 'loading');
      const load: Promise<LoadedInstrument | null> = this.fetchInstrument(ctx, name).then(
        (inst) => {
          // Unless another sound was chosen meanwhile (see keepOnly).
          if (c.loads.get(name) !== load) return null;
          c.ready.set(name, inst);
          this.setState(name, 'ready');
          return inst;
        },
        () => {
          if (c.loads.get(name) === load) c.loads.delete(name);
          this.setState(name, 'failed');
          return null;
        },
      );
      c.loads.set(name, (p = load));
    }
    return p;
  }

  /**
   * Lets go of the other instruments' decoded sound when one is chosen: decoded, the piano alone takes about 12 MB,
   * a lot on a cheap phone. Their files stay kept on the phone, so going back to one decodes it again without data.
   */
  keepOnly(ctx: AudioContextLike, name: Instrument): void {
    const c = this.of(ctx);
    for (const other of [...c.loads.keys()]) {
      if (other === name) continue;
      c.loads.delete(other);
      c.ready.delete(other);
      this.states.delete(other);
    }
    for (const l of this.listeners) l();
  }

  /** How the last load of an instrument went, or null if it hasn't been asked for. */
  state(name: Loadable): SoundState | null {
    return name === 'synth' ? null : (this.states.get(name) ?? null);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private setState(name: Recorded, state: SoundState): void {
    this.states.set(name, state);
    for (const l of this.listeners) l();
  }

  private of(ctx: AudioContextLike): ContextSounds {
    let c = this.contexts.get(ctx);
    if (!c) this.contexts.set(ctx, (c = { loads: new Map(), ready: new Map(), delays: new Map() }));
    return c;
  }

  private async fetchInstrument(ctx: AudioContextLike, name: Recorded): Promise<LoadedInstrument> {
    if (!ctx.decodeAudioData || !ctx.createBufferSource) throw new Error('No recorded sounds on this phone.');
    const set = (await this.readManifest())[name];
    if (!set) throw new Error(`The sounds have no ${name}.`);
    const delay = await this.delay(ctx, set.click);
    // The sol-fa voice: every file downloaded (so it plays without data later), the names cut out as songs need them.
    if (set.names) {
      const notes = ((await (await this.get(set.names)).json()) as { notes: ManifestNote[] }).notes;
      const files = [...new Set(notes.map((n) => n.file))];
      const bytes = new Map(await Promise.all(files.map(async (f) => [f, await (await this.get(f)).arrayBuffer()] as const)));
      const takes = notes.map(
        (n): NameTake => ({
          voice: n.voice ?? 'women',
          name: n.syllable!,
          midi: n.midi,
          gain: n.gain ?? 1,
          tune: (n.cents ?? 0) / 100,
          at: n.at ?? 0,
          seconds: n.seconds ?? 1,
          vowel: n.vowel ?? 0,
          loop: n.loopStart !== undefined && n.loopEnd !== undefined ? { start: n.loopStart, end: n.loopEnd } : null,
          file: n.file,
          bytes: bytes.get(n.file)!,
        }),
      );
      return { name, samples: [], names: new SungNames(ctx, takes, delay) };
    }
    const samples = await Promise.all(
      set.notes.map(async (n): Promise<Sample> => ({
        midi: n.midi,
        buffer: await this.decode(ctx, n.file),
        gain: n.gain ?? 1,
        tune: (n.cents ?? 0) / 100,
        offset: delay,
        // The loop as built, moved by the silence this phone's decoder adds, so the jump back is seamless.
        loop: n.loopStart !== undefined && n.loopEnd !== undefined ? { start: n.loopStart + delay, end: n.loopEnd + delay } : null,
      })),
    );
    const byNote = (list: Sample[]) => [...list].sort((a, b) => a.midi - b.midi);
    if (!set.notes.some((n) => n.voice)) return { name, samples: byNote(samples) };
    // The choir: its women's and men's recordings apart too (`sampleFor`).
    const of = (v: Voice) => byNote(samples.filter((_, i) => set.notes[i].voice === v));
    return { name, samples: byNote(samples), voices: { women: of('women'), men: of('men') } };
  }

  private readManifest(): Promise<Manifest> {
    if (!this.manifest) {
      const p = this.get('manifest.json', MANIFEST_VERSION).then((r) => r.json() as Promise<Manifest>);
      p.catch(() => (this.manifest = null));
      this.manifest = p;
    }
    return this.manifest;
  }

  /** The decoder's silence before files encoded like `click` (a song's sung words: sung-words.ts), measured once. */
  decoderDelay(ctx: AudioContextLike, click: string): Promise<number> {
    return this.delay(ctx, click);
  }

  /** The decoder's delay for files encoded like `click` (one per sample rate), measured once per context. */
  private delay(ctx: AudioContextLike, click: string): Promise<number> {
    const c = this.of(ctx);
    let p = c.delays.get(click);
    if (!p) {
      p = this.decode(ctx, click).then((b) => {
        const d = decoderDelay(b);
        if (d === null) throw new Error('The decoder check found no click.');
        return d;
      });
      p.catch(() => c.delays.delete(click));
      c.delays.set(click, p);
    }
    return p;
  }

  private async decode(ctx: AudioContextLike, file: string): Promise<AudioBufferLike> {
    const res = await this.get(file);
    return ctx.decodeAudioData!(await res.arrayBuffer());
  }

  private async get(file: string, version = SOUNDS_VERSION) {
    const res = await this.fetcher(`${this.base}${file}?v=${version}`);
    if (!res.ok) throw new Error(`${file}: ${res.status ?? 'failed'}`);
    return res;
  }
}

/** The app's own: every player shares what's loaded. */
export const sounds = new SoundLibrary();

/** A sung name's recording, as downloaded: in its file with the voice's other names at that note, cut out when a song needs it. */
export interface NameTake {
  voice: NameVoice;
  name: SungName;
  /** The note it was sung at. */
  midi: number;
  gain: number;
  tune: number;
  /** Where it starts in its file, and how long it is, in seconds (as encoded: before the decoder's silence). */
  at: number;
  seconds: number;
  /** Where its vowel starts, after its consonant, from its start. */
  vowel: number;
  /** Where the vowel held repeats, from its start. */
  loop: { start: number; end: number } | null;
  file: string;
  bytes: ArrayBuffer;
}

/** How many sung names are kept decoded at once: a song's take about 40; each about a fifth of a megabyte. */
export const MOST_DECODED = 96;

/**
 * The sol-fa voice's recordings: sixteen names, sung by each part's voice at several notes, kept as downloaded
 * (about a megabyte, a file for each voice and note) and cut out only as a song needs them: all of them decoded would
 * take about 50 MB, too much for a cheap phone. A play gets ready the ones its notes need first (`prepare`), each
 * file decoded once for them and let go of; a note whose own isn't ready yet sings with the nearest of its name that
 * is, and asks for its own.
 */
export class SungNames {
  private readonly decoded = new Map<NameTake, Sample>();
  private readonly cutting = new Map<NameTake, Promise<void>>();
  /** The voices the recordings have. */
  private readonly voices: ReadonlySet<NameVoice>;

  constructor(
    private readonly ctx: AudioContextLike,
    private readonly takes: readonly NameTake[],
    private readonly delay: number,
  ) {
    this.voices = new Set(takes.map((t) => t.voice));
  }

  /** Who may sing for `voice`: itself, if the recordings have it, else those that stand in for it. */
  private who(voice: NameVoice): readonly NameVoice[] {
    if (this.voices.has(voice)) return [voice];
    const others = STAND_INS[voice].filter((v) => this.voices.has(v));
    return others.length ? others : [voice];
  }

  /** The recording nearest the note, of its name, by its voice or one standing in (of two as near, the one above). */
  private nearest(asked: NameVoice, name: SungName, midi: number): NameTake | null {
    const voices = this.who(asked);
    let best: NameTake | null = null;
    for (const t of this.takes) {
      if (!voices.includes(t.voice) || t.name !== name) continue;
      const d = Math.abs(t.midi - midi);
      if (!best || d < Math.abs(best.midi - midi) || (d === Math.abs(best.midi - midi) && t.midi > best.midi)) best = t;
    }
    return best;
  }

  /**
   * What to sing the note with now: its nearest recording if it's ready, else the nearest ready of its name (no more
   * than six semitones away), asking for its own meanwhile; null if none is ready.
   */
  sample(asked: NameVoice, name: SungName, midi: number): Sample | null {
    const take = this.nearest(asked, name, midi);
    if (!take) return null;
    const voice = take.voice;
    const own = this.decoded.get(take);
    if (own) {
      // Most recently used last, so the ones let go of first are those sung longest ago.
      this.decoded.delete(take);
      this.decoded.set(take, own);
      return own;
    }
    void this.cut([take]);
    let best: Sample | null = null;
    for (const [t, s] of this.decoded) {
      if (t.voice === voice && t.name === name && Math.abs(t.midi - midi) <= 6 && (!best || Math.abs(t.midi - midi) < Math.abs(best.midi - midi))) best = s;
    }
    return best;
  }

  /** Gets ready the recordings the notes need (each the nearest of its name and voice), for a play about to start. */
  async prepare(notes: Iterable<{ voice: NameVoice; name: SungName; midi: number }>): Promise<void> {
    const wanted = new Set<NameTake>();
    for (const n of notes) {
      const t = this.nearest(n.voice, n.name, n.midi);
      if (t) wanted.add(t);
    }
    await this.cut([...wanted]);
  }

  /** How many are ready now (for the tests). */
  get decodedCount(): number {
    return this.decoded.size;
  }

  /** Cuts these names out of their files: each file decoded once for all of them, then let go of. */
  private async cut(takes: NameTake[]): Promise<void> {
    const todo = takes.filter((t) => !this.decoded.has(t) && !this.cutting.has(t));
    const waits = takes.map((t) => this.cutting.get(t)).filter(Boolean);
    const byFile = new Map<string, NameTake[]>();
    for (const t of todo) byFile.set(t.file, [...(byFile.get(t.file) ?? []), t]);
    for (const [, group] of byFile) {
      const p = this.cutFrom(group);
      for (const t of group) this.cutting.set(t, p);
      waits.push(p);
    }
    await Promise.all(waits);
  }

  private async cutFrom(group: NameTake[]): Promise<void> {
    try {
      // A copy: decoding takes the bytes it's given, and these are kept to cut again after being let go of.
      const file = await this.ctx.decodeAudioData!(group[0].bytes.slice(0));
      const rate = file.sampleRate;
      for (const t of group) {
        const from = Math.round((t.at + this.delay) * rate);
        const n = Math.min(Math.round(t.seconds * rate), Math.max(0, file.getChannelData(0).length - from));
        // Its own small buffer, where the phone can make one; else the whole file, played from where it starts.
        const own = this.ctx.createBuffer?.(1, Math.max(1, n), rate);
        if (own) own.getChannelData(0).set(file.getChannelData(0).subarray(from, from + n));
        const start = own ? 0 : from / rate;
        this.decoded.set(t, {
          midi: t.midi,
          buffer: own ?? file,
          gain: t.gain,
          tune: t.tune,
          offset: start,
          loop: t.loop ? { start: start + t.loop.start, end: start + t.loop.end } : null,
          lead: t.vowel,
        });
        for (const old of this.decoded.keys()) {
          if (this.decoded.size <= MOST_DECODED) break;
          this.decoded.delete(old);
        }
      }
    } catch {
      // Not decoded (a bad download): the synth sings those notes.
    } finally {
      for (const t of group) this.cutting.delete(t);
    }
  }
}
