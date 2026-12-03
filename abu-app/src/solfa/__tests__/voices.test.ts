import { describe, expect, it } from '@jest/globals';

import { parseSolfa } from '../parse';
import { chosenVoices, songVoices, voicesFromParts, voicesPattern, withVoices } from '../voices';

describe('a song’s voices', () => {
  it('works them out from its parts, with their voicing', () => {
    expect(voicesFromParts(['S', 'A', 'T', 'B'])).toBe('Choir (SATB)');
    expect(voicesFromParts(['S1', 'S2', 'A', 'T', 'B'])).toBe('Choir (SSATB)');
    expect(voicesFromParts(['S', 'A', 'B'])).toBe('Choir (SAB)');
    expect(voicesFromParts(['S', 'T'])).toBe('Duet');
    // Men's or women's voices alone (the owner, 3 December 2026: It Is Well "arranged for male voices: 2 tenor 2 bass").
    expect(voicesFromParts(['T1', 'T2', 'B1', 'B2'])).toBe('Male voices (TTBB)');
    expect(voicesFromParts(['T', 'B'])).toBe('Male voices (TB)');
    expect(voicesFromParts(['S1', 'S2', 'A'])).toBe('Female voices (SSA)');
    expect(voicesFromParts(['S', 'A'])).toBe('Female voices (SA)');
    expect(voicesFromParts(['S'])).toBe('Solo');
    expect(voicesFromParts(['T'])).toBe('Tenor solo');
    expect(voicesFromParts(['SoloB'])).toBe('Bass solo');
    expect(voicesFromParts(['Solo'])).toBe('Solo');
    expect(voicesFromParts(['SoloT', 'S'])).toBe('Duet');
    expect(voicesFromParts(['Acc'])).toBeNull();
    expect(voicesFromParts([])).toBeNull();
  });

  it('takes the voices chosen with the song over its parts, with the parts’ voicing for a group', () => {
    expect(songVoices(['S', 'A', 'T', 'B'], ['Hymn', 'Quartet'])).toBe('Quartet (SATB)');
    expect(songVoices(['T1', 'T2', 'B1', 'B2'], ['Male voices'])).toBe('Male voices (TTBB)');
    expect(songVoices(['S'], ['alto solo'])).toBe('Alto solo');
    expect(songVoices(['S', 'A', 'T', 'B'], ['Hymn'])).toBe('Choir (SATB)');
  });

  it('says a solo inside', () => {
    expect(songVoices(['S', 'A', 'T', 'B', 'SoloT'], [])).toBe('Choir (SATB) with tenor solo');
    expect(songVoices(['SoloS', 'S', 'A', 'T', 'B'], ['Choir'])).toBe('Choir (SATB) with soprano solo');
    expect(songVoices(['Solo', 'S', 'A', 'T', 'B'], [])).toBe('Choir (SATB) with solo');
    expect(songVoices(['SoloB', 'T1', 'T2', 'B1', 'B2'], [])).toBe('Male voices (TTBB) with bass solo');
  });

  it('reads the parts as the sol-fa names them', () => {
    const song = parseSolfa('SoloB  d :r |m :- |\nS  d :d |d :- |\nA  d :d |d :- |\nT  d :d |d :- |\nB  d :d |d :- |');
    expect(songVoices(song.parts, [])).toBe('Choir (SATB) with bass solo');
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
    expect(voicesPattern('male voices')).toBe('Male voices%');
    expect(voicesPattern('Hymn')).toBeNull();
  });
});
