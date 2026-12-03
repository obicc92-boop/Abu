import { describe, expect, it } from '@jest/globals';

import { parseSolfa } from '../parse';
import { chosenVoices, songVoices, voicesFromParts, voicesPattern, withVoices } from '../voices';

describe('a song’s voices', () => {
  it('works them out from its parts', () => {
    expect(voicesFromParts(['S', 'A', 'T', 'B'])).toBe('Choir');
    expect(voicesFromParts(['S1', 'S2', 'A', 'T', 'B'])).toBe('Choir');
    expect(voicesFromParts(['S', 'A', 'B'])).toBe('Trio');
    expect(voicesFromParts(['S', 'A'])).toBe('Duet');
    expect(voicesFromParts(['S'])).toBe('Solo');
    expect(voicesFromParts(['T'])).toBe('Tenor solo');
    expect(voicesFromParts(['SoloB'])).toBe('Bass solo');
    expect(voicesFromParts(['Solo'])).toBe('Solo');
    expect(voicesFromParts(['SoloT', 'S'])).toBe('Duet');
    expect(voicesFromParts(['Acc'])).toBeNull();
    expect(voicesFromParts([])).toBeNull();
  });

  it('takes the voices chosen with the song over its parts', () => {
    expect(songVoices(['S', 'A', 'T', 'B'], ['Hymn', 'Quartet'])).toBe('Quartet');
    expect(songVoices(['S'], ['alto solo'])).toBe('Alto solo');
    expect(songVoices(['S', 'A', 'T', 'B'], ['Hymn'])).toBe('Choir');
  });

  it('says a solo inside a choir piece', () => {
    expect(songVoices(['S', 'A', 'T', 'B', 'SoloT'], [])).toBe('Choir with tenor solo');
    expect(songVoices(['SoloS', 'S', 'A', 'T', 'B'], ['Choir'])).toBe('Choir with soprano solo');
    expect(songVoices(['Solo', 'S', 'A', 'T', 'B'], [])).toBe('Choir with solo');
  });

  it('reads the parts as the sol-fa names them', () => {
    const song = parseSolfa('SoloB  d :r |m :- |\nS  d :d |d :- |\nA  d :d |d :- |\nT  d :d |d :- |\nB  d :d |d :- |');
    expect(songVoices(song.parts, [])).toBe('Choir with bass solo');
  });

  it('keeps one chosen at a time among the tags', () => {
    expect(withVoices(['Hymn', 'Duet'], 'Trio')).toEqual(['Hymn', 'Trio']);
    expect(withVoices(['Hymn', 'duet'], null)).toEqual(['Hymn']);
    expect(chosenVoices(['Hymn', 'tenor solo'])).toBe('Tenor solo');
    expect(chosenVoices(['Hymn'])).toBeNull();
  });

  it('searches voices as people ask for them', () => {
    expect(voicesPattern('solo')).toBe('%solo%');
    expect(voicesPattern('Tenor solo')).toBe('%tenor solo%');
    expect(voicesPattern('Choir')).toBe('Choir%');
    expect(voicesPattern('Hymn')).toBeNull();
  });
});
