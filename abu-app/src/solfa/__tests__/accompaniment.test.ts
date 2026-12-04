import { describe, expect, it } from '@jest/globals';

import { accName, accompanimentOnly, accompanimentWithin, allAccNotes, HYMN_ORGAN_LABEL, isAccPart, layerPart, layerSoundFor, ownIntroduction, readAccompaniment, writtenInScore, type Accompaniment } from '../accompaniment';
import { parseSolfa } from '../parse';

// Handel's Hallelujah in small: the strings alone for a bar, then the voices with the trumpets and timpani, then the
// strings and trumpets alone for a bar at the end.
const song = parseSolfa(['S  x :x :x :x |d :r :m :f |x :x :x :x |', 'A  x :x :x :x |d :d :d :d |x :x :x :x |'].join('\n'), { time: '4/4' });
const hallelujah: Accompaniment = {
  source: 'score',
  label: 'Strings',
  instrument: 'strings',
  notes: [
    [0, 4, 0],
    [4, 4, -12],
    [8, 4, 0],
  ],
  layers: [
    { label: 'Trumpets', instrument: 'trumpet', notes: [[4, 1, 7], [8, 4, 12]] },
    { label: 'Timpani', instrument: 'timpani', notes: [[4, 0.5, -12]] },
  ],
};

describe('an accompaniment with layers', () => {
  it('is named for its instruments', () => {
    expect(accName(hallelujah)).toBe('Strings');
    expect(accName(hallelujah, hallelujah.layers)).toBe('Strings, trumpets and timpani');
    expect(accName(hallelujah, hallelujah.layers!.slice(0, 1))).toBe('Strings and trumpets');
    expect(allAccNotes(hallelujah)).toHaveLength(6);
  });

  it('names where it plays alone for what plays there', () => {
    expect(accompanimentOnly(song, hallelujah)).toEqual([
      { from: 0, to: 4, label: 'Strings' },
      { from: 8, to: 12, label: 'Strings and trumpets' },
    ]);
    // With the trumpets turned off, the end is the strings'.
    expect(accompanimentOnly(song, hallelujah, hallelujah.layers!.slice(1))).toEqual([
      { from: 0, to: 4, label: 'Strings' },
      { from: 8, to: 12, label: 'Strings' },
    ]);
    // A layer alone: named for itself.
    const trumpetsOnly = { ...hallelujah, notes: [] };
    expect(accompanimentOnly(song, trumpetsOnly)).toEqual([{ from: 8, to: 12, label: 'Trumpets' }]);
    // Without layers, as before: no names.
    expect(accompanimentOnly(song, { ...hallelujah, layers: undefined })).toEqual([
      { from: 0, to: 4 },
      { from: 8, to: 12 },
    ]);
  });

  it('is cut to a line of the song, its layers too, a layer with nothing there left out', () => {
    expect(accompanimentWithin(hallelujah, 4, 8)).toEqual({
      source: 'score',
      label: 'Strings',
      instrument: 'strings',
      notes: [[0, 4, -12]],
      layers: [
        { label: 'Trumpets', instrument: 'trumpet', notes: [[0, 1, 7]] },
        { label: 'Timpani', instrument: 'timpani', notes: [[0, 0.5, -12]] },
      ],
    });
    expect(accompanimentWithin(hallelujah, 0, 4)).toEqual({ source: 'score', label: 'Strings', instrument: 'strings', notes: [[0, 4, 0]] });
    expect(accompanimentWithin(hallelujah, 12, 16)).toBeNull();
  });

  it('is read back as sent, and refused when a layer isn’t one', () => {
    expect(readAccompaniment(JSON.parse(JSON.stringify(hallelujah)))).toEqual(hallelujah);
    expect(readAccompaniment({ ...hallelujah, layers: [] })).toEqual({ ...hallelujah, layers: undefined });
    const bad = (layer: unknown) => readAccompaniment({ ...hallelujah, layers: [layer] });
    expect(bad({ label: 'Kazoo', instrument: 'kazoo', notes: [[0, 1, 0]] })).toBeNull();
    expect(bad({ label: 'Trumpets', instrument: 'trumpet', notes: [] })).toBeNull();
    expect(bad({ label: '', instrument: 'trumpet', notes: [[0, 1, 0]] })).toBeNull();
    expect(bad({ label: 'Trumpets', instrument: 'trumpet', notes: [[0, 0, 0]] })).toBeNull();
    expect(readAccompaniment({ ...hallelujah, layers: Array(5).fill(hallelujah.layers![0]) })).toBeNull();
    // Too many notes in all.
    const many = Array.from({ length: 10001 }, (_, i): [number, number, number] => [i, 1, 0]);
    expect(readAccompaniment({ ...hallelujah, notes: many, layers: [{ label: 'Trumpets', instrument: 'trumpet', notes: many }] })).toBeNull();
  });

  it('plays each layer as a part of its own, on the sound its name says', () => {
    expect([layerPart(0), layerPart(1)]).toEqual(['Acc2', 'Acc3']);
    expect(['Acc', 'Acc2', 'Acc13', 'A', 'Accent'].map(isAccPart)).toEqual([true, true, true, false, false]);
    expect(['BaccidentalFlat Trumpet I II', 'Tromba I', 'Timpani', 'Pauken', 'Violins I', 'Organ', 'Flute'].map(layerSoundFor)).toEqual([
      'trumpet',
      'trumpet',
      'timpani',
      'timpani',
      'strings',
      'organ',
      'piano',
    ]);
  });
});

describe('where only the accompaniment plays, with silence around it', () => {
  // And Can It Be (2 December 2026): two bars of rests, the piano's lead-in on the fourth beat of the first, the
  // voices in at bar 3.
  const song = parseSolfa('S  x : : : | x : : : | d :- :d :- |\nA  x : : : | x : : : | m1 :- :s1 :- |', { time: '4/4' });
  it('starts the introduction at the song’s start, over the silence before the accompaniment’s first note', () => {
    expect(accompanimentOnly(song, { label: 'Piano', notes: [[3, 1, 0], [4, 4, 4]] })).toEqual([{ from: 0, to: 8 }]);
  });
  it('keeps a stretch whole over a rest in the accompaniment, and runs a close on to the end', () => {
    const tune = parseSolfa('S  d :- :- :- | x : : : | x : : : | x : : : |', { time: '4/4' });
    expect(accompanimentOnly(tune, { label: 'Piano', notes: [[4, 1, 0], [6, 2, 4], [8, 1, 7]] })).toEqual([{ from: 4, to: 16 }]);
  });
  it('leaves silence next to the voices as it is', () => {
    const tune = parseSolfa('S  d :- :- :- | x : : : | x : : : | d :- :- :- |', { time: '4/4' });
    expect(accompanimentOnly(tune, { label: 'Piano', notes: [[6, 2, 0]] })).toEqual([{ from: 6, to: 8 }]);
  });
});

describe('the introduction a song opens with', () => {
  it('is where the accompaniment plays alone from the start for a bar or more (the Hallelujah’s strings)', () => {
    expect(ownIntroduction(song, hallelujah)).toEqual({ from: 0, to: 4 });
  });
  it('runs over the silence before the accompaniment’s first note (And Can It Be)', () => {
    const tune = parseSolfa('S  x : : : | x : : : | d :- :d :- |', { time: '4/4' });
    expect(ownIntroduction(tune, { label: 'Piano', notes: [[3, 1, 0], [4, 4, 4]] })).toEqual({ from: 0, to: 8 });
  });
  it('is none where the voices start the song, or the accompaniment plays less than a bar before them', () => {
    const tune = parseSolfa('S  d :r :m :f | s :- :- :- |', { time: '4/4' });
    expect(ownIntroduction(tune, { label: 'Piano', notes: [[0, 8, 0]] })).toBeNull();
    const pickup = parseSolfa('S  x : : :d | r :m :f :s |', { time: '4/4' });
    expect(ownIntroduction(pickup, { label: 'Piano', notes: [[0, 3, 0]] })).toBeNull();
  });
  it('is none where only a layer turned off plays before the voices', () => {
    const tune = parseSolfa('S  x : : : | d :r :m :f |', { time: '4/4' });
    const acc: Accompaniment = { source: 'score', label: 'Strings', instrument: 'strings', notes: [[4, 4, 0]], layers: [{ label: 'Timpani', instrument: 'timpani', notes: [[0, 4, -12]] }] };
    expect(ownIntroduction(tune, acc)).toEqual({ from: 0, to: 4 });
    expect(ownIntroduction(tune, acc, [])).toBeNull();
  });
});

describe('writtenInScore', () => {
  it("is a score's piano, organ or strings, never a hymn's organ playing its parts nor one SolfaScores makes", () => {
    expect(writtenInScore({ source: 'score', label: 'Piano' })).toBe(true);
    expect(writtenInScore({ source: 'score', label: 'Organ (rehearsal)' })).toBe(true);
    expect(writtenInScore({ source: 'score', label: HYMN_ORGAN_LABEL })).toBe(false);
    expect(writtenInScore({ source: 'made', label: 'Gentle (made by SolfaScores)' })).toBe(false);
    expect(writtenInScore(null)).toBe(false);
  });
});
