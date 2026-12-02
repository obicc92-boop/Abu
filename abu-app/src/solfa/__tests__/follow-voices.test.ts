import { describe, expect, it } from '@jest/globals';

import type { Accompaniment, AccNote } from '../accompaniment';
import { followVoices } from '../follow-voices';
import { makeAccompaniment } from '../made-accompaniment';
import { parseSolfa } from '../parse';

const song = (...rows: string[]) => parseSolfa(rows.join('\n'), { time: '4/4' });
const piano = (notes: AccNote[], layers?: Accompaniment['layers']): Accompaniment => ({ source: 'score', label: 'Piano', instrument: 'piano', notes, ...(layers ? { layers } : {}) });
const sorted = (notes: AccNote[]) => [...notes].sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]);

describe('an organ playing the hymn’s own parts', () => {
  const before = song('S  d :r :m :f |', 'A  d :t1 :d :r |', 'T  m :s :s :l |', 'B  d :s1 :d :r1 |');
  it('is made again from the parts as corrected', () => {
    const organ = { ...makeAccompaniment(before, 'hymn'), source: 'score' as const, label: 'Organ (the hymn’s parts)' };
    const after = song('S  d :r :s :f |', 'A  d :t1 :d :r |', 'T  m :s :s :l |', 'B  d :s1 :d :r1 |');
    const out = followVoices(before, after, organ);
    expect(out.acc.notes).toEqual(makeAccompaniment(after, 'hymn').notes);
    expect(out.acc.label).toBe('Organ (the hymn’s parts)');
    expect(out.changed).toBe(2);
  });
  it('follows a bar put in, the song longer', () => {
    const organ = makeAccompaniment(before, 'hymn');
    const after = song('S  d :r :m :f | s :- :- :- |', 'A  d :t1 :d :r | m :- :- :- |', 'T  m :s :s :l | d :- :- :- |', 'B  d :s1 :d :r1 | d :- :- :- |');
    expect(followVoices(before, after, organ).acc.notes).toEqual(makeAccompaniment(after, 'hymn').notes);
  });
});

describe('a written accompaniment', () => {
  const before = song('S  d :r :m :f |', 'A  d :t1 :d :r |');
  // The voices doubled note for note, and a bass of its own under them.
  const written = piano([[0, 1, 0], [1, 1, 2], [1, 1, -1], [2, 1, 4], [2, 1, 0], [3, 1, 5], [3, 1, 2], [0, 4, -12]]);

  it('is the same where nothing it plays was corrected', () => {
    const out = followVoices(before, song('S  d :r :m :f |', 'A  d :t1 :d :r |'), written);
    expect(out).toEqual({ acc: written, changed: 0, left: 0 });
  });
  it('moves a note it doubled by the same step, and leaves its own music', () => {
    const out = followVoices(before, song('S  d :r :s :f |', 'A  d :t1 :d :r |'), written);
    expect(sorted(out.acc.notes)).toEqual(sorted([[0, 1, 0], [1, 1, 2], [1, 1, -1], [2, 1, 7], [2, 1, 0], [3, 1, 5], [3, 1, 2], [0, 4, -12]]));
    expect(out.changed).toBe(1);
  });
  it('keeps a note another voice still sings, with the corrected one beside it', () => {
    const unison = song('S  d :r :m :f |', 'A  d :t1 :m :r |');
    const acc = piano([[0, 1, 0], [1, 1, 2], [1, 1, -1], [2, 1, 4], [3, 1, 5], [3, 1, 2]]);
    const out = followVoices(unison, song('S  d :r :s :f |', 'A  d :t1 :m :r |'), acc);
    expect(out.acc.notes.filter((n) => n[0] === 2)).toEqual([[2, 1, 4], [2, 1, 7]]);
  });
  it('follows a voice it doubled an octave away', () => {
    const tune = song('S  d :r :m :f |');
    const out = followVoices(tune, song('S  d :r :s :f |'), piano([[0, 1, -12], [1, 1, -10], [2, 1, -8], [3, 1, -7]]));
    expect(out.acc.notes).toEqual([[0, 1, -12], [1, 1, -10], [2, 1, -5], [3, 1, -7]]);
  });
  it('leaves chords that don’t double the corrected note', () => {
    const tune = song('S  d :r :m :f |');
    const chords = piano([[0, 2, 0], [0, 2, 4], [2, 2, 0], [2, 2, 7]]);
    expect(followVoices(tune, song('S  d :r :s :f |'), chords)).toEqual({ acc: chords, changed: 0, left: 0 });
  });
  it('takes a corrected rhythm where it doubled the notes', () => {
    const tune = song('S  d :- :m :f |');
    const out = followVoices(tune, song('S  d :d :m :f |'), piano([[0, 2, 0], [2, 1, 4], [3, 1, 5]]));
    expect(out.acc.notes).toEqual([[0, 1, 0], [1, 1, 0], [2, 1, 4], [3, 1, 5]]);
    expect(out.changed).toBe(3);
  });
  it('leaves a corrected rhythm where it played along but not note for note, and says so', () => {
    const tune = song('S  d :- :m :f |');
    const held = piano([[0, 4, 0]]);
    expect(followVoices(tune, song('S  d :d :m :f |'), held)).toEqual({ acc: held, changed: 0, left: 1 });
  });
  it('takes out a note it doubled where the voice now rests', () => {
    const tune = song('S  d :r :m :f |');
    const out = followVoices(tune, song('S  d :r :x :f |'), piano([[0, 1, 0], [1, 1, 2], [2, 1, 4], [3, 1, 5]]));
    expect(out.acc.notes).toEqual([[0, 1, 0], [1, 1, 2], [3, 1, 5]]);
  });
  it('corrects its layers too (the trumpets doubling the sopranos an octave up)', () => {
    const tune = song('S  d :r :m :f |');
    const acc = piano([[0, 4, -12]], [{ label: 'Trumpets', instrument: 'trumpet', notes: [[2, 1, 16], [3, 1, 17]] }]);
    const out = followVoices(tune, song('S  d :r :s :f |'), acc);
    expect(out.acc.notes).toEqual([[0, 4, -12]]);
    expect(out.acc.layers?.[0].notes).toEqual([[2, 1, 19], [3, 1, 17]]);
  });
});
