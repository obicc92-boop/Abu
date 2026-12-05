import { describe, expect, it } from '@jest/globals';
import { strToU8, zipSync } from 'fflate';

import { parseSolfa } from '@/solfa';

import { findVoices, musicXmlToSolfa, readMusicXml, syllable, unzipMxl } from '..';

/**
 * A tiny MusicXML writer for tests. A voice is written as "F4/2 A4/1~ R/2",
 * durations in divisions: `~` starts a tie, `^` ends one, `R` is a rest (`H`
 * one the score doesn't print), and `C4+E4/4` is a chord.
 */
interface VoiceSpec {
  voice: string;
  staff?: number;
  notes: string;
  words?: (string | null)[];
}

function noteXml(token: string, voice: string, staff: number, word: string | null | undefined): string {
  const m = token.match(/^([^/]+)\/(\d+)([~^]*)$/);
  if (!m) throw new Error(`bad token ${token}`);
  const [, pitches, dur, ties] = m;
  const tie = (ties.includes('^') ? '<tie type="stop"/>' : '') + (ties.includes('~') ? '<tie type="start"/>' : '');
  const lyric = word
    ? `<lyric number="1"><syllabic>${word.endsWith('-') ? 'begin' : word.startsWith('-') ? 'end' : 'single'}</syllabic><text>${word.replace(/-/g, '')}</text></lyric>`
    : '';
  return pitches
    .split('+')
    .map((p, i) => {
      if (p === 'R' || p === 'H')
        return `<note${p === 'H' ? ' print-object="no"' : ''}><rest/><duration>${dur}</duration><voice>${voice}</voice><staff>${staff}</staff></note>`;
      const pm = p.match(/^([A-G])(#|b)?(\d)$/);
      if (!pm) throw new Error(`bad pitch ${p}`);
      const alter = pm[2] === '#' ? '<alter>1</alter>' : pm[2] === 'b' ? '<alter>-1</alter>' : '';
      return `<note>${i ? '<chord/>' : ''}<pitch><step>${pm[1]}</step>${alter}<octave>${pm[3]}</octave></pitch><duration>${dur}</duration>${tie}<voice>${voice}</voice><staff>${staff}</staff>${i ? '' : lyric}</note>`;
    })
    .join('');
}

function measureXml(voices: VoiceSpec[], length: number): string {
  return voices
    .map((v, i) => {
      const tokens = v.notes.trim().split(/\s+/);
      const body = tokens.map((t, k) => noteXml(t, v.voice, v.staff ?? 1, v.words?.[k])).join('');
      return (i ? `<backup><duration>${length}</duration></backup>` : '') + body;
    })
    .join('');
}

interface PartSpec {
  name: string;
  attributes: string;
  /** One list of voices per bar, plus the bar's length in divisions; `extra` goes at the bar's start. */
  bars: { voices: VoiceSpec[]; length: number; implicit?: boolean; extra?: string }[];
}

function scoreXml(parts: PartSpec[], head = ''): string {
  const list = parts.map((p, i) => `<score-part id="P${i + 1}"><part-name>${p.name}</part-name></score-part>`).join('');
  const body = parts
    .map(
      (p, i) =>
        `<part id="P${i + 1}">` +
        p.bars
          .map(
            (b, bi) =>
              `<measure number="${bi}"${b.implicit ? ' implicit="yes"' : ''}>${bi === 0 ? `<attributes>${p.attributes}</attributes>` : ''}${b.extra ?? ''}${measureXml(b.voices, b.length)}</measure>`,
          )
          .join('') +
        `</part>`,
    )
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0">${head}<part-list>${list}</part-list>${body}</score-partwise>`;
}

// A hymn as printed in hymn books: soprano and alto on the top staff, tenor and bass below, in B♭ and 3/4 with a pickup.
const HYMN = scoreXml(
  [
    {
      name: 'Hymn',
      attributes:
        '<divisions>2</divisions><key><fifths>-2</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time><staves>2</staves>' +
        '<clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>',
      bars: [
        {
          implicit: true,
          length: 2,
          voices: [
            { voice: '1', notes: 'F4/2', words: ['All'] },
            { voice: '2', notes: 'D4/2' },
            { voice: '5', staff: 2, notes: 'Bb3/2' },
            { voice: '6', staff: 2, notes: 'Bb2/2' },
          ],
        },
        {
          length: 6,
          voices: [
            { voice: '1', notes: 'Bb4/2 A4/1 G4/1 F4/2', words: ['peo-', '-ple', null, 'that'] },
            { voice: '2', notes: 'D4/2 Eb4/2 C4/2' },
            { voice: '5', staff: 2, notes: 'F3/6' },
            { voice: '6', staff: 2, notes: 'Bb2/2 G2/2 F2/2' },
          ],
        },
        {
          length: 6,
          voices: [
            { voice: '1', notes: 'G4/2 F4/4~', words: ['on', 'earth'] },
            { voice: '2', notes: 'Eb4/2 D4/4~' },
            { voice: '5', staff: 2, notes: 'Bb3/6' },
            { voice: '6', staff: 2, notes: 'Eb3/2 F2/4' },
          ],
        },
        {
          length: 6,
          voices: [
            { voice: '1', notes: 'F4/2^ R/2 R/2' },
            { voice: '2', notes: 'D4/2^ R/4' },
            { voice: '5', staff: 2, notes: 'Bb3/2 R/4' },
            { voice: '6', staff: 2, notes: 'Bb2/2 R/4' },
          ],
        },
      ],
    },
  ],
  '<work><work-title>Old Hundredth</work-title></work><identification><creator type="composer">Louis Bourgeois</creator></identification>',
);

describe('a hymn on two staves', () => {
  const out = musicXmlToSolfa(HYMN);

  it('finds the four voices from the staves and voices', () => {
    expect(out.parts).toEqual(['S', 'A', 'T', 'B']);
    expect(out.layout).toBe('1 part, 4 lines');
  });

  it('writes the sol-fa: a one-beat pickup, quavers, a tie over the barline and words under the soprano', () => {
    expect(out.text).toBe(
      [
        'title: Old Hundredth',
        'composer: Louis Bourgeois',
        'key: Bb',
        'time: 3/4',
        '',
        // From the B♭ above middle C, where the owner's sheets put it; the bass's low G and F two octaves below.
        'S  s1 | d :t1.l1 :s1 | l1 :s1 :- | - : : |',
        'W  All peo-ple _ that on earth',
        'A  m1 | m1 :f1 :r1 | f1 :m1 :- | - : : |',
        'T  d | s1 :- :- | d :- :- | d : : |',
        'B  d1 | d1 :l2 :s2 | f1 :s2 :- | d1 : : |',
        '',
      ].join('\n'),
    );
  });

  it("reads back as exactly the score's notes, with nothing to report", () => {
    expect(out.mismatches).toEqual([]);
    expect(out.verified).toBe(true);
    expect(out.problems).toEqual([]);
    expect(out.bars).toBe(4);
    // The tied F is one note of three beats: beat 2 of bar 2 (after the one-beat pickup and bar 1) to the end of bar 3's first beat.
    expect(out.planned.S.at(-1)).toEqual({ start: 5, dur: 3, midi: 65 });
  });
});

describe('a pickup the file doesn’t mark', () => {
  // MuseScore marks a short first bar only when it's left out of the bars' count; O Come, All Ye Faithful's "O"
  // filled a whole bar of rests in sol-fa (1 December 2026).
  const unmarked = HYMN.replace(' implicit="yes"', '');

  it('is still a pickup: the same sol-fa as when it is marked', () => {
    expect(unmarked).not.toContain('implicit');
    expect(musicXmlToSolfa(unmarked).text).toBe(musicXmlToSolfa(HYMN).text);
  });

  it('only the first bar: a short bar later on is still a whole bar', () => {
    const later = scoreXml([
      {
        name: 'Voice',
        attributes: '<divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef>',
        bars: [
          { length: 4, voices: [{ voice: '1', notes: 'C5/4' }] },
          { length: 1, voices: [{ voice: '1', notes: 'D5/1' }] },
          { length: 4, voices: [{ voice: '1', notes: 'E5/4' }] },
        ],
      },
    ]);
    expect(musicXmlToSolfa(later).text.split('\n').filter((l) => l.startsWith('S '))).toEqual(["S  d' :- :- :- | r' : : : | m' :- :- :- |"]);
  });
});

describe('four named parts', () => {
  const part = (name: string, clef: string, notes: string): PartSpec => ({
    name,
    attributes: `<divisions>12</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef>${clef}</clef>`,
    bars: [{ length: 48, voices: [{ voice: '1', notes }] }],
  });
  const G = '<sign>G</sign><line>2</line>';
  const xml = scoreXml([
    part('Tenor', `${G}<clef-octave-change>-1</clef-octave-change>`, 'E3/24 G3/24'),
    part('Soprano', G, 'C5/4 D5/4 E5/4 F5/12 G5/3 A5/3 B5/6 C6/12'),
    part('Bass', '<sign>F</sign><line>4</line>', 'C3/12 R/12 G2/24'),
    part('Alto', G, 'C4/48'),
  ]);
  const out = musicXmlToSolfa(xml);

  it('trusts the names, in S A T B order', () => {
    expect(out.layout).toBe('named parts');
    expect(out.parts).toEqual(['S', 'A', 'T', 'B']);
  });

  it('writes triplets as thirds, semiquavers as quarters, rests as empty beats and octaves with marks', () => {
    expect(out.text.split('\n').slice(3, 7)).toEqual([
      "S  d'.r'.m' :f' :s',l'.t' :d'' |",
      'A  d :- :- :- |',
      'T  m :- :s :- |',
      'B  d : :s1 :- |',
    ]);
    expect(out.verified).toBe(true);
  });
});

describe('a named part that splits', () => {
  const part = (name: string, clef: string, voices: { voice: string; notes: string }[]): PartSpec => ({
    name,
    attributes: `<divisions>1</divisions><key><fifths>0</fifths></key><time><beats>2</beats><beat-type>4</beat-type></time><clef>${clef}</clef>`,
    bars: [{ length: 2, voices }],
  });
  const G = '<sign>G</sign><line>2</line>';
  const F = '<sign>F</sign><line>4</line>';
  const xml = scoreXml([
    part('Soprano', G, [{ voice: '1', notes: 'E5/1 C5+E5/1' }]),
    part('Alto', G, [{ voice: '1', notes: 'C5/2' }]),
    part('Tenor', `${G}<clef-octave-change>-1</clef-octave-change>`, [{ voice: '1', notes: 'G3/2' }]),
    // The basses split: the upper ones on the alto's tune an octave down, the rest holding low doh.
    part('Bass', F, [
      { voice: '1', notes: 'C4/1 B3/1' },
      { voice: '2', notes: 'C3/2' },
    ]),
  ]);

  it('is still its voice: the bass its lower line, the others their upper', () => {
    const { lines, layout } = findVoices(readMusicXml(xml));
    expect(layout).toBe('named parts');
    expect(lines.map((l) => [l.part, l.notes.map((n) => n.midi)])).toEqual([
      ['S', [76, 76]],
      ['A', [72]],
      ['T', [55]],
      ['B', [48]],
    ]);
  });

  it('leaves out a part for instruments', () => {
    const withBrass = scoreXml([part('Trombone', F, [{ voice: '1', notes: 'C3/2' }]), part('Soprano', G, [{ voice: '1', notes: 'C5/2' }])]);
    expect(findVoices(readMusicXml(withBrass)).lines.map((l) => l.part)).toEqual(['S']);
  });
});

describe('key changes', () => {
  const xml = scoreXml([
    {
      name: 'Melody',
      attributes: '<divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef>',
      bars: [
        { length: 4, voices: [{ voice: '1', notes: 'C4/1 D4/1 E4/1 F4/1' }] },
        { length: 4, extra: '<attributes><key><fifths>1</fifths></key></attributes>', voices: [{ voice: '1', notes: 'G4/4' }] },
      ],
    },
  ]);

  it('starts a new line with the new key, moving doh to the nearest G (below), as the player does', () => {
    const out = musicXmlToSolfa(xml);
    expect(out.text).toBe(['key: C', 'time: 4/4', '', 'S  d :r :m :f |', '', 'Doh is G', "S  d' :- :- :- |", ''].join('\n'));
    expect(out.lines.map((l) => [l.bars, l.key])).toEqual([
      [[0], undefined],
      [[1], 'G'],
    ]);
    expect(out.verified).toBe(true);
  });
});

describe('doh in A♭ to B', () => {
  const melody = (notes: string[]) =>
    musicXmlToSolfa(
      scoreXml([
        {
          name: 'Melody',
          attributes: '<divisions>1</divisions><key><fifths>-2</fifths></key><time><beats>2</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef>',
          bars: notes.map((n) => ({ length: 2, voices: [{ voice: '1', notes: n }] })),
        },
      ]),
    );
  const row = (out: { text: string }) => out.text.split('\n').find((l) => l.startsWith('S '));

  it('writes a tune from the doh above middle C, as most of the sheets do', () => {
    const out = melody(['F4/1 F4/1', 'Bb4/1 Bb4/1', 'A4/1 G4/1', 'F4/2']);
    expect(row(out)).toBe('S  s1 :s1 | d :d | t1 :l1 | s1 :- |');
    expect(out.verified).toBe(true);
  });

  it('writes one too high to be played from there from the doh below, as the player reads it', () => {
    const out = melody(['F5/1 F5/1', 'Bb5/1 Bb5/1', 'A5/1 G5/1', 'F5/2']);
    expect(row(out)).toBe("S  s' :s' | d'' :d'' | t' :l' | s' :- |");
    expect(out.verified).toBe(true);
  });
});

describe('a note running over a beat', () => {
  it('is held on the beat, not struck again (two dotted crotchets in 3/4)', () => {
    const out = musicXmlToSolfa(
      scoreXml([
        {
          name: 'Melody',
          attributes: '<divisions>2</divisions><key><fifths>0</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef>',
          bars: [{ length: 6, voices: [{ voice: '1', notes: 'G4/3 E4/3' }] }],
        },
      ]),
    );
    expect(out.text.split('\n').filter((l) => l.startsWith('S '))).toEqual(['S  s :-.m :- |']);
    expect(out.problems).toEqual([]);
    expect(out.verified).toBe(true);
  });
});

describe('what a score marks besides its notes', () => {
  const C = '<divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef>';
  const words = (w: string) => `<direction><direction-type><words>${w}</words></direction-type></direction>`;
  const slurred = (xml: string) =>
    xml
      .replace('<pitch><step>E</step><octave>4</octave></pitch><duration>2</duration>', '$&<notations><slur type="start" number="1"/></notations>')
      .replace('<pitch><step>F</step><octave>4</octave></pitch><duration>2</duration>', '$&<notations><slur type="stop" number="1"/></notations>');
  const xml = slurred(
    scoreXml([
      {
        name: 'Soprano',
        attributes: C,
        bars: [
          {
            length: 8,
            extra:
              '<direction><direction-type><words>Andante</words></direction-type><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>72</per-minute></metronome></direction-type></direction>' +
              '<direction><direction-type><dynamics><p/></dynamics></direction-type></direction>' +
              '<barline location="left"><repeat direction="forward"/></barline>',
            voices: [{ voice: '1', notes: 'C4/2 D4/2 E4/2 F4/2', words: ['Glo-', '-ry', 'to', null] }],
          },
          {
            length: 8,
            extra: '<direction><direction-type><rehearsal>Chorus</rehearsal></direction-type></direction><direction><direction-type><wedge type="crescendo"/></direction-type><offset>4</offset></direction>',
            voices: [{ voice: '1', notes: 'G4/8', words: ['God'] }],
          },
          {
            length: 8,
            extra: '<barline location="left"><ending number="1" type="start"/></barline>' + words('D.S. al Coda') + '<barline location="right"><repeat direction="backward"/></barline>',
            voices: [{ voice: '1', notes: 'G4/8' }],
          },
        ],
      },
      {
        name: 'Alto',
        attributes: C,
        bars: [
          { length: 8, extra: '<direction><direction-type><dynamics><mf/></dynamics></direction-type></direction>', voices: [{ voice: '1', notes: 'C4/8', words: ['Glo-'] }] },
          { length: 8, voices: [{ voice: '1', notes: 'C4/8', words: ['-ry'] }] },
          { length: 8, voices: [{ voice: '1', notes: 'C4/8' }] },
        ],
      },
    ]),
  );

  it('writes dynamics in their own part, the tempo at the top, repeats, jumps, slurs and a section', () => {
    const out = musicXmlToSolfa(xml);
    expect(out.tempo).toBe('Andante M. 72');
    expect(out.text).toContain('tempo: Andante M. 72');
    expect(out.text.split('\n').filter((l) => /^(S|A|W)\s|^\[/.test(l))).toEqual([
      'S  {p}{|:}d :r :(m :f) |',
      'W  Glo-ry to',
      'A  {mf}d :- :- :- |',
      'W  Glo-',
      '[Chorus]',
      'S  s :- :{<}- :- | {1.}s :- :- :- {D.S. al Coda} {:|} |',
      'W  God',
      'A  d :- :- :- | d :- :- :- |',
      'W  ry',
    ]);
    expect(out.lines.map((l) => [l.bars, l.section])).toEqual([
      [[0], undefined],
      [[1, 2], 'Chorus'],
    ]);
    expect(out.mismatches).toEqual([]);
  });

  it('keeps the lines of music the sheet set, when told them', () => {
    const out = musicXmlToSolfa(xml, { systems: [[0, 1], [2]] });
    expect(out.lines.map((l) => l.bars)).toEqual([[0, 1], [2]]);
    expect(out.lines[0].section).toBe('Chorus');
    expect(out.verified).toBe(true);
  });
});

describe('chords on one stem', () => {
  const xml = scoreXml([
    {
      name: 'Choir',
      attributes:
        '<divisions>1</divisions><key><fifths>0</fifths></key><time><beats>2</beats><beat-type>4</beat-type></time><staves>2</staves>' +
        '<clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>',
      bars: [
        {
          length: 2,
          voices: [
            { voice: '1', notes: 'C4+E4/1 B3+D4/1' },
            { voice: '5', staff: 2, notes: 'C3+G3/1 G2+G3/1' },
          ],
        },
      ],
    },
    { name: 'Piano', attributes: '<divisions>1</divisions><clef><sign>G</sign><line>2</line></clef>', bars: [{ length: 2, voices: [{ voice: '1', notes: 'C6/2' }] }] },
  ]);

  it('keeps a held note in its line while the other part moves on the stem', () => {
    // As the Doxology's last bar is written: the bass holds D3 a beat while the tenor sings D4 then C4.
    const held = scoreXml([
      {
        name: 'Choir',
        attributes: '<divisions>2</divisions><key><fifths>0</fifths></key><time><beats>2</beats><beat-type>4</beat-type></time><clef><sign>F</sign><line>4</line></clef>',
        bars: [{ length: 4, voices: [{ voice: '1', notes: 'D3/2 G2/2' }, { voice: '1', notes: 'D4/1 C4/1 B3/2' }] }],
      },
    ]);
    const { lines } = findVoices(readMusicXml(held));
    expect(lines.map((l) => [l.part, l.notes.map((n) => [n.start, n.midi])])).toEqual([
      ['T', [[0, 62], [0.5, 60], [1, 59]]],
      ['B', [[0, 50], [1, 43]]],
    ]);
  });

  it('keeps the piano beside the voices as the accompaniment, in beats and from doh', () => {
    expect(musicXmlToSolfa(xml).accompaniment).toEqual({ source: 'score', label: 'Piano', instrument: 'piano', notes: [[0, 2, 24]] });
    // A hymn written for piano alone is the choir's parts, with no accompaniment.
    const pianoOnly = xml.replace('<part-name>Choir</part-name>', '<part-name>Piano RH</part-name>');
    expect(musicXmlToSolfa(pianoOnly).accompaniment).toBeNull();
  });

  it('splits each chord into an upper and a lower voice, leaving the piano out', () => {
    const { lines } = findVoices(readMusicXml(xml));
    expect(lines.map((l) => [l.part, l.notes.map((n) => n.midi)])).toEqual([
      ['S', [64, 62]],
      ['A', [60, 59]],
      ['T', [55, 55]],
      ['B', [48, 43]],
    ]);
  });
});

describe('two voices on a staff that share a stem where they move together', () => {
  // As many hymn uploads are written: the alto a chord note on the soprano's stem, and a voice of its own only
  // where it moves on its own. Its own notes alone left it silent through most of 8 library hymns.
  const xml = scoreXml([
    {
      name: 'Choir',
      attributes: '<divisions>1</divisions><key><fifths>0</fifths></key><time><beats>2</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef>',
      bars: [
        { length: 2, voices: [{ voice: '1', notes: 'C5+E5/1 B4+D5/1' }] },
        { length: 2, voices: [{ voice: '1', notes: 'E5/2' }, { voice: '2', notes: 'C5/1 B4/1' }] },
        { length: 2, voices: [{ voice: '1', notes: 'D5/1 C5/1' }, { voice: '2', notes: 'R/2' }] },
        { length: 2, voices: [{ voice: '1', notes: 'G4/2' }, { voice: '2', notes: 'H/2' }] },
      ],
    },
  ]);

  it("gives the lower voice the chord's bottom note, and a lone note, where it has nothing written; not where it rests", () => {
    const { lines } = findVoices(readMusicXml(xml));
    expect(lines.map((l) => [l.part, l.notes.map((n) => [n.start, n.midi])])).toEqual([
      ['S', [[0, 76], [1, 74], [2, 76], [4, 74], [5, 72], [6, 67]]],
      ['A', [[0, 72], [1, 71], [2, 72], [3, 71], [6, 67]]],
    ]);
  });
});

describe('naming notes', () => {
  it('names raised and lowered notes from how they are spelt', () => {
    expect(syllable(61, 60, 'C', 'C', 1)).toEqual({ name: 'de', octave: 0 });
    expect(syllable(61, 60, 'C', 'D', -1)).toEqual({ name: 'ra', octave: 0 });
    expect(syllable(66, 60, 'C', 'F', 1)).toEqual({ name: 'fe', octave: 0 });
    expect(syllable(68, 60, 'C', 'G', 1)).toEqual({ name: 'se', octave: 0 });
    expect(syllable(68, 60, 'C', 'A', -1)).toEqual({ name: 'lo', octave: 0 });
    expect(syllable(70, 60, 'C', 'B', -1)).toEqual({ name: 'ta', octave: 0 });
    // B natural in F is the raised fourth.
    expect(syllable(71, 65, 'F', 'B', 0)).toEqual({ name: 'fe', octave: 0 });
  });

  it('counts octaves from doh', () => {
    expect(syllable(59, 60, 'C', 'B', 0)).toEqual({ name: 't', octave: -1 });
    expect(syllable(84, 60, 'C', 'C', 0)).toEqual({ name: 'd', octave: 2 });
  });
});

describe('files', () => {
  it('opens a compressed .mxl through its container', () => {
    const zip = zipSync({
      'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="score/hymn.xml"/></rootfiles></container>'),
      'score/hymn.xml': strToU8(HYMN),
    });
    expect(unzipMxl(zip)).toBe(HYMN);
    expect(musicXmlToSolfa(zip).parts).toEqual(['S', 'A', 'T', 'B']);
  });

  it('says plainly what it cannot read', () => {
    expect(() => readMusicXml('<score-timewise/>')).toThrow('timewise');
    expect(() => readMusicXml('<html/>')).toThrow('isn’t MusicXML');
    expect(() => musicXmlToSolfa(scoreXml([{ name: 'Empty', attributes: '<divisions>1</divisions>', bars: [{ length: 4, voices: [{ voice: '1', notes: 'R/4' }] }] }]))).toThrow(
      'No sung or played notes',
    );
  });
});

describe('a file without a time signature, and a bar split at a line break', () => {
  // When I Survey's upload gives no time; its bars hold three crotchets, and its sheet splits a bar between "died,"
  // ending a line and "my" starting the next (the owner, 3 December 2026: "This song is originally on 3/4 time but
  // it's transcribed in 4/4 time"). Read as 4/4, every bar had a beat of rest added, and the split bar three.
  const SURVEY = scoreXml([
    {
      name: 'Melody',
      attributes: '<divisions>1</divisions><key><fifths>0</fifths></key><clef><sign>G</sign><line>2</line></clef>',
      bars: [
        { length: 1, voices: [{ voice: '1', notes: 'C4/1', words: ['When'] }] },
        { length: 3, voices: [{ voice: '1', notes: 'E4/1 F4/1 D4/1', words: ['I', 'sur-', '-vey'] }] },
        { length: 2, voices: [{ voice: '1', notes: 'E4/1 D4/1', words: ['the', 'cross'] }] },
        { length: 1, voices: [{ voice: '1', notes: 'D4/1', words: ['my'] }] },
        { length: 3, voices: [{ voice: '1', notes: 'G4/2 A4/1', words: ['rich', 'gain'] }] },
        { length: 2, voices: [{ voice: '1', notes: 'C4/2', words: ['pride'] }] },
      ],
    },
  ]);

  it('takes the time its bars are filled to, and writes the split bar as the sheet has it, read as one bar', () => {
    const out = musicXmlToSolfa(SURVEY, { systems: [[0, 1, 2], [3, 4, 5]] });
    expect(out.time).toBe('3/4');
    expect(out.text).toContain('time: 3/4');
    expect(out.text.split('\n').filter((l) => l.startsWith('S '))).toEqual(['S  d | m :f :r | m :r |', 'S  r | s :- :l | d :- |']);
    expect(out.text.split('\n').filter((l) => l.startsWith('W '))).toEqual(['W  When I sur-vey the cross', 'W  my rich gain pride']);
    expect(out.problems).toEqual([]);
    expect(readMusicXml(SURVEY).times).toEqual([{ at: 0, beats: 3, beatType: 4, guessed: true }]);
    // The halves make one bar: no bar is short, and every note is where it sounds.
    const song = parseSolfa(out.text, { time: out.time });
    expect(song.errors).toEqual([]);
    expect(song.events.S.map((e) => e.start)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 9, 10]);
  });

  it('reads a split bar only at a line break: inside a line, two short bars are still short', () => {
    const song = parseSolfa('time: 3/4\nS  d | m :f :r | m :r | r | s :- :l | d :- |');
    expect(song.errors.map((e) => e.message)).toEqual(['Soprano, bar 3 has 2 beats; 3/4 needs 3.', 'Soprano, bar 4 has 1 beat; 3/4 needs 3.']);
  });

  it('takes a time written on each half of a split bar for no change of time', () => {
    // Many hymn uploads (the Open Hymnal's among them, 5 December 2026) write a 4/4 bar split at a line break as a 3/4
    // bar and a 1/4 bar, then 4/4 again: read as changes of time, the song was refused ("the time signature changes").
    const time = (beats: number) => `<attributes><time><beats>${beats}</beats><beat-type>4</beat-type></time></attributes>`;
    const xml = scoreXml([
      {
        name: 'Melody',
        attributes: `<divisions>1</divisions><key><fifths>0</fifths></key>${time(4).replace(/<\/?attributes>/g, '')}<clef><sign>G</sign><line>2</line></clef>`,
        bars: [
          { length: 4, voices: [{ voice: '1', notes: 'C4/1 D4/1 E4/1 F4/1', words: ['a', 'b', 'c', 'd'] }] },
          { length: 3, extra: time(3), voices: [{ voice: '1', notes: 'G4/2 E4/1', words: ['e', 'f'] }] },
          { length: 1, extra: time(1), voices: [{ voice: '1', notes: 'E4/1', words: ['g'] }] },
          { length: 4, extra: time(4), voices: [{ voice: '1', notes: 'C4/4', words: ['h'] }] },
        ],
      },
    ]);
    expect(readMusicXml(xml).times.map(({ at, beats, beatType }) => ({ at, beats, beatType }))).toEqual([{ at: 0, beats: 4, beatType: 4 }]);
    const out = musicXmlToSolfa(xml, { systems: [[0, 1], [2, 3]] });
    expect(out.problems).toEqual([]);
    expect(out.time).toBe('4/4');
    expect(out.text.split('\n').filter((l) => l.startsWith('S '))).toEqual(['S  d :r :m :f | s :- :m |', 'S  m | d :- :- :- |']);
    const song = parseSolfa(out.text, { time: out.time });
    expect(song.errors).toEqual([]);
    expect(song.events.S.map((e) => e.start)).toEqual([0, 1, 2, 3, 4, 6, 7, 8]);
  });

  it('keeps a real change of time', () => {
    const time = (beats: number) => `<attributes><time><beats>${beats}</beats><beat-type>4</beat-type></time></attributes>`;
    const xml = scoreXml([
      {
        name: 'Melody',
        attributes: `<divisions>1</divisions><key><fifths>0</fifths></key>${time(4).replace(/<\/?attributes>/g, '')}<clef><sign>G</sign><line>2</line></clef>`,
        bars: [
          { length: 4, voices: [{ voice: '1', notes: 'C4/4' }] },
          { length: 3, extra: time(3), voices: [{ voice: '1', notes: 'D4/3' }] },
          { length: 3, voices: [{ voice: '1', notes: 'E4/3' }] },
        ],
      },
    ]);
    expect(readMusicXml(xml).times.map(({ at, beats }) => ({ at, beats }))).toEqual([
      { at: 0, beats: 4 },
      { at: 4, beats: 3 },
    ]);
  });
});

describe('men’s voices in four lines', () => {
  // It Is Well "arranged for male voices: 2 tenor 2 bass" (the owner, 3 December 2026): four parts named "Tenor",
  // "Tenor", "Bass", "Bass" came out as one tenor and one bass.
  const tenorClef = '<clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef>';
  const bassClef = '<clef><sign>F</sign><line>4</line></clef>';
  const part = (name: string, clef: string, notes: string): PartSpec => ({
    name,
    attributes: `<divisions>1</divisions><key><fifths>0</fifths></key><time><beats>2</beats><beat-type>4</beat-type></time>${clef}`,
    bars: [{ length: 2, voices: [{ voice: '1', notes, words: ['Peace', 'peace'] }] }],
  });

  it('keeps every line of parts that share a voice’s name, numbered', () => {
    const out = musicXmlToSolfa(scoreXml([part('Tenor', tenorClef, 'E4/1 G4/1'), part('Tenor', tenorClef, 'C4/1 E4/1'), part('Bass', bassClef, 'G3/1 C4/1'), part('Bass', bassClef, 'C3/1 C3/1')]));
    expect(out.parts).toEqual(['T1', 'T2', 'B1', 'B2']);
    expect(parseSolfa(out.text, { time: out.time }).parts).toEqual(['T1', 'T2', 'B1', 'B2']);
  });

  it('reads two men’s staves of two voices each as TTBB', () => {
    const out = musicXmlToSolfa(
      scoreXml([
        {
          name: 'Men',
          attributes: `<divisions>1</divisions><key><fifths>0</fifths></key><time><beats>2</beats><beat-type>4</beat-type></time><staves>2</staves>${tenorClef.replace('<clef>', '<clef number="1">')}${bassClef.replace('<clef>', '<clef number="2">')}`,
          bars: [
            {
              length: 2,
              voices: [
                { voice: '1', staff: 1, notes: 'E4/1 G4/1', words: ['Peace', 'peace'] },
                { voice: '2', staff: 1, notes: 'C4/1 E4/1' },
                { voice: '5', staff: 2, notes: 'G3/1 C4/1' },
                { voice: '6', staff: 2, notes: 'C3/1 C3/1' },
              ],
            },
          ],
        },
      ]),
    );
    expect(out.parts).toEqual(['T1', 'T2', 'B1', 'B2']);
  });

  it('reads a bar shared between a verse and its refrain as one bar', () => {
    const song = parseSolfa('time: 4/4\nT  s | s :- :f :m | d :- |\nW  When peace like a soul.\n\n[Refrain]\nT  s :s | s :- :- :- |\nW  It is well');
    expect(song.errors).toEqual([]);
  });
});
