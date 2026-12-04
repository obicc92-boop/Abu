import { describe, expect, it } from '@jest/globals';

import { MOST_DECODED, SungNames, type NameTake, type Sample } from '../instruments';
import { nameVoice, sungName } from '../sung-names';
import type { AudioBufferLike, AudioContextLike } from '../types';

describe('the name a note is sung to', () => {
  const sung = (text: string, deg = 0) => sungName({ text, deg });
  it('is its name as written, without its octave', () => {
    expect(['d', 'r', 'm', 'f', 's', 'l', 't'].map((n) => sung(n))).toEqual(['d', 'r', 'm', 'f', 's', 'l', 't']);
    expect([sung("d'"), sung('t1'), sung('s₁'), sung('m¹')]).toEqual(['d', 't', 's', 'm']);
  });
  it('sings the raised and lowered notes, and the other spellings as theirs', () => {
    expect(['de', 're', 'fe', 'se', 'le', 'ra', 'ma', 'lo', 'ta'].map((n) => sung(n))).toEqual(['de', 're', 'fe', 'se', 'le', 'ra', 'ma', 'lo', 'ta']);
    expect([sung('di'), sung('ri'), sung('fi'), sung('si'), sung('me'), sung('ba'), sung('la'), sung('te')]).toEqual(['de', 're', 'fe', 'se', 'ma', 'ta', 'l', 't']);
  });
  it('sings a bridge note to its name in the new key', () => {
    expect(sung('s=d')).toBe('d');
    expect(sung("f=t1")).toBe('t');
  });
  it('falls back to its place above doh', () => {
    expect(sung('?', 6)).toBe('fe');
    expect(sung('', 10)).toBe('ta');
  });
  it('is sung by women for sopranos and altos, men for tenors and basses, and by pitch for a part of neither', () => {
    expect([nameVoice('S', 50), nameVoice('A2', 50), nameVoice('T', 70), nameVoice('B', 70), nameVoice('SoloT', 70)]).toEqual(['soprano', 'alto', 'tenor', 'bass', 'tenor']);
    expect([nameVoice('S1', 70), nameVoice('SoloS', 70), nameVoice('A', 70), nameVoice('SoloA', 70), nameVoice('B2', 40)]).toEqual(['soprano', 'soprano', 'alto', 'alto', 'bass']);
    expect([nameVoice('Solo', 64), nameVoice('Solo', 48)]).toEqual(['women', 'men']);
  });
});

/**
 * Recordings each in a file of their own (or sharing one, `file` given), and a decoder that names what it decodes
 * after the file's bytes (so a copy of them decodes the same). Which recording a sample was cut from: its gain.
 */
function names(takes: (Pick<NameTake, 'voice' | 'name' | 'midi'> & { file?: string; at?: number })[]) {
  const decoded: string[] = [];
  const ctx = {
    decodeAudioData: async (b: ArrayBuffer) => {
      decoded.push(new TextDecoder().decode(b));
      const x = new Float32Array(48000 * 4);
      return { sampleRate: 48000, duration: 4, getChannelData: () => x } as AudioBufferLike;
    },
    createBuffer: (_channels: number, length: number, sampleRate: number) => {
      const x = new Float32Array(length);
      return { sampleRate, duration: length / sampleRate, getChannelData: () => x } as AudioBufferLike;
    },
  } as unknown as AudioContextLike;
  const all: NameTake[] = takes.map((t, k) => {
    const file = t.file ?? `${t.voice}-${t.name}-${t.midi}`;
    return { voice: t.voice, name: t.name, midi: t.midi, gain: k + 1, tune: 0, at: t.at ?? 0, seconds: 1, vowel: 0.05, loop: { start: 0.4, end: 0.8 }, file, bytes: new TextEncoder().encode(file).buffer as ArrayBuffer };
  });
  const id = (s: Sample | null) => (s ? `${all[s.gain - 1].voice}-${all[s.gain - 1].name}-${all[s.gain - 1].midi}` : null);
  return { decoded, set: new SungNames(ctx, all, 0.02), id };
}

describe('the sol-fa voice’s recordings', () => {
  const takes = [55, 59, 63, 67].flatMap((midi) => (['d', 'r'] as const).flatMap((name) => (['women', 'men'] as const).map((voice) => ({ voice, name, midi }))));
  it('gets ready only what a song needs, each note its name’s nearest recording', async () => {
    const { decoded, set, id } = names(takes);
    await set.prepare([
      { voice: 'women', name: 'd', midi: 66 },
      { voice: 'women', name: 'd', midi: 67 },
      { voice: 'men', name: 'r', midi: 56 },
    ]);
    expect(decoded.sort()).toEqual(['men-r-55', 'women-d-67']);
    expect(id(set.sample('women', 'd', 68))).toBe('women-d-67');
    expect(id(set.sample('men', 'r', 54))).toBe('men-r-55');
    // Of two as near, its own is the one above (played lower), not ready yet: the one below sings meanwhile.
    expect(id(set.sample('men', 'r', 57))).toBe('men-r-55');
  });
  it('sings sopranos with their own voice, or with the women’s where there is none', async () => {
    const own = names([...takes, ...[67, 79].map((midi) => ({ voice: 'soprano' as const, name: 'd' as const, midi }))]);
    await own.set.prepare([{ voice: 'soprano', name: 'd', midi: 78 }]);
    expect(own.id(own.set.sample('soprano', 'd', 78))).toBe('soprano-d-79');
    expect(own.id(own.set.sample('women', 'd', 66))).toBeNull(); // the altos' own, not cut out yet
    const none = names(takes);
    await none.set.prepare([{ voice: 'soprano', name: 'd', midi: 66 }]);
    expect(none.id(none.set.sample('soprano', 'd', 66))).toBe('women-d-67');
  });
  it('sings each part with its own voice, or the women’s or men’s where it has none; a plain solo with the nearest part’s', async () => {
    const parts = names([
      ...[55, 67].map((midi) => ({ voice: 'alto' as const, name: 'd' as const, midi })),
      ...[72, 79].map((midi) => ({ voice: 'soprano' as const, name: 'd' as const, midi })),
      ...[48, 60].map((midi) => ({ voice: 'men' as const, name: 'd' as const, midi })),
    ]);
    await parts.set.prepare([
      { voice: 'alto', name: 'd', midi: 66 },
      { voice: 'tenor', name: 'd', midi: 59 },
      { voice: 'women', name: 'd', midi: 75 },
      { voice: 'women', name: 'd', midi: 60 },
    ]);
    expect(parts.id(parts.set.sample('alto', 'd', 66))).toBe('alto-d-67');
    expect(parts.id(parts.set.sample('tenor', 'd', 59))).toBe('men-d-60'); // no tenors' voice: the men's
    expect(parts.id(parts.set.sample('women', 'd', 75))).toBe('soprano-d-72'); // a plain solo, high: the sopranos'
    expect(parts.id(parts.set.sample('women', 'd', 60))).toBe('alto-d-55'); // and lower: the altos'
  });
  it('sings with the nearest of its name that’s ready while its own is cut out, else nothing', async () => {
    const { decoded, set, id } = names(takes);
    await set.prepare([{ voice: 'women', name: 'd', midi: 67 }]);
    expect(id(set.sample('women', 'd', 62))).toBe('women-d-67');
    expect(id(set.sample('women', 'r', 62))).toBeNull();
    expect(id(set.sample('women', 'd', 55))).toBeNull(); // twelve semitones from the one ready: too far
    await new Promise((r) => setTimeout(r, 0));
    expect(decoded).toEqual(expect.arrayContaining(['women-d-63', 'women-r-63', 'women-d-55']));
    expect(id(set.sample('women', 'd', 62))).toBe('women-d-63');
  });
  it('cuts a voice’s names at one note out of their one file, decoding it once, each from where it starts', async () => {
    const { decoded, set, id } = names([
      { voice: 'women', name: 'd', midi: 67, file: 'women-G4', at: 0 },
      { voice: 'women', name: 'r', midi: 67, file: 'women-G4', at: 1.1 },
      { voice: 'women', name: 'm', midi: 67, file: 'women-G4', at: 2.2 },
    ]);
    await set.prepare([
      { voice: 'women', name: 'd', midi: 67 },
      { voice: 'women', name: 'r', midi: 65 },
    ]);
    expect(decoded).toEqual(['women-G4']);
    const r = set.sample('women', 'r', 65)!;
    expect(id(r)).toBe('women-r-67');
    // Its own buffer, a second long, the loop from its start.
    expect([r.offset, r.buffer.duration, r.loop]).toEqual([0, 1, { start: 0.4, end: 0.8 }]);
    expect(set.decodedCount).toBe(2);
  });
  it('keeps no more than MOST_DECODED at once, letting go of those sung longest ago', async () => {
    const many = Array.from({ length: MOST_DECODED + 20 }, (_, k) => ({ voice: 'women' as const, name: 'd' as const, midi: 20 + k }));
    const { set, id } = names(many);
    await set.prepare(many);
    expect(set.decodedCount).toBe(MOST_DECODED);
    expect(id(set.sample('women', 'd', 20 + MOST_DECODED + 19))).toBe(`women-d-${20 + MOST_DECODED + 19}`);
  });
});
