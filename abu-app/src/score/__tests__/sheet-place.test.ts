import { describe, expect, it } from '@jest/globals';

import { parseSolfa } from '@/solfa';

import { songBars } from '../bars';
import { layoutScore } from '../layout';
import { sheetCrop, sheetPlaces, solfaPlaces } from '../sheet-place';

// Adoramus te's second line as the library drew it: five bars across a picture 1654 wide, four staves.
const picture = {
  width: 1654,
  height: 505,
  layout: {
    bars: [
      [105, 377],
      [377, 699],
      [699, 986],
      [986, 1308],
      [1308, 1575],
    ] as [number, number][],
    staves: { S: [73, 110], A: [175, 213], T: [291, 329], B: [394, 431] } as Record<string, [number, number]>,
  },
};
const song = parseSolfa(['S  d :- :- :- |r :- :m :- |f :- :s :- |l :- :- :t |d\' :- :- :- |', 'A  d :- :- :- |t1 :- :d :- |r :- :m :- |f :- :- :s |m :- :- :- |'].join('\n'), { time: '4/4' });
const bars = songBars(song);

describe('a sheet’s line and its sol-fa, moving together', () => {
  it('shows a voice’s staff with room for its notes and words, or every voice’s', () => {
    expect(sheetCrop(picture, 'A')).toEqual({ top: 175 - 1.5 * 38, bottom: 213 + 1.4 * 38, staff: 38 });
    const choir = sheetCrop(picture, null);
    expect(choir.top).toBeCloseTo(73 - 1.5 * 38, 6);
    expect(choir.bottom).toBeCloseTo(431 + 1.4 * 38, 6);
    expect(sheetCrop({ height: 300 }, 'S')).toEqual({ top: 0, bottom: 300, staff: 0 });
  });

  it('places a beat by its bar’s edges, after the clef at the line’s start, and finds the beat again', () => {
    const at = sheetPlaces(picture, bars, song.total, 37);
    // The first beat after the clef and key (two staves' heights in, at most 30% of the bar).
    expect(at.x(0)).toBeCloseTo(105 + Math.min(272 * 0.3, 37 * 2.2), 6);
    // Bar 3 (beats 8–11) is the picture's third bar: its middle halfway along it.
    const s3 = 699 + 287 * 0.04;
    expect(at.x(10)).toBeCloseTo(s3 + 0.5 * (986 - s3), 6);
    for (const b of [0, 1.5, 4, 9.25, 13, 19.9]) expect(at.beat(at.x(b))).toBeCloseTo(b, 6);
  });

  it('spreads the music evenly across a picture whose bars aren’t known', () => {
    const at = sheetPlaces({ width: 1000 }, bars, song.total);
    expect(at.x(0)).toBeCloseTo(70, 6);
    expect(at.x(song.total)).toBeCloseTo(970, 6);
    expect(at.beat(at.x(7))).toBeCloseTo(7, 6);
    // And a picture with a bar too few or too many for the line (a line changed since): the same.
    const off = sheetPlaces({ width: 1000, layout: { bars: picture.layout.bars.slice(1) } }, bars, song.total);
    expect(off.x(0)).toBeCloseTo(70, 6);
  });

  it('places a beat across the sol-fa drawn in one row, and finds it again', () => {
    const systems = layoutScore(song, { oneLine: true });
    const widths = systems.map((s) => 21 + s.widths.reduce((a, w) => a + w, 0) * 7.5);
    const at = solfaPlaces(systems, widths, 15, 7.5);
    expect(at.x(0)).toBe(15);
    expect(at.x(1)).toBeCloseTo(15 + systems[0].widths[0] * 7.5, 6);
    for (const b of [0, 0.5, 3, 8.75, 19]) expect(at.beat(at.x(b))).toBeCloseTo(b, 6);
  });
});
