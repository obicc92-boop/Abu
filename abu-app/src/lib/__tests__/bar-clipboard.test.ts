import { describe, expect, it } from '@jest/globals';

import { parseSolfa } from '@/solfa';

import { copyBars, cutBars, pasteBars, rowBars } from '../bar-clipboard';

const SONG = ['S  d :r | m :f | s :- |', 'W  one two three four five', 'A  d :t1 | d :r | m :- |', '', 'S  l :t | d\' :- |', 'W  six se-ven', 'A  f :s | m :- |'].join('\n');
const words = (text: string, part = 'S') => parseSolfa(text, { time: '2/4' }).events[part].map((e) => `${e.text}:${e.lyric ?? ''}`);
const ok = (r: ReturnType<typeof cutBars>) => {
  if ('error' in r) throw new Error(r.error);
  return r;
};

describe('bars copied, cut and pasted', () => {
  it('split a row at its bar lines, a mark alone between two kept with the bar before', () => {
    expect(rowBars('d :r | m :f {D.S.} | {Fine} | s :- |')).toEqual(['d :r', 'm :f {D.S.} | {Fine}', 's :- |'.replace(' |', '')]);
  });

  it('copy every part’s notes in the bars with the words sung on them', () => {
    const { clip } = ok(copyBars(SONG, '2/4', 2, 3));
    expect(clip?.count).toBe(2);
    expect(clip?.parts.map((p) => [p.part, p.bars, p.words[1]])).toEqual([
      ['S', ['m :f', 's :-'], [['three', 'four'], ['five']]],
      ['A', ['d :r', 'm :-'], [['-', '-'], ['-']]],
    ]);
  });

  it('cut and pasted elsewhere move the words with their notes, and Undo-able text stays the song', () => {
    const cut = ok(cutBars(SONG, '2/4', 2, 2));
    expect(words(cut.text)).toEqual(['d:one', 'r:two', 's:five', 'l:six', 't:se-', "d':ven"]);
    const pasted = ok(pasteBars(cut.text, '2/4', 4, 'after', cut.clip!));
    expect(pasted.text.split('\n')).toContain('S  l :t | d\' :- | m :f |');
    expect(words(pasted.text)).toEqual(['d:one', 'r:two', 's:five', 'l:six', 't:se-', "d':ven", 'm:three', 'f:four']);
    expect(words(pasted.text, 'A').length).toBe(8);
    expect(parseSolfa(pasted.text, { time: '2/4' }).errors).toEqual([]);
  });

  it('paste before a bar, a part the bars don’t have resting through them', () => {
    const solo = ['S  d :r | m :- |', 'W  one two three'].join('\n');
    const clip = ok(copyBars(SONG, '2/4', 1, 1)).clip!;
    const pasted = ok(pasteBars(solo, '2/4', 1, 'before', clip));
    expect(pasted.text.split('\n')[0]).toBe('S  d :r | d :r | m :- |');
    expect(words(pasted.text)).toEqual(['d:one', 'r:two', 'd:one', 'r:two', 'm:three']);
  });

  it('take a line left with no bars away', () => {
    const cut = ok(cutBars(SONG, '2/4', 4, 5));
    expect(cut.text.split('\n').filter((l) => l.trim())).toEqual(['S  d :r | m :f | s :- |', 'W  one two three four five', 'A  d :t1 | d :r | m :- |']);
  });

  it('keep each verse printed under the notes with its notes', () => {
    const verses = ['S  d :r | m :f |', 'W  1) one two three four', 'W  2) a b c d'].join('\n');
    const cut = ok(cutBars(verses, '2/4', 1, 1));
    expect(cut.text).toBe(['S  m :f |', 'W  1) three four', 'W  2) c d'].join('\n'));
  });

  it('change nothing where words have more syllables than their notes take', () => {
    expect(cutBars(['S  d :r |', 'W  one two three'].join('\n'), '2/4', 1, 1)).toEqual({ error: expect.stringContaining('more syllables') });
  });
});
