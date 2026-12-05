import { describe, expect, it } from '@jest/globals';

import { OLD100 } from '@/data/demo-songs';

import { chordNames, chordOf, makeAccompaniment, parseSolfa, songChords, suggestedStyle } from '..';
import { chordName, noteName } from '../made-accompaniment';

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

  it('are spelled in the key’s own letters, the other notes as sol-fa names them (de, fe, se raised; ma, ta lowered)', () => {
    // Worthy Is the Lamb, in D: its leading note's chord over me, as the screen showed it "D♭dim/E".
    expect(chordName(11, 'dim', 2, 2)).toBe('C♯dim/E');
    expect(Array.from({ length: 12 }, (_, i) => noteName(i, 2)).join(' ')).toBe('D D♯ E F F♯ G G♯ A A♯ B C C♯');
    expect(Array.from({ length: 12 }, (_, i) => noteName(i, 3)).join(' ')).toBe('E♭ E F G♭ G A♭ A B♭ B C D♭ D');
    expect(noteName(6, 0)).toBe('F♯');
    expect(noteName(10, 0)).toBe('B♭');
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

describe('the style a song starts in', () => {
  // The live songs with none written (4 December 2026), by their tags and time.
  it('is as the song is usually played', () => {
    expect(suggestedStyle(['Spiritual', 'English'], '4/4')).toBe('praise'); // When the Saints Go Marching In
    expect(suggestedStyle(['Traditional', 'English'], '4/4')).toBe('gentle'); // Auld Lang Syne
    expect(suggestedStyle(['Christmas', 'English'], '6/8')).toBe('gentle'); // I Saw Three Ships
    expect(suggestedStyle(['Hymn', 'English'], '2/4')).toBe('hymn'); // Be Thou My Vision
    expect(suggestedStyle(['Classical', 'Latin', 'Lent'], '4/2')).toBe('hymn'); // Miserere
    expect(suggestedStyle(['Highlife', 'Igbo'])).toBe('praise');
    expect(suggestedStyle(['Worship'])).toBe('gentle');
    expect(suggestedStyle([])).toBe('hymn');
  });
  it('keeps a hymn, a classical piece or an anthem on the organ, whatever else it is tagged', () => {
    expect(suggestedStyle(['Hymn', 'Praise'], '3/4')).toBe('hymn');
    expect(suggestedStyle(['Hymn'], '6/8')).toBe('hymn');
    expect(suggestedStyle(['Anthem', 'Worship'])).toBe('hymn');
    expect(suggestedStyle(['Praise', 'English'])).toBe('praise');
  });
});
