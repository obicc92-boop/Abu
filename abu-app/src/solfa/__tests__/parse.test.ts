import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

import { DEMO_SONGS, EKELE, GRACE, OLD100 } from '../../data/demo-songs';
import { readExpression } from '../expressions';
import { parseKey, parseSolfa, partName, partPlural, type ParseOptions, type ParsedSong } from '..';

const parse = (lines: string[], opts: ParseOptions = { time: '4/4' }): ParsedSong => parseSolfa(lines.join('\n'), opts);
const messages = (issues: { message: string }[]) => issues.map((i) => i.message);
const notes = (song: ParsedSong, part = 'S') => song.events[part].map((e) => [e.start, e.dur, e.deg, e.oct]);

describe('demo songs from the prototype', () => {
  it('Old Hundredth: four parts, 12 bars, words on the soprano, no problems', () => {
    const song = parseSolfa(OLD100, { time: '4/4', key: 7 });
    expect(song.errors).toEqual([]);
    expect(song.warnings).toEqual([]);
    expect(song.parts).toEqual(['S', 'A', 'T', 'B']);
    expect(song.sections.map((s) => s.name)).toEqual(['Verse 1']);
    expect(song.bars).toBe(12);
    expect(song.total).toBe(48);
    expect(song.meta.key).toEqual({ semitone: 7, name: 'G' });
    // "d :- /d :t1": d held for two beats, then d, then low t.
    expect(notes(song).slice(0, 3)).toEqual([
      [0, 2, 0, 0],
      [2, 1, 0, 0],
      [3, 1, 11, -1],
    ]);
    expect(song.events.B[0]).toMatchObject({ start: 0, dur: 2, deg: 0, oct: -1, text: 'd1', bar: 1 });
    expect(song.sections[0].lyrics.S).toMatchObject({ 0: 'All', 2: 'peo-', 3: 'ple', 8: 'dwell,' });
    expect(song.events.S[0].lyric).toBe('All');
  });

  it('Ekele Diri Chukwu: verse and chorus', () => {
    const song = parseSolfa(EKELE, { time: '4/4', key: 5 });
    expect(song.errors).toEqual([]);
    expect(song.warnings).toEqual([]);
    expect(song.sections.map((s) => [s.name, s.start, s.beats, s.firstBar])).toEqual([
      ['Verse', 0, 16, 1],
      ['Chorus', 16, 8, 5],
    ]);
    expect(song.bars).toBe(6);
    expect(song.sections[1].lyrics.S[16]).toBe('Al-');
  });

  it('Amazing Grace: 3/4 with a one-beat pickup and melismas', () => {
    const song = parseSolfa(GRACE, { time: '3/4', key: 7 });
    expect(song.errors).toEqual([]);
    expect(song.warnings).toEqual([]);
    expect(song.beatsPerBar).toBe(3);
    expect(song.bars).toBe(8);
    expect(song.total).toBe(22);
    expect(notes(song).slice(0, 4)).toEqual([
      [0, 1, 7, -1],
      [1, 2, 0, 0],
      [3, 0.5, 4, 0],
      [3.5, 0.5, 0, 0],
    ]);
    // "A-maz-ing - grace": the lone "-" carries "ing" over the second half of beat 3.
    expect(song.sections[0].lyrics.S).toMatchObject({ 0: 'A-', 1: 'maz-', 3: 'ing', 4: 'grace', 6: 'how' });
  });

  it('every demo song parses with its own key and time', () => {
    for (const s of DEMO_SONGS) {
      expect(parseSolfa(s.solfa, { time: s.time, key: s.key }).errors).toEqual([]);
    }
  });
});

describe('the example in docs/solfa-format.md', () => {
  const doc = fs.readFileSync(path.join(__dirname, '../../../../docs/solfa-format.md'), 'utf8');
  const example = doc.split('## Example')[1].split('```')[1].replace(/^\n/, '');

  it('parses cleanly, headers included', () => {
    const song = parseSolfa(example);
    expect(song.errors).toEqual([]);
    expect(song.warnings).toEqual([]);
    expect(song.meta).toMatchObject({
      title: 'Morning Song',
      composer: 'Example Composer',
      key: { semitone: 7, name: 'G' },
      time: '4/4',
      timeSource: 'text',
      tempo: { text: '84', bpm: 84 },
    });
    expect(song.parts).toEqual(['S', 'A', 'T', 'B']);
    expect(song.sections.map((s) => s.name)).toEqual(['Verse', 'Chorus']);
    expect(song.bars).toBe(5);
  });
});

describe('format table: key', () => {
  it.each([
    ['D', 2, 'D'],
    ['Eb', 3, 'E♭'],
    ['E♭', 3, 'E♭'],
    ['e flat', 3, 'E♭'],
    ['F#', 6, 'F♯'],
    ['Bb', 10, 'B♭'],
    ['Doh is D', 2, 'D'],
    ['Key: F', 5, 'F'],
    ['A minor', 0, 'C'],
    ['Am', 0, 'C'],
  ])('reads %s', (text, semitone, name) => {
    expect(parseKey(text)).toEqual({ semitone, name });
  });

  it('rejects things that are not keys', () => {
    expect(parseKey('H')).toBeNull();
    expect(parseKey('')).toBeNull();
  });

  it.each([['key: D'], ['Doh is D'], ['Key D'], ['key: Doh is D'], ['KEY: d']])('accepts the line “%s”', (line) => {
    const song = parse([line, 'S  d :r /m :f |']);
    expect(song.meta.key).toEqual({ semitone: 2, name: 'D' });
    expect(song.errors).toEqual([]);
  });

  it('uses the song record’s key when the text has none, and the text’s key over it', () => {
    expect(parse(['S  d :r /m :f |'], { time: '4/4', key: 7 }).meta.key?.name).toBe('G');
    expect(parse(['S  d :r /m :f |'], { time: '4/4', key: 'Eb' }).meta.key?.name).toBe('E♭');
    expect(parse(['key: F', 'S  d :r /m :f |'], { time: '4/4', key: 7 }).meta.key?.name).toBe('F');
  });

  it('reports a key it can’t read', () => {
    const song = parse(['key: Z', 'S  d :r /m :f |']);
    expect(messages(song.errors)).toEqual(['Line 1: “Z” isn’t a key SolfaScores knows. Write it like “key: E♭” or “Doh is D”.']);
  });
});

describe('format table: time', () => {
  it('reads “time: 3/4”', () => {
    const song = parse(['time: 3/4', 'S  d :r :m | f :- :- |'], {});
    expect(song.meta).toMatchObject({ time: '3/4', timeSource: 'text' });
    expect(song.beatsPerBar).toBe(3);
    expect(song.errors).toEqual([]);
  });

  it('reads “Time: 4” as sheets write it', () => {
    expect(parse(['Time: 4', 'S  d :r /m :f |'], {}).meta.time).toBe('4/4');
    expect(parse(['time: 6', 'S  d :r :m /f :s :l |'], {}).meta.time).toBe('6/8');
  });

  it('falls back to the song record’s time', () => {
    expect(parse(['S  d :r :m | f :- :- |'], { time: '3/4' }).meta).toMatchObject({ time: '3/4', timeSource: 'option' });
  });

  it('guesses from the bars when no time is given, and says so', () => {
    const song = parse(['S  s1 | d :- :m | r :d :r | m :- :- |'], {});
    expect(song.meta).toMatchObject({ time: '3/4', timeSource: 'guess' });
    expect(song.errors).toEqual([]);
    expect(messages(song.warnings)).toEqual(['No time given, so SolfaScores guessed 3/4 from the bars. Add “time: 3/4” if that’s right.']);
  });

  it('reports a time it can’t read', () => {
    expect(messages(parse(['time: fast', 'S  d :r /m :f |']).errors)).toContain(
      'Line 1: “fast” isn’t a time SolfaScores knows. Write it like “time: 4/4”.',
    );
  });
});

describe('format table: barlines and beats', () => {
  it('“|” separates bars; empty bars from “||” or a closing “|” are ignored', () => {
    const song = parse(['S  | d :r /m :f || s :- /- :- ‖']);
    expect(song.sections[0].bars.S).toEqual([
      ['d', 'r', 'm', 'f'],
      ['s', '-', '-', '-'],
    ]);
    expect(song.bars).toBe(2);
  });

  it('“:” and “/” both separate beats; “/” is just the half-bar accent', () => {
    const song = parse(['S  d :r /m :f |']);
    expect(song.sections[0].bars.S[0]).toHaveLength(4);
    expect(notes(song).map((n) => n[0])).toEqual([0, 1, 2, 3]);
  });

  it('explains when “|” was used for the half-bar accent, as typed sheets do', () => {
    const song = parse(['S  d :r | m :f | s :- | - :- |']);
    expect(messages(song.errors)).toEqual([
      'Soprano, bar 2 has 2 beats; 4/4 needs 4.',
      'Soprano, bar 3 has 2 beats; 4/4 needs 4.',
    ]);
    expect(messages(song.warnings)).toContain('In SolfaScores, “|” is only a barline. For the half-bar accent, use “/”, e.g. “d :r /m :f |”.');
  });
});

describe('format table: rhythm', () => {
  it('half beat: “.” splits a beat in two', () => {
    expect(notes(parse(['S  s.l :- /d :- |']))).toEqual([
      [0, 0.5, 7, 0],
      [0.5, 1.5, 9, 0],
      [2, 2, 0, 0],
    ]);
  });

  it('quarter beat: “,” splits a half beat in two', () => {
    expect(notes(parse(['S  d.,r :r,r.m /f :- |']))).toEqual([
      [0, 0.75, 0, 0],
      [0.75, 0.25, 2, 0],
      [1, 0.25, 2, 0],
      [1.25, 0.25, 2, 0],
      [1.5, 0.5, 4, 0],
      [2, 2, 5, 0],
    ]);
  });

  it('hold: “-” continues the note, across barlines too', () => {
    expect(notes(parse(['S  d :- /- :- |']))).toEqual([[0, 4, 0, 0]]);
    expect(notes(parse(['S  d :r /m :s | - :- /l :- |']))).toEqual([
      [0, 1, 0, 0],
      [1, 1, 2, 0],
      [2, 1, 4, 0],
      [3, 3, 7, 0],
      [6, 2, 9, 0],
    ]);
  });

  it('rest: an empty beat or “x” is silence, and a hold after a rest stays silent', () => {
    expect(notes(parse(['S  d : /x :r |']))).toEqual([
      [0, 1, 0, 0],
      [3, 1, 2, 0],
    ]);
    expect(notes(parse(['S  d :x /- :r |']))).toEqual([
      [0, 1, 0, 0],
      [3, 1, 2, 0],
    ]);
    expect(notes(parse(['S  x.d :- /d :- |']))).toEqual([
      [0.5, 1.5, 0, 0],
      [2, 2, 0, 0],
    ]);
  });
});

describe('format table: octaves', () => {
  it('high: d\' d¹ d’ (one octave), d\'\' d² (two)', () => {
    const song = parse(["S  d' :d¹ /d’ :d'' | d² :- /- :- |"]);
    expect(song.errors).toEqual([]);
    expect(song.events.S.map((e) => e.oct)).toEqual([1, 1, 1, 2, 2]);
  });

  it('low: t1 t₁ (one octave), s2 s₂ (two)', () => {
    const song = parse(['S  t1 :t₁ /s2 :s₂ |']);
    expect(song.errors).toEqual([]);
    expect(notes(song).map((n) => [n[2], n[3]])).toEqual([
      [11, -1],
      [11, -1],
      [7, -2],
      [7, -2],
    ]);
  });

  it('warns when a paper-style “s,” low mark is typed, since “,” splits beats in SolfaScores', () => {
    const song = parse(['S  d :s, /d :- |']);
    expect(messages(song.warnings)).toEqual(['Soprano, bar 1: in “s,” the comma splits a half beat. For a low note, write “s1”.']);
  });
});

describe('format table: sharps and flats', () => {
  it('raised de re fe se le; lowered ra ma ta, with ba read as ta', () => {
    const song = parse(['S  de :re /fe :se | le :ra /ma :ta | ba :- /- :- |']);
    expect(song.errors).toEqual([]);
    expect(song.events.S.map((e) => e.deg)).toEqual([1, 3, 6, 8, 10, 1, 3, 10, 10]);
  });
});

describe('format table: key changes', () => {
  const twoLines = (keyLine: string) =>
    parse(['key: G', 'S  d :r /m :f | s :- /- :- |', keyLine, 'S  d :r /m :f | s :- /- :- |']);

  it('a new key: line changes doh from the next bar', () => {
    const song = twoLines('key: D');
    expect(song.errors).toEqual([]);
    expect(song.keyChanges).toEqual([{ beat: 8, key: { semitone: 2, name: 'D' }, pivot: null }]);
  });

  it('a pivot alone works the new key out: s/d from G is D, and doh moves up to the old soh', () => {
    const song = twoLines('key: s/d');
    expect(song.keyChanges).toEqual([{ beat: 8, key: { semitone: 2, name: 'D' }, pivot: { from: 's', to: 'd' }, shift: 7 }]);
    expect(song.warnings).toEqual([]);
  });

  it('a pivot that matches the named key is fine; one that doesn’t gets a warning', () => {
    expect(twoLines('key: D s/d').warnings).toEqual([]);
    expect(messages(twoLines('key: F (s/d)').warnings)).toEqual([
      'Line 3: the pivot s/d moves doh from G to D, not F. Check the key or the pivot.',
    ]);
  });

  it('a key: line at the top of a later section changes key at that section', () => {
    const song = parse(['key: G', '[Verse]', 'S  d :r /m :f |', '[Chorus]', 'key: A', 'S  s :- /- :- |']);
    expect(song.keyChanges.map((k) => [k.beat, k.key?.name])).toEqual([[4, 'A']]);
    expect(song.meta.key?.name).toBe('G');
  });
});

describe('bridge notes', () => {
  // Handel's "Worthy is the Lamb", bar 32: from D to A, each part on its own bridge note.
  const handel = parse([
    'key: D',
    "S  d'=f :f.f /f.s,f :m.r | m.s :l.s,f /s.m,f :s.f,m |",
    'A  : /r=s1 :-.l1,t1 | d.d :d.d /d.d :d.d |',
    'T  m=l1.r :t1.,t1 /d : | .m :f.m,r /m.d,r :m.r,d |',
    'B  : / : | : / : |',
  ]);

  it('reads a bridge note as one note, named in the new key', () => {
    expect(handel.errors).toEqual([]);
    expect(handel.warnings).toEqual([]);
    expect(handel.events.S[0]).toMatchObject({ start: 0, dur: 1, deg: 5, oct: 0, text: "d'=f" });
    expect(handel.events.A[0]).toMatchObject({ start: 2, deg: 7, oct: -1, text: 'r=s1' });
  });

  it('changes key where the first part’s bridge note is, each part at its own', () => {
    expect(handel.keyChanges).toEqual([
      {
        beat: 0,
        key: { semitone: 9, name: 'A' },
        pivot: { from: 'd', to: 'f' },
        shift: 7,
        bridges: { S: { beat: 0, shift: 7 }, T: { beat: 0, shift: 7 }, A: { beat: 2, shift: 7 } },
      },
    ]);
  });

  it('takes spaces around “=” and says how to write a bridge note it can’t read', () => {
    expect(parse(['S  s = d :r /m :f |']).events.S[0].text).toBe('s=d');
    expect(messages(parse(['S  s=q :r /m :f |']).errors)).toEqual([
      'Soprano, bar 1: “s=q” isn’t a bridge note. Write the note’s name in the old key, “=”, then its name in the new key, e.g. “s=d”.',
    ]);
  });

  it('warns when one part’s bridge note goes to another key', () => {
    const song = parse(['key: G', 'S  s=d :r /m :f |', 'A  f=d :r /m :f |']);
    expect(song.keyChanges).toHaveLength(1);
    expect(messages(song.warnings)).toEqual(['Alto, bar 1: the bridge note f=d moves doh to C, not to D (Soprano’s bridge note does). Check the bridge notes.']);
  });

  it('moves every part’s doh the same way when one bridge note leaves off an octave mark', () => {
    const song = parse(['key: G', "S  s=d :r /m :f |", 'A  m :r /s=d :- |', "T  s=d' :t /d' :- |"]);
    expect(song.keyChanges.map((k) => [k.shift, k.bridges])).toEqual([[7, { S: { beat: 0, shift: 7 }, T: { beat: 0, shift: 7 }, A: { beat: 2, shift: 7 } }]]);
  });

  it('treats a key: line naming the key the bridge notes went to as the same change', () => {
    const song = parse(['key: G', 'S  d :r /m :s=d |', 'key: D', 'S  r :- /- :- |']);
    expect(song.keyChanges.map((k) => [k.beat, k.key?.name, k.shift])).toEqual([[3, 'D', 7]]);
  });

  it('with a key: line before the bar, a part with a bridge note changes there, the others at the bar line', () => {
    const song = parse(['key: G', 'S  d :r /m :f |', 'A  d :r /m :f |', 'key: D', 'S  s :f /s=d :r |', 'A  m :- /- :- |']);
    expect(song.warnings).toEqual([]);
    // The bridge note also says how far doh moves for the alto, which has none.
    expect(song.keyChanges).toEqual([{ beat: 4, key: { semitone: 2, name: 'D' }, pivot: null, shift: 7, bridges: { S: { beat: 6, shift: 7 } } }]);
  });

  it('starts a new change for bridge notes more than two bars later', () => {
    const song = parse(['key: C', 'S  s=d :r /m :f | s :- /- :- | s :- /- :- | s :- /- :- |', 'A  d :- /- :- | m :- /- :- | m :- /- :- | s=d :- /- :- |']);
    expect(song.keyChanges.map((k) => [k.beat, k.key?.name])).toEqual([[0, 'G'], [12, 'D']]);
  });
});

describe('format table: parts', () => {
  it('reads Solo plus S A T B, with full names folded to letters', () => {
    const song = parse([
      'Solo     d :r /m :f |',
      'Soprano  d :r /m :f |',
      'alto     d :r /m :f |',
      'Tenor:   d :r /m :f |',
      'b        d :r /m :f |',
    ]);
    expect(song.errors).toEqual([]);
    expect(song.parts).toEqual(['Solo', 'S', 'A', 'T', 'B']);
    expect(song.parts.map(partName)).toEqual(['Solo', 'Soprano', 'Alto', 'Tenor', 'Bass']);
    expect(['S', 'A', 'T', 'B'].map(partPlural)).toEqual(['Sopranos', 'Altos', 'Tenors', 'Basses']);
  });

  it('keeps tenor as written; the octave drop happens at playback', () => {
    const song = parse(['S  d :r /m :f |', 'T  d :r /m :f |']);
    expect(song.events.T).toEqual(song.events.S);
  });

  it('asks for a part name when a line starts with a note', () => {
    expect(messages(parse(['d :r /m :f |']).errors)).toEqual(['Line 1: start the line with a part name, e.g. “S  d :r /m :f |”.', 'Type at least one part line, e.g. “S  d :r /m :f |”.']);
    expect(messages(parse(['| d :r /m :f |']).errors)[0]).toBe('Line 1: start each line with a part name (S, A, T, B, Solo) or W for words.');
  });
});

describe('format table: words', () => {
  it('a W line belongs to the part above it', () => {
    const song = parse(['S  d :r /m :f |', 'W  one two three four', 'A  d :- /m :- |', 'W  five six']);
    expect(song.sections[0].lyrics.S).toEqual({ 0: 'one', 1: 'two', 2: 'three', 3: 'four' });
    expect(song.sections[0].lyrics.A).toEqual({ 0: 'five', 2: 'six' });
  });

  it('a W line with no part above it applies to every part without its own words', () => {
    const song = parse(['[Verse]', 'W  all sing to-geth-er', 'S  d :r /m :f |', 'W  so-pra-no own', 'A  d :r /m :f |', 'B  d :- /m :f |']);
    expect(song.errors).toEqual([]);
    expect(song.sections[0].lyrics.S).toEqual({ 0: 'so-', 1: 'pra-', 2: 'no', 3: 'own' });
    expect(song.sections[0].lyrics.A).toEqual({ 0: 'all', 1: 'sing', 2: 'to-', 3: 'geth-' });
    expect(song.sections[0].lyrics.B).toEqual({ 0: 'all', 2: 'sing', 3: 'to-' });
    // Shared words that run long are reported once, not once per part.
    expect(messages(song.warnings)).toEqual(['Alto in Verse: 5 syllables for 4 notes. Some words won’t show.']);
  });

  it('held notes don’t take a syllable; a lone “-” carries one over another note', () => {
    expect(parse(['S  d :- /m :- |', 'W  Hold on']).sections[0].lyrics.S).toEqual({ 0: 'Hold', 2: 'on' });
    expect(parse(['S  d :r /m :f |', 'W  Glo - ry be']).sections[0].lyrics.S).toEqual({ 0: 'Glo', 2: 'ry', 3: 'be' });
  });

  it('warns when there are more syllables than notes', () => {
    const song = parse(['S  d :r /m :f |', 'W  one two three four five']);
    expect(song.errors).toEqual([]);
    expect(messages(song.warnings)).toEqual(['Soprano, the line from bar 1: 1 syllable too many for its notes. Some words won’t show.']);
  });

  // Owner's request, 29 November 2026: in Worthy is the Lamb a line typed "riches" for "rich-es" took the next
  // line's first words, and every word after it was a note or more away from where its line put it.
  it('keeps each line’s words with that line’s notes, a line short of words or not', () => {
    const song = parse(['S  d :r /m :f |', 'W  one two', '', 'S  s :l /t :d\' |', 'W  five six seven eight']);
    expect(song.events.S.map((e) => e.lyric ?? '')).toEqual(['one', 'two', '', '', 'five', 'six', 'seven', 'eight']);
    expect(song.warnings).toEqual([]);
  });

  it('carries words written past a line’s end on to the next line, before its own', () => {
    // As sheets' lines of words and of music don't always break at the same place.
    const song = parse(['S  d :r /m :f |', 'W  one two three four five', 'S  s :l /t :d\' |', 'W  six seven eight nine']);
    expect(song.events.S.map((e) => e.lyric)).toEqual(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']);
    expect(messages(song.warnings)).toEqual(['Soprano, the line from bar 2: 1 syllable too many for its notes. Some words won’t show.']);
    const alone = parse(['S  d :r /m :f |', 'W  one two three four five six', 'S  s :l /t :d\' |']);
    expect(alone.events.S.map((e) => e.lyric ?? '')).toEqual(['one', 'two', 'three', 'four', 'five', 'six', '', '']);
  });

  it('keeps each part’s words with its own lines, with a part left out of a line', () => {
    // The altos rest through the first line (a soprano solo), so their bars move on; their words stay put.
    const song = parse(['S  d :r /m :f |', 'W  so-lo', '', 'S  s :l /t :d\' |', 'W  all to-geth-er', 'A  m :f /s :l |', 'W  al-tos here']);
    expect(song.events.S.map((e) => e.lyric ?? '')).toEqual(['so-', 'lo', '', '', 'all', 'to-', 'geth-', 'er']);
    expect(song.events.A.map((e) => e.lyric ?? '')).toEqual(['al-', 'tos', 'here', '']);
  });

  it('warns about words under a part’s empty row', () => {
    const song = parse(['S  d :r /m :f |', 'W  one two three four', 'S', 'W  lost words']);
    expect(song.events.S.map((e) => e.lyric)).toEqual(['one', 'two', 'three', 'four']);
    expect(messages(song.warnings)).toEqual(['Line 4: these words have no notes above them, so they won’t show.']);
  });

  it('still runs words written before any part through the section, for every part', () => {
    const song = parse(['W  one two three four five six', 'S  d :r /m :f |', 'S  s :l /t :d\' |']);
    expect(song.events.S.map((e) => e.lyric ?? '')).toEqual(['one', 'two', 'three', 'four', 'five', 'six', '', '']);
  });
});

describe('format table: sections', () => {
  it('reads [Verse], [Chorus], [Coda] with their start beats', () => {
    const song = parse(['[Verse]', 'S  d :r /m :f |', '[Chorus]', 'S  s :- /- :- |', '[Coda]', 'S  d :- /- :- |']);
    expect(song.sections.map((s) => [s.name, s.start])).toEqual([
      ['Verse', 0],
      ['Chorus', 4],
      ['Coda', 8],
    ]);
  });

  it('accepts a bare CHORUS line as on paper, with a nudge to use brackets', () => {
    const song = parse(['S  d :r /m :f |', 'CHORUS', 'S  s :- /- :- |']);
    expect(song.sections.map((s) => s.name)).toEqual(['', 'Chorus']);
    expect(messages(song.warnings)).toEqual(['Line 2: write section names in brackets, e.g. “[Chorus]”.']);
  });

  it('notes a section with nothing in it', () => {
    const song = parse(['[Verse]', 'S  d :r /m :f |', '[Chorus]']);
    expect(song.errors).toEqual([]);
    expect(messages(song.warnings)).toEqual(['“Chorus” has no part lines yet.']);
  });
});

describe('format table: repeats and jumps', () => {
  it('reads {segno} {fine} {ds} and places them on beats', () => {
    const song = parse(['S  {segno} d :r /m :f | s :- /- :- {fine} | {ds} |']);
    expect(song.errors).toEqual([]);
    expect(song.marks).toEqual([
      { name: 'segno', beat: 0 },
      { name: 'fine', beat: 8 },
      { name: 'ds', beat: 8 },
    ]);
    expect(song.sections[0].bars.S[1]).toEqual(['s', '-', '-', '-']);
  });

  it('reads {1.} {2.} and {dc}, with nothing to warn about', () => {
    const song = parse(['S  d :r /m :f | {1.} s :- /- :- {dc} | {2.} d :- /- :- |']);
    expect(song.errors).toEqual([]);
    expect(song.marks.map((m) => [m.name, m.beat])).toEqual([
      ['1.', 4],
      ['dc', 8],
      ['2.', 8],
    ]);
    expect(song.warnings).toEqual([]);
  });

  it('marks shared by several parts appear once; a mark on its own line goes at that point', () => {
    const song = parse(['[Verse]', 'S  d :r /m :f |', 'A  d :r /m :f |', '[Chorus]', '{segno}', 'S  {fine} d :- /- :- |', 'A  {fine} d :- /- :- |']);
    expect(song.marks).toEqual([
      { name: 'segno', beat: 4 },
      { name: 'fine', beat: 4 },
    ]);
  });

  it('warns about marks it doesn’t know but still reads the bar', () => {
    const song = parse(['S  {bis} d :r /m :f |']);
    expect(song.errors).toEqual([]);
    expect(song.events.S).toHaveLength(4);
    expect(messages(song.warnings)).toEqual([
      'Line 1: “{bis}” isn’t a mark SolfaScores knows. Use dynamics like {p} or {ff}, {cresc}, tempo like {Andante} or {M. 72}, {rit}, signs like {pause} or {breath}, or repeats like {segno}, {D.S.}, {D.C. al Fine}, {Fine}, {|:}, {:|}, {1.}, {2.}.',
    ]);
  });
});

describe('format table: tempo', () => {
  it.each([
    ['tempo: 72', { text: '72', bpm: 72 }],
    ['tempo: ♩ = 96', { text: '♩ = 96', bpm: 96 }],
    ['tempo: Adagio', { text: 'Adagio', bpm: 66 }],
    ['tempo: Joyfully', { text: 'Joyfully', bpm: null }],
  ])('reads “%s”', (line, tempo) => {
    expect(parse([line, 'S  d :r /m :f |']).meta.tempo).toEqual(tempo);
  });
});

describe('format table: extra verses', () => {
  it('keeps a [Verses] block as text, split into paragraphs, and keeps reading after it', () => {
    const song = parse([
      'S  d :r /m :f |',
      '[Verses]',
      '2. Sing to the Lord: with cheerful voice',
      'S is not a part line here',
      '',
      '3. Third verse',
      '[Coda]',
      'S  d :- /- :- |',
    ]);
    expect(song.errors).toEqual([]);
    expect(song.extraVerses).toEqual(['2. Sing to the Lord: with cheerful voice\nS is not a part line here', '3. Third verse']);
    expect(song.sections.map((s) => s.name)).toEqual(['', 'Coda']);
  });
});

describe('checks before saving', () => {
  it('names the part and bar when a bar has the wrong number of beats', () => {
    const song = parse(['S  d :r /m :f | s :l /t :d\' | d\' :- /- :- |', "T  d :r /m :f | s :l /t :d' :r' | d' :- /- :- |"]);
    expect(song.errors).toEqual([
      { message: 'Tenor, bar 2 has 5 beats; 4/4 needs 4.', line: 2, part: 'T', bar: 2 },
      { message: 'Tenor has 13 beats but Soprano has 12.', line: 2, part: 'T' },
    ]);
  });

  it('allows a short first bar (pickup) and a short last bar, but not a short bar in between', () => {
    expect(parse(['S  s1 | d :- /m :r | d :- /- |']).errors).toEqual([]);
    expect(messages(parse(['S  d :- /m :r | d :- | m :- /- :- |']).errors)).toEqual(['Soprano, bar 2 has 2 beats; 4/4 needs 4.']);
  });

  it('allows a named section to start with an upbeat (a verse after the chorus), but not an unnamed line or a longer short bar', () => {
    expect(parse(['[Chorus]', 'S  d :- /m :r | d :- /- :- |', '', '[Verse 1]', 'S  s1 | d :- /m :r | d :- /- :- |']).errors).toEqual([]);
    expect(messages(parse(['S  d :- /m :r | d :- /- :- |', '', 'S  s1 | d :- /m :r | d :- /- :- |']).errors)).toEqual(['Soprano, bar 3 has 1 beat; 4/4 needs 4.']);
  });

  it('checks that every part in a section has the same number of bars', () => {
    const song = parse(['[Verse]', 'S  d :r /m :f | s :- /- :- |', 'A  d :r /m :f |']);
    expect(messages(song.errors)).toEqual(['Verse: Alto has 1 bar but Soprano has 2.']);
  });

  it('checks every syllable is a sol-fa note', () => {
    expect(parse(['S  d :q /m :f |']).errors).toEqual([{ message: 'Soprano, bar 1: “q” is not a sol-fa note.', line: 1, part: 'S', bar: 1 }]);
    expect(messages(parse(['S  d :r /m :f3 |']).errors)).toEqual(['Soprano, bar 1: “f3” is not a sol-fa note.']);
  });

  it('asks for at least one part line', () => {
    expect(messages(parseSolfa('').errors)).toEqual(['Type at least one part line, e.g. “S  d :r /m :f |”.']);
    expect(messages(parseSolfa('title: Empty\n# just a comment').errors)).toEqual(['Type at least one part line, e.g. “S  d :r /m :f |”.']);
  });

  it('ignores comments, blank lines, tabs and Windows line endings', () => {
    const song = parseSolfa('# a note to self\r\n\r\nS\td :r /m :f |\r\n', { time: '4/4' });
    expect(song.errors).toEqual([]);
    expect(song.events.S).toHaveLength(4);
  });

  it('numbers bars across sections in the errors and events', () => {
    const song = parse(['[Verse]', 'S  d :r /m :f | s :- /- :- |', '[Chorus]', 'S  d :r /m | s :- /- :- |']);
    expect(messages(song.errors)).toEqual(['Soprano, bar 3 has 3 beats; 4/4 needs 4.']);
    expect(song.events.S.at(-1)?.bar).toBe(4);
  });
});

describe('parts left out of a line of music', () => {
  const satb = (s: string, a: string, t: string, b: string) => `S  ${s}\nA  ${a}\nT  ${t}\nB  ${b}`;
  const full = satb('d :d |r :r |', 's1 :s1 |t1 :t1 |', 'm :m |s :s |', 'd :d |s1 :s1 |');

  it('rest through it, so a soprano solo line keeps every part in step', () => {
    const text = `time: 2/4\n\n${full}\n\nS  m :f |s :- |\nW  Bless-ing and hon-our\n\n${full}`;
    const song = parseSolfa(text);
    expect(song.errors).toEqual([]);
    expect(song.bars).toBe(6);
    // The altos rest through the solo, and come back in with the sopranos.
    const altoStarts = song.events.A.map((e) => e.start);
    expect(altoStarts).toEqual([0, 1, 2, 3, 8, 9, 10, 11]);
    expect(song.events.S.filter((e) => e.start >= 8)[0].start).toBe(8);
  });

  it('a bass solo first seen partway through starts where its line does, and the choir rests through it', () => {
    const text = `time: 2/4\n\n${full}\n\nSoloB d :r |m :- |\n\n${full}`;
    const song = parseSolfa(text);
    expect(song.errors).toEqual([]);
    expect(song.parts).toContain('SoloB');
    expect(song.events.SoloB.map((e) => e.start)).toEqual([4, 5, 6]);
    expect(song.events.T.map((e) => e.start)).toEqual([0, 1, 2, 3, 8, 9, 10, 11]);
  });

  it('keeps a key change at the line it comes before', () => {
    const text = `time: 2/4\n\n${full}\n\nkey: D\nS  m :f |s :- |\n\n${full}`;
    const song = parseSolfa(text, { key: 'C' });
    expect(song.keyChanges.map((k) => k.beat)).toEqual([4]);
  });

  it('leave a song written a whole part at a time as it was', () => {
    const text = 'time: 2/4\nS  d :d |r :r |\nS  m :m |f :f |\nA  s1 :s1 |t1 :t1 |\nA  d :d |r :r |';
    const song = parseSolfa(text);
    expect(song.errors).toEqual([]);
    expect(song.events.A.map((e) => e.start)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('still says so when a part in the line has a bar too few', () => {
    const text = `time: 2/4\n\n${satb('d :d |r :r |', 's1 :s1 |', 'm :m |s :s |', 'd :d |s1 :s1 |')}\n\n${full}`;
    expect(parseSolfa(text).errors.length).toBeGreaterThan(0);
  });
});

describe('musical markings', () => {
  it('reads dynamics in a part’s row, from the beat they’re written before', () => {
    const song = parseSolfa('time: 4/4\nS  {p}d :r /{f}m :f |s :- /{cresc}- :- |\nA  d :d /d :d |d :- /- :- |');
    expect(song.errors).toEqual([]);
    expect(song.expressions.map((e) => [e.kind, e.text, e.part, e.beat])).toEqual([
      ['dynamic', 'p', 'S', 0],
      ['dynamic', 'f', 'S', 2],
      ['cresc', 'cresc.', 'S', 6],
    ]);
    expect(song.expressions[0].level).toBeLessThan(song.expressions[1].level!);
    // The notes are as before.
    expect(song.events.S.map((e) => e.text)).toEqual(['d', 'r', 'm', 'f', 's']);
  });

  it('reads the words too, and tempo for every part wherever it’s written', () => {
    const song = parseSolfa('time: 2/4\n{Andante M. 70}\nS  {pianissimo}d :r |{rit}m :f |{a tempo}s :- |\nA  {fortissimo}d :d |d :d |d :- |');
    const got = song.expressions.map((e) => [e.kind, e.text, e.part, e.beat, e.bpm]);
    expect(got).toContainEqual(['tempo', 'Andante M. 70', null, 0, 70]);
    expect(got).toContainEqual(['dynamic', 'pp', 'S', 0, undefined]);
    expect(got).toContainEqual(['dynamic', 'ff', 'A', 0, undefined]);
    expect(got).toContainEqual(['rit', 'rit.', null, 2, undefined]);
    expect(got).toContainEqual(['atempo', 'a tempo', null, 4, undefined]);
  });

  it('knows the ways sheets print them, and warns about one it doesn’t know', () => {
    expect(readExpression('mf')?.text).toBe('mf');
    expect(readExpression('Mezzo piano')?.text).toBe('mp');
    expect(readExpression('sfz')?.kind).toBe('accent');
    expect(readExpression('Larghetto. M. 79')).toMatchObject({ kind: 'tempo', bpm: 79 });
    expect(readExpression('Allegro')).toMatchObject({ kind: 'tempo', bpm: 126 });
    expect(readExpression('M.M.=96')).toMatchObject({ kind: 'tempo', bpm: 96 });
    expect(readExpression('rall.')?.text).toBe('rall.');
    expect(readExpression('dim')?.kind).toBe('dim');
    expect(readExpression('loudly')).toBeNull();
    const song = parseSolfa('S  {loudly}d :r |m :f |');
    expect(song.warnings.some((w) => w.message.includes('{loudly}'))).toBe(true);
  });

  it('keeps its place when the other parts rest through a solo line', () => {
    const full = 'S  d :d |r :r |\nA  s1 :s1 |t1 :t1 |';
    const song = parseSolfa(`time: 2/4\n\n${full}\n\nA  {p}m :f |s :- |\n\n{f}\n${full}`);
    expect(song.expressions.map((e) => [e.text, e.part, e.beat])).toEqual([
      ['p', 'A', 4],
      ['f', null, 8],
    ]);
  });
});

describe('slurs', () => {
  const sung = (song: ReturnType<typeof parseSolfa>) => song.events.S.map((e) => [e.text, e.lyric ?? '', !!e.slurred]);

  it('give the notes under a slur one syllable, as a sheet’s underline does', () => {
    const song = parseSolfa('time: 2/4\nS  d :r |(m.d) :(r.s) |d :- |\nW  give thanks to Thee, O Lord');
    expect(song.errors).toEqual([]);
    expect(sung(song)).toEqual([
      ['d', 'give', false],
      ['r', 'thanks', false],
      ['m', 'to', false],
      ['d', '', true],
      ['r', 'Thee,', false],
      ['s', '', true],
      ['d', 'O', false],
    ]);
    // Brackets aren't beats: the bars add up as before.
    expect(song.bars).toBe(3);
  });

  it('can run across beats and bar lines', () => {
    const song = parseSolfa('time: 2/4\nS  (s :f |m) :r |d :- |\nW  A-men, a-men');
    expect(song.errors).toEqual([]);
    expect(sung(song)).toEqual([
      ['s', 'A-', false],
      ['f', '', true],
      ['m', '', true],
      ['r', 'men,', false],
      ['d', 'a-', false],
    ]);
  });
});

describe('hairpins, accel. and directions', () => {
  it('reads them', () => {
    expect(readExpression('<')).toMatchObject({ kind: 'cresc', text: '<' });
    expect(readExpression('>')).toMatchObject({ kind: 'dim', text: '>' });
    expect(readExpression('accel.')).toMatchObject({ kind: 'accel', text: 'accel.' });
    // Maestoso is a tempo too (stately, 84), as hymn books use it.
    expect(readExpression('Maestoso')).toMatchObject({ kind: 'tempo', text: 'Maestoso', bpm: 84 });
    expect(readExpression('With feeling')).toMatchObject({ kind: 'direction', text: 'With feeling' });
    expect(readExpression('molto legato')).toMatchObject({ kind: 'direction' });
    // A direction with a metronome mark is a tempo.
    expect(readExpression('Maestoso M. 80')).toMatchObject({ kind: 'tempo', bpm: 80 });
    expect(readExpression('cresc.')?.text).toBe('cresc.');
  });

  it('places them, accel. for every part and a hairpin in its part', () => {
    const song = parseSolfa('time: 2/4\nS  {dolce}d :{<}r |m :{>}f |{accel}s :- |\nA  d :d |d :d |d :- |');
    expect(song.errors).toEqual([]);
    expect(song.expressions.map((e) => [e.kind, e.text, e.part, e.beat])).toEqual([
      ['direction', 'dolce', 'S', 0],
      ['cresc', '<', 'S', 1],
      ['dim', '>', 'S', 3],
      ['accel', 'accel.', null, 4],
    ]);
  });
});

describe('verses printed under the same notes', () => {
  // As a psalm's verses are printed for a cantor (the owner's Laetatus Sum, 5 December 2026): rows of words numbered
  // 1), 2), 3) under one row of notes.
  const song = parse(['S  d :r | m :- | f :m.r | d :- |', 'W  1) one two three four five six', 'W  2) a- b c d e f', 'W  3) x y z'], { time: '2/4' });

  it('give each verse its own syllable on each note', () => {
    expect(song.errors).toEqual([]);
    expect(song.verseCount).toBe(3);
    expect(song.events.S.map((e) => [e.lyric, e.verses?.[2], e.verses?.[3]])).toEqual([
      ['one', 'a-', 'x'],
      ['two', 'b', 'y'],
      ['three', 'c', 'z'],
      ['four', 'd', undefined],
      ['five', 'e', undefined],
      ['six', 'f', undefined],
      [undefined, undefined, undefined],
    ]);
    expect(song.sections[0].verseLyrics?.S[2][0]).toBe('a-');
  });

  it('read a verse’s number however it’s printed, and words after a number-less row as before (more of the same verse)', () => {
    const marks = parse(['S  d :r | m :- |', 'W  (1) one two three', 'W  2. a b c'], { time: '2/4' });
    expect(marks.events.S.map((e) => [e.lyric, e.verses?.[2]])).toEqual([['one', 'a'], ['two', 'b'], ['three', 'c']]);
    const runOn = parse(['S  d :r | m :- |', 'W  one', 'W  two three'], { time: '2/4' });
    expect(runOn.verseCount).toBe(1);
    expect(runOn.events.S.map((e) => e.lyric)).toEqual(['one', 'two', 'three']);
  });
});
