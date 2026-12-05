import { describe, expect, it } from '@jest/globals';

import { barsBefore, musicAtLine, sectionAbove, sectionOf, songPieces, versesBlock, wholeChecks, withKeyBefore, withSectionBefore, withNewLine, withoutLine, withoutRow, withoutTextLine, withRow, withRowMoved, withRowPart, withWordsRow } from '../song-pieces';

const SONG = `title: Morning Song
[Verse]
S  d :- /d :t1 | l1:s1 /d :r  |
W  All peo-ple that on earth do dwell
A  s1:- /l1:s1 | m1:m1 /s1:t1 |

Doh is F
S  m :- /- :-  |
A  d :- /- :-  |`;

describe('a song as pieces', () => {
  it('finds its lines of music, with their rows, and what’s between them', () => {
    const pieces = songPieces(SONG);
    expect(pieces.map((p) => p.kind)).toEqual(['other', 'section', 'music', 'blank', 'key', 'music']);
    const first = pieces[2];
    expect(first.kind === 'music' && first.rows).toEqual([
      { part: 'S', text: 'd :- /d :t1 | l1:s1 /d :r  |' },
      { part: null, text: 'All peo-ple that on earth do dwell' },
      { part: 'A', text: 's1:- /l1:s1 | m1:m1 /s1:t1 |' },
    ]);
    expect(pieces[4]).toEqual({ kind: 'key', line: 6, name: 'F' });
    expect(barsBefore(pieces)).toEqual([0, 0, 0, 2, 2, 2]);
  });

  it('starts a new line of music where a part comes again, and reads empty rows and full part names', () => {
    const pieces = songPieces('Soprano: d :r |\nA  m :f |\nS  s :l |\nA\nW');
    expect(pieces.map((p) => p.kind === 'music' && p.rows.map((r) => r.part))).toEqual([
      ['S', 'A'],
      ['S', 'A', null],
    ]);
  });

  it('keeps a [Verses] section’s text as text', () => {
    expect(songPieces('[Verses]\nGlory to God in the highest\n2. And on earth peace').map((p) => p.kind)).toEqual(['section', 'other', 'other']);
  });
});

describe('changing a song by its rows', () => {
  it('changes a row, keeping its part’s name, and nothing else', () => {
    const next = withRow(SONG, 2, 2, 's1:- /l1:s1 | m1:m1 /s1:s1 |');
    expect(next.split('\n')[4]).toBe('A  s1:- /l1:s1 | m1:m1 /s1:s1 |');
    expect(next.split('\n').filter((l, i) => i !== 4)).toEqual(SONG.split('\n').filter((l, i) => i !== 4));
    expect(withRow('Soprano: d :r |', 0, 0, 'd :m |')).toBe('Soprano d :m |');
  });

  it('adds an empty line of music for the parts chosen, with words under the first', () => {
    expect(withNewLine('', ['B', 'S', 'A', 'T'])).toBe('S\nW\nA\nT\nB');
    expect(withNewLine('S  d :r |\n', ['S', 'A'])).toBe('S  d :r |\n\nS\nW\nA');
  });

  it('takes a line of music out, with a blank line beside it', () => {
    expect(withoutLine(SONG, 5)).toBe(SONG.split('\n').slice(0, 7).join('\n'));
    expect(withoutLine('S  d |\n\nS  r |', 0)).toBe('S  r |');
  });

  it('adds a row of words under a part', () => {
    expect(withWordsRow('S  d |\nA  r |', 0, 1)).toBe('S  d |\nA  r |\nW');
  });

  it('writes a key change before a line of music, or changes the one there', () => {
    expect(withKeyBefore('S  d |\n\nS  r |', 2, 'G')).toBe('S  d |\n\nDoh is G\nS  r |');
    expect(withKeyBefore(SONG, 5, 'G').split('\n')[6]).toBe('Doh is G');
    expect(withoutTextLine(SONG, 6)).not.toContain('Doh is F');
  });
});

describe('who sings a row', () => {
  it('gives a row to another part, its notes kept, and knows a solo sung by one part', () => {
    const text = 'S  d :r |m :f |\nW  Bless-ing and\nA  s1 :t1 |d :r |';
    const next = withRowPart(text, 0, 0, 'SoloB');
    expect(next.split('\n')[0]).toBe('SoloB d :r |m :f |');
    const rows = (songPieces(next)[0] as Extract<ReturnType<typeof songPieces>[number], { kind: 'music' }>).rows;
    expect(rows.map((r) => r.part)).toEqual(['SoloB', null, 'A']);
    // Words have no part to change.
    expect(withRowPart(text, 0, 1, 'T')).toBe(text);
  });
});

describe('Sections at a line of music', () => {
  const TWO = 'S  d :r |\n\nS  m :f |\nW  Glo-ry';
  it('starts a section at a line, above a key change there, and changes or takes it off', () => {
    const second = () => songPieces(TWO).findIndex((p, i, all) => p.kind === 'music' && all.slice(0, i).some((q) => q.kind === 'music'));
    const chorus = withSectionBefore(TWO, second(), 'Chorus');
    expect(chorus).toBe('S  d :r |\n\n[Chorus]\nS  m :f |\nW  Glo-ry');
    const pieces = songPieces(chorus);
    const at = pieces.findIndex((p, i) => p.kind === 'music' && i > 0);
    expect(sectionAbove(pieces, at)?.name).toBe('Chorus');
    expect(sectionOf(pieces, at)).toBe('Chorus');
    expect(withSectionBefore(chorus, at, 'Refrain')).toBe('S  d :r |\n\n[Refrain]\nS  m :f |\nW  Glo-ry');
    expect(withSectionBefore(chorus, at, null)).toBe(TWO);
    // Above a key change at the line.
    const keyed = withKeyBefore(TWO, second(), 'F');
    const k = songPieces(keyed).findIndex((p, i, all) => p.kind === 'music' && all.slice(0, i).some((q) => q.kind === 'music'));
    expect(withSectionBefore(keyed, k, 'Chorus')).toBe('S  d :r |\n\n[Chorus]\nDoh is F\nS  m :f |\nW  Glo-ry');
  });

  it('tells a line carrying on a section from one starting it', () => {
    const text = '[Verse]\nS  d :r |\n\nS  m :f |';
    const pieces = songPieces(text);
    const [first, next] = pieces.flatMap((p, i) => (p.kind === 'music' ? [i] : []));
    expect(sectionAbove(pieces, first)?.name).toBe('Verse');
    expect(sectionAbove(pieces, next)).toBeNull();
    expect(sectionOf(pieces, next)).toBe('Verse');
  });
});

describe('The line of music at a line of the text', () => {
  it('is the one holding it, the next one below it, or the last one past the end', () => {
    const text = 'title: Hymn\n[Verse]\nS  d :r |\nA  d :t1 |\n\n[Chorus]\nS  m :f |';
    const pieces = songPieces(text);
    const music = pieces.flatMap((p, i) => (p.kind === 'music' ? [i] : []));
    expect(musicAtLine(pieces, 0)).toBe(music[0]); // the heading: the first line below it
    expect(musicAtLine(pieces, 3)).toBe(music[0]); // its alto row
    expect(musicAtLine(pieces, 5)).toBe(music[1]); // the [Chorus] line: the line it starts
    expect(musicAtLine(pieces, 6)).toBe(music[1]);
    expect(musicAtLine(pieces, 40)).toBe(music[1]);
    expect(musicAtLine(songPieces('title: Empty'), 0)).toBe(-1);
  });
});

describe('Check the whole sheet', () => {
  // The owner, 3 December 2026: the admin checks the whole song at once and publishes; each line with a sheet is
  // checked as Check line by line checks it.
  const LINE_1 = 'S  d :r /m :f | s :- /- :- |\nW  Sing to the Lord, sing';
  const LINE_2 = 'S  m :r /d :- | r :- /- :- |\nW  Al-le-lu-ia, A-men';
  const VERSES = '[Verses]\nSing to the Lord, sing on,\nAlleluia, Amen.';
  const TEXT = `title: Sing\n[Verse]\n${LINE_1}\n\nDoh is G\n${LINE_2}\n\n${VERSES}\n\n`;

  it('checks each line of music in its place, and the verses after the first as line 0', () => {
    expect(versesBlock(TEXT)).toBe(VERSES);
    expect(wholeChecks(TEXT, [{ line: 1 }, { line: 2 }])).toEqual([
      { line: 1, text: LINE_1 },
      { line: 2, text: LINE_2 },
      { line: 0, text: VERSES },
    ]);
  });

  it('checks a sheet’s line with no line of music left to pair as part of the whole song', () => {
    const one = `${LINE_1}\n`;
    expect(versesBlock(one)).toBeNull();
    expect(wholeChecks(one, [{ line: 1 }, { line: 2 }])).toEqual([
      { line: 1, text: LINE_1 },
      { line: 2, text: one },
    ]);
  });
});

describe('moving and removing a line’s rows', () => {
  const text = ['tempo: 80', '', 'S  d :r |', 'A  m :f |', 'B  s :l |', 'W  la la', 'W  B', '', 'S  m :- |'].join('\n');
  it('moves a row of words under the part it’s for', () => {
    expect(withRowMoved(text, 2, 3, 0).split('\n').slice(2, 7)).toEqual(['S  d :r |', 'W  la la', 'A  m :f |', 'B  s :l |', 'W  B']);
    expect(withRowMoved(text, 2, 3, 2)).toBe(text); // already under it
  });
  it('takes out a row of words, or a part with its words', () => {
    expect(withoutRow(text, 2, 4).split('\n').slice(2, 6)).toEqual(['S  d :r |', 'A  m :f |', 'B  s :l |', 'W  la la']);
    expect(withoutRow(text, 2, 2).split('\n').slice(2, 5)).toEqual(['S  d :r |', 'A  m :f |', '']);
  });
  it('takes the whole line with its only row of notes', () => {
    const one = ['S  d :r |', 'W  la la', '', 'S  m :- |'].join('\n');
    expect(withoutRow(one, 0, 0)).toBe('S  m :- |');
  });
});

describe('a verse’s row of words', () => {
  it('keeps its number when its words are changed', () => {
    const text = 'S  d :r | m :- |\nW  1) one two three\nW  2) a b c';
    const p = songPieces(text);
    expect(p[0].kind === 'music' && p[0].rows[2]).toEqual({ part: null, text: 'a b c', verse: 2 });
    expect(withRow(text, 0, 2, 'x  y z')).toBe('S  d :r | m :- |\nW  1) one two three\nW  2) x  y z');
  });
});
