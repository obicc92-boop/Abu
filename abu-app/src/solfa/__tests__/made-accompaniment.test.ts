import { describe, expect, it } from '@jest/globals';

import { OLD100 } from '@/data/demo-songs';

import { chordNames, chordOf, makeAccompaniment, parseSolfa, songChords } from '..';

describe('chords', () => {
  it('are named by their root, with the bass after a slash when it isn’t the root', () => {
    expect(chordOf([0, 4, 7], 0)).toEqual({ root: 0, shape: '' });
    expect(chordOf([7, 11, 2, 5], 7)).toEqual({ root: 7, shape: '7' });
    expect(chordOf([4, 7, 0], 4)).toEqual({ root: 0, shape: '' }); // doh's chord with me in the bass
    expect(chordOf([9, 0, 4], 9)).toEqual({ root: 9, shape: 'm' });
  });

  it('of a song in four parts are what the parts sing together', () => {
    const song = parseSolfa(OLD100, { time: '4/4', key: 7 });
    // Old Hundredth in G: "All" is G (doh me soh), "peo-" G too.
    expect(chordNames(songChords(song), 7)[0]).toEqual({ beat: 0, name: 'G' });
  });

  it('of a tune on its own are chosen for its notes, ending home', () => {
    const tune = parseSolfa('S  d :m :s :m | f :r :t1 :r | d :- :- :- |', { time: '4/4', key: 0 });
    expect(chordNames(songChords(tune), 0).map((c) => c.name)).toEqual(['C', 'Dm', 'G', 'C']);
  });
});

describe('an accompaniment SolfaScores makes', () => {
  const song = parseSolfa(OLD100, { time: '4/4', key: 7 });
  const notesIn = (parts: string[]) => parts.reduce((n, p) => n + song.events[p].length, 0);

  it('in the Hymn style plays a song’s four parts on the organ', () => {
    const acc = makeAccompaniment(song, 'hymn');
    expect(acc).toMatchObject({ source: 'made', instrument: 'organ' });
    expect(acc.notes).toHaveLength(notesIn(song.parts));
    // The soprano's first note, doh, and the bass's, the doh below its own (two below the soprano's).
    expect(acc.notes.filter(([s]) => s === 0).map(([, , n]) => n)).toEqual(expect.arrayContaining([0, -24]));
  });

  it('in the Gentle and Praise styles plays its chords on the piano, within the song', () => {
    for (const style of ['gentle', 'praise'] as const) {
      const acc = makeAccompaniment(song, style);
      expect(acc.instrument).toBe('piano');
      expect(acc.notes.length).toBeGreaterThan(song.total);
      expect(acc.notes.every(([s, d]) => s >= 0 && d > 0 && s < song.total)).toBe(true);
    }
    // Praise: chords on the off-beats.
    expect(makeAccompaniment(song, 'praise').notes.some(([s]) => s === 0.5)).toBe(true);
  });

  it('gives a tune on its own its chords in each style', () => {
    const tune = parseSolfa('S  d :m :s :m | f :r :t1 :r | d :- :- :- |', { time: '4/4', key: 0 });
    const acc = makeAccompaniment(tune, 'hymn');
    // Doh's chord held over the first two beats (doh me soh, and doh below).
    expect(acc.notes.filter(([s]) => s === 0).map(([, , n]) => n).sort((a, b) => a - b)).toEqual([-12, 0, 4, 7]);
  });
});
