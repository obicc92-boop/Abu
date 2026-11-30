import { describe, expect, it } from '@jest/globals';

import { parseSolfa } from '@/solfa';

import { numberedVerses } from '../verses';

describe('the verses after the first', () => {
  const song = parseSolfa(
    [
      'S  d :r /m :f | s :- /- :- |',
      'W  Sing to the Lord',
      '',
      '[Verses]',
      '# Verses 2 and 3: as hymnary.org prints them.',
      'Swift to its close ebbs out life’s little day;',
      'Earth’s joys grow dim, its glories pass away;',
      '',
      '4. I fear no foe, with thee at hand to bless;',
      'Ills have no weight, and tears no bitterness.',
    ].join('\n'),
    { time: '4/4' },
  );

  it('are read a verse a paragraph, leaving out the note on where they came from', () => {
    expect(song.extraVerses).toEqual(['Swift to its close ebbs out life’s little day;\nEarth’s joys grow dim, its glories pass away;', '4. I fear no foe, with thee at hand to bless;\nIlls have no weight, and tears no bitterness.']);
  });

  it('are numbered from 2, or by their own number', () => {
    expect(numberedVerses(song.extraVerses)).toEqual([
      { n: '2', lines: ['Swift to its close ebbs out life’s little day;', 'Earth’s joys grow dim, its glories pass away;'] },
      { n: '4', lines: ['I fear no foe, with thee at hand to bless;', 'Ills have no weight, and tears no bitterness.'] },
    ]);
  });
});
