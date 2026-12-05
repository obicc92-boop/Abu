import { describe, expect, it } from '@jest/globals';

import { parseSolfa } from '@/solfa';

import { songVerses, wholePlay } from '../whole-play';

const song = parseSolfa('S  d :r :m :f | s :- :- :- | l :s :f :m | r :- :d :- |\nW  one two three four five six seven eight nine ten', { time: '4/4', key: 2 });
const prefs = { intro: 'last' as const, introBars: 2, interlude: 2, allVerses: false };

describe('a play of the whole song', () => {
  it('is given the introduction the options ask for (here its last two bars)', () => {
    expect(wholePlay(song, prefs, false).intro).toEqual({ from: 8, to: 16 });
    expect(wholePlay(song, { ...prefs, intro: 'first' }, false).intro).toEqual({ from: 0, to: 8 });
    expect(wholePlay(song, { ...prefs, intro: 'none' }, false).intro).toBeNull();
  });

  it('adds none before a song that plays as written: its own introduction, or its accompaniment written in its score (Worthy Is the Lamb)', () => {
    const play = wholePlay(song, prefs, true);
    expect(play.intro).toBeNull();
    expect(play.interlude).toEqual({ from: 8, to: 16 });
    expect(play.verses).toBe(1);
  });
});

describe('a song’s verses', () => {
  it('are those printed under its notes, or the first and its [Verses] block, whichever are more', () => {
    expect(songVerses(parseSolfa('S  d :r | m :- |\nW  1) one two three\nW  2) a b c\nW  3) x y z', { time: '2/4' }))).toBe(3);
    expect(songVerses(parseSolfa('S  d :r | m :- |\nW  one two three\n\n[Verses]\na b c', { time: '2/4' }))).toBe(2);
  });
});
