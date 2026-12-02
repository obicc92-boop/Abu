/**
 * Musical markings (owner's request, 21 November 2026: "read the musical languages like Andante, piano,
 * pianissimo… P or PP or forte or fortissimo"; and 2 December 2026: "let's include as much expressions and
 * dynamism as possible and let them reflect while playing… If it's possible let all the musical terms and symbols
 * apply"): what a mark written in braces in a part's row or on a line of its own says, and how it plays.
 *
 * - Dynamics: `{pp}`, `{p}`, `{mf}`, `{f}`, `{ff}` (ppp to fff), the words (`{piano}`, `{fortissimo}`), `{sotto voce}`,
 *   `{mezza voce}`, `{subito p}`.
 * - Accents on one note: `{sfz}`, `{sf}`, `{fz}`, `{rfz}`, `{fp}` (loud, then at once soft), `{sfp}`.
 * - Gradual changes: `{cresc}`, `{dim}` (and `{cresc. poco a poco}`, `{molto dim.}`), their hairpins `{<}` and `{>}`,
 *   and the dying-away words (`{morendo}`, `{smorzando}`, `{calando}`, `{perdendosi}`: softer and slower).
 * - Tempo: the words (`{Andante}`, `{Allegro moderato}`, `{Maestoso}`, `{Slowly}`), a metronome mark (`{M. 70}`,
 *   `{♩ = 70}`), both (`{Andante M. 70}`); changes from the tempo before (`{meno mosso}`, `{più mosso}`); gradual
 *   ones (`{rit}`, `{rall}`, `{allargando}` broader and fuller, `{accel}`, `{stringendo}`); and the way back
 *   (`{a tempo}`, `{Tempo I}`).
 * - Directions, shown as printed and played as SolfaScores knows them (`{dolce}` softer and joined, `{staccato}`
 *   short, `{marcato}` stressed, `{pesante}` heavy, `{animato}` livelier), or only shown (`{tutti}`, `{With feeling}`).
 * - Signs on one note, written just before it: `{pause}` (the fermata 𝄐), `{breath}` (’), `{caesura}` (//),
 *   `{stacc}` (staccato •), `{staccatissimo}`, `{accent}` (>), `{ten}` (tenuto –), `{marc}` (marcato ^).
 * - Several at once: `{rit. e dim.}`, `{cresc. and accel.}`.
 *
 * The repeat marks (`{segno}`, `{ds}`…) are read in repeats.ts. Pure module: no React.
 */
import type { Character, Expression, SignName } from './types';

/** A mark as read, before it's placed: what it says, not where. */
export type ReadMark = Omit<Expression, 'part' | 'beat'>;

/** Beats a minute for the usual tempo words, one word each (several together, "Allegro moderato", in `tempoOf`). */
export const TEMPO_WORDS: Readonly<Record<string, number>> = {
  larghissimo: 36,
  grave: 40,
  lentissimo: 44,
  largo: 50,
  lento: 52,
  larghetto: 60,
  adagio: 66,
  adagietto: 70,
  andante: 76,
  andantino: 84,
  maestoso: 84,
  moderato: 100,
  allegretto: 112,
  allegro: 126,
  vivace: 150,
  vivo: 156,
  allegrissimo: 160,
  vivacissimo: 172,
  presto: 176,
  prestissimo: 200,
};

/** The English ones hymn books print, as whole marks. */
const ENGLISH_TEMPO: Readonly<Record<string, number>> = {
  'very slowly': 50,
  slowly: 66,
  slow: 66,
  'moderately slow': 84,
  'moderately slowly': 84,
  moderately: 100,
  moderate: 100,
  'moderately fast': 116,
  'moderately quick': 116,
  'moderately quickly': 116,
  briskly: 126,
  brightly: 126,
  quickly: 132,
  quick: 132,
  fast: 132,
  lively: 132,
  'very fast': 160,
  majestically: 84,
  'in march time': 112,
  'march tempo': 112,
  'tempo di marcia': 112,
  'alla marcia': 112,
  'tempo di valse': 160,
  'tempo di minuetto': 120,
};

/** Dynamics from softest to loudest, as printed, with how loud each plays (0–1): far enough apart to hear plainly. */
export const DYNAMICS: readonly { text: string; level: number }[] = [
  { text: 'ppp', level: 0.2 },
  { text: 'pp', level: 0.3 },
  { text: 'p', level: 0.44 },
  { text: 'mp', level: 0.6 },
  { text: 'mf', level: 0.76 },
  { text: 'f', level: 0.9 },
  { text: 'ff', level: 1 },
  { text: 'fff', level: 1 },
];
const levelOf = (text: string) => DYNAMICS.find((d) => d.text === text)!.level;

/** Before a song's first dynamic, if it has any: as if mezzo-forte. */
export const DEFAULT_LEVEL = levelOf('mf');

const DYNAMIC_WORDS: Readonly<Record<string, string>> = {
  pianississimo: 'ppp',
  pianissimo: 'pp',
  piano: 'p',
  mezzopiano: 'mp',
  mezzoforte: 'mf',
  forte: 'f',
  fortissimo: 'ff',
  fortississimo: 'fff',
};
/** Dynamics in words, shown as written: [loudness as a dynamic]. */
const SOFT_WORDS: Readonly<Record<string, string>> = { 'sotto voce': 'pp', 'mezza voce': 'mp', 'a mezza voce': 'mp', 'pianissimo possibile': 'ppp' };
/** One note loud: [as printed, how loud, and the dynamic after it for fp and sfp]. */
const ACCENTS: Readonly<Record<string, [string, number, string?]>> = {
  sf: ['sf', 1],
  sfz: ['sfz', 1],
  sffz: ['sffz', 1],
  fz: ['fz', 1],
  rf: ['rf', 0.95],
  rfz: ['rfz', 0.95],
  sforzando: ['sfz', 1],
  sforzato: ['sfz', 1],
  fp: ['fp', 1, 'p'],
  sfp: ['sfp', 1, 'p'],
  sfzp: ['sfzp', 1, 'p'],
};

/** Words that make a gradual change stronger or slower to come, which change nothing here. */
const GRADUALLY = /\s+(?:poco a poco|molto|sempre|assai|subito|al fine|e sempre)\.?$|^(?:poco a poco|molto|poco|sempre|più|piu|un poco)\s+/;
const CRESC = /^(?:cresc\.?|crescendo)$/;
const DIM = /^(?:dim\.?|diminuendo|decresc\.?|decrescendo)$/;
/** Dying away: softer and slower together. */
const DYING = /^(?:morendo|smorz\.?|smorzando|perdendosi|calando|mancando|estinto|dying away)$/;
/** Hairpins as sheets draw them: < (getting louder), > (getting softer). */
const HAIRPIN_UP = /^(?:<|＜|hairpin\s*<|cresc\s*<)$/;
const HAIRPIN_DOWN = /^(?:>|＞|hairpin\s*>|dim\s*>)$/;
const RIT = /^(?:rit\.?|ritard\.?|ritardando|riten\.?|ritenuto|rall\.?|rallentando|slower|slowing|slowing down)$/;
/** Broadening: slower and fuller. */
const ALLARGANDO = /^(?:allarg\.?|allargando|largando|broadening)$/;
const ACCEL = /^(?:accel\.?|accelerando|stringendo|string\.?|faster|getting faster)$/;
const A_TEMPO = /^(?:a\s*tempo\.?|in time|tempo giusto)$/;
const TEMPO_PRIMO = /^(?:tempo\s*(?:i|1|primo|1°|i°)|primo tempo|come prima|tempo come prima|as at first)\.?$/;
/** A tempo from the one before: [the share of it]. */
const RELATIVE_TEMPO: Readonly<Record<string, number>> = {
  'meno mosso': 0.85,
  'poco meno mosso': 0.92,
  'più mosso': 1.15,
  'piu mosso': 1.15,
  'poco più mosso': 1.08,
  'poco piu mosso': 1.08,
  'più lento': 0.85,
  'piu lento': 0.85,
  'più allegro': 1.15,
  'piu allegro': 1.15,
  'più presto': 1.2,
  'piu presto': 1.2,
  'più vivo': 1.15,
  'piu vivo': 1.15,
  'meno allegro': 0.88,
  'doppio movimento': 2,
  "l'istesso tempo": 1,
  'lo stesso tempo': 1,
};
/** A metronome mark: "M. 70", "M.M. 70", "MM=70", "♩ = 70", "M.70". */
const METRONOME = /(?:\bm\.?\s*m?\.?|♩)\s*=?\s*(\d{2,3})\b/i;

/** The signs on one note, by how they may be written (the word, its short form, or the sign itself). */
const SIGNS: Readonly<Record<string, SignName>> = {
  pause: 'pause',
  fermata: 'pause',
  '𝄐': 'pause',
  '⌒': 'pause',
  pausa: 'pause',
  'long pause': 'pause',
  'lunga pausa': 'pause',
  'longa pausa': 'pause',
  breath: 'breath',
  'breath mark': 'breath',
  "'": 'breath',
  '’': 'breath',
  ',': 'breath',
  '✓': 'breath',
  caesura: 'caesura',
  cesura: 'caesura',
  '//': 'caesura',
  stacc: 'staccato',
  '.': 'staccato',
  '•': 'staccato',
  staccatissimo: 'staccatissimo',
  stacciss: 'staccatissimo',
  '▾': 'staccatissimo',
  accent: 'accent',
  acc: 'accent',
  ten: 'tenuto',
  '-': 'tenuto',
  '–': 'tenuto',
  marc: 'marcato',
  '^': 'marcato',
};
/** How long a pause holds its note: twice; a long pause (lunga) three times. */
const PAUSE_HOLD = 2;
const LONG_PAUSE_HOLD = 3;

/** How each sign is drawn over its note, and named. */
export const SIGN_LOOKS: Readonly<Record<SignName, { glyph: string; name: string; meaning: string }>> = {
  pause: { glyph: '𝄐', name: 'Pause', meaning: 'hold the note longer (fermata)' },
  breath: { glyph: '’', name: 'Breath', meaning: 'take a breath here' },
  caesura: { glyph: '//', name: 'Caesura', meaning: 'a short silence before going on' },
  staccato: { glyph: '•', name: 'Staccato', meaning: 'short and detached' },
  staccatissimo: { glyph: '▾', name: 'Staccatissimo', meaning: 'very short' },
  accent: { glyph: '>', name: 'Accent', meaning: 'stress the note' },
  tenuto: { glyph: '–', name: 'Tenuto', meaning: 'hold the note its full length' },
  marcato: { glyph: '^', name: 'Marcato', meaning: 'strongly stressed' },
};

/**
 * How the directions SolfaScores knows play (see Character): Italian terms and the English ones hymn books use. A
 * direction plays from where it's written, for its part (or every part, on a line of its own), until the next.
 */
const CHARACTERS: Readonly<Record<string, Character>> = {
  dolce: { loud: 0.85, length: 1 },
  dolcissimo: { loud: 0.75, length: 1 },
  cantabile: { length: 1 },
  espressivo: { loud: 1.05, length: 1 },
  espress: { loud: 1.05, length: 1 },
  espr: { loud: 1.05, length: 1 },
  legato: { length: 1 },
  sostenuto: { length: 1, tempo: 0.93 },
  tenuto: { length: 1 },
  staccato: { length: 0.5 },
  leggiero: { loud: 0.85, length: 0.6 },
  leggero: { loud: 0.85, length: 0.6 },
  marcato: { stress: 1.25, length: 0.85 },
  pesante: { loud: 1.08, stress: 1.15, length: 1, tempo: 0.93 },
  maestoso: { stress: 1.1, length: 1 },
  energico: { loud: 1.06, stress: 1.12 },
  'con fuoco': { loud: 1.06, stress: 1.12, tempo: 1.05 },
  'con brio': { stress: 1.1, tempo: 1.05 },
  'con spirito': { stress: 1.06, tempo: 1.04 },
  'con anima': { loud: 1.05 },
  animato: { stress: 1.05, tempo: 1.08 },
  'con moto': { tempo: 1.1 },
  agitato: { stress: 1.1, tempo: 1.08 },
  tranquillo: { loud: 0.88, length: 1, tempo: 0.95 },
  calmo: { loud: 0.88, length: 1, tempo: 0.95 },
  grazioso: { loud: 0.92, length: 0.8 },
  giocoso: { length: 0.8 },
  scherzando: { length: 0.7 },
  misterioso: { loud: 0.8 },
  religioso: { loud: 0.92, length: 1 },
  ord: {},
  ordinario: {},
  'modo ordinario': {},
  normale: {},
  naturale: {},
  softly: { loud: 0.8, length: 1 },
  quietly: { loud: 0.8, length: 1 },
  gently: { loud: 0.85, length: 1 },
  tenderly: { loud: 0.85, length: 1 },
  smoothly: { length: 1 },
  boldly: { loud: 1.08, stress: 1.1 },
  firmly: { stress: 1.1 },
  joyfully: { loud: 1.05, stress: 1.05 },
  'with joy': { loud: 1.05, stress: 1.05 },
  'with spirit': { stress: 1.06 },
  'with energy': { loud: 1.06, stress: 1.1 },
  broadly: { length: 1, tempo: 0.93 },
  'with dignity': { stress: 1.05, length: 1 },
  solemnly: { loud: 0.9, length: 1, tempo: 0.95 },
  reverently: { loud: 0.88, length: 1 },
  prayerfully: { loud: 0.85, length: 1 },
  'with feeling': { loud: 1.03, length: 1 },
};

/**
 * Directions printed on sheets that SolfaScores shows as printed but plays as written (who sings, or a feel it can't
 * play).
 */
const DIRECTIONS = new Set([
  'semplice', 'tutti', 'solo', 'soli', 'unison', 'unis', 'molto', 'poco', 'simile', 'sim', 'rubato', 'tempo rubato',
  'steadily', 'freely', 'not too fast', 'not too slow', 'humming', 'hum', 'divisi', 'div', 'a cappella', 'senza rit',
  'with joy and gladness', 'in unison', 'all', 'men', 'women', 'ladies', 'full', 'choir', 'cantor', 'congregation',
]);

/** Meanings of the tempo words, in plain words (for the score's explanation of a bar's marks). */
const TEMPO_MEANINGS: Readonly<Record<string, string>> = {
  larghissimo: 'as slow as can be',
  grave: 'very slow and solemn',
  lentissimo: 'very slow',
  largo: 'slow and broad',
  lento: 'slow',
  larghetto: 'rather slow',
  adagio: 'slow, at ease',
  adagietto: 'a little faster than adagio',
  andante: 'at a walking pace',
  andantino: 'a little faster than andante',
  maestoso: 'majestic, stately',
  moderato: 'at a moderate speed',
  allegretto: 'fairly quick',
  allegro: 'fast and bright',
  vivace: 'lively and fast',
  vivo: 'lively',
  allegrissimo: 'very fast',
  vivacissimo: 'very lively',
  presto: 'very fast',
  prestissimo: 'as fast as can be',
};
/** Meanings of the directions in Italian (English ones say what they mean). */
const DIRECTION_MEANINGS: Readonly<Record<string, string>> = {
  dolce: 'sweetly, softly',
  dolcissimo: 'very sweetly',
  cantabile: 'in a singing way',
  espressivo: 'with expression',
  espress: 'with expression',
  espr: 'with expression',
  legato: 'smoothly, the notes joined',
  sostenuto: 'sustained, a little held back',
  tenuto: 'each note held its full length',
  staccato: 'short and detached',
  leggiero: 'lightly',
  leggero: 'lightly',
  marcato: 'marked: every note stressed',
  pesante: 'heavily, with weight',
  maestoso: 'majestically',
  energico: 'with energy',
  'con fuoco': 'with fire',
  'con brio': 'with vigour',
  'con spirito': 'with spirit',
  'con anima': 'with soul',
  animato: 'with life, a little faster',
  'con moto': 'with movement, a little faster',
  agitato: 'agitated, restless',
  tranquillo: 'calmly',
  calmo: 'calmly',
  grazioso: 'gracefully',
  giocoso: 'playfully',
  scherzando: 'playfully, lightly',
  misterioso: 'mysteriously',
  religioso: 'devoutly',
  semplice: 'simply',
  tutti: 'everyone',
  solo: 'one voice alone',
  soli: 'a few voices',
  unison: 'all on the same notes',
  unis: 'all on the same notes',
  simile: 'go on in the same way',
  rubato: 'with free timing',
  'tempo rubato': 'with free timing',
  divisi: 'the part divides',
  'a cappella': 'voices alone',
  ord: 'back to normal',
  ordinario: 'back to normal',
  normale: 'back to normal',
  naturale: 'back to normal',
};

/** Everything a mark says (one, or several: "morendo" softer and slower; "rit. e dim."), or null if it isn't one. */
export function readExpressions(inner: string): ReadMark[] | null {
  const whole = readOne(inner);
  if (whole) return whole;
  // Several together: "rit. e dim.", "cresc. and accel.", "dim. & rit.".
  const pieces = inner.split(/\s+(?:e|ed|and|und|et|\+)\s+|\s*&\s*/i).filter((x) => x.trim());
  if (pieces.length < 2) return null;
  const read = pieces.map(readOne);
  return read.every(Boolean) ? read.flatMap((r) => r!) : null;
}

/** What a mark says (the first thing, when it says several), or null if it isn't one of these. */
export function readExpression(inner: string): ReadMark | null {
  return readExpressions(inner)?.[0] ?? null;
}

function readOne(inner: string): ReadMark[] | null {
  const text = inner.trim().replace(/\s+/g, ' ');
  if (!text) return null;
  const key = text.toLowerCase();
  // Without the full stop after it ("rit."), unless that's all it is (a sign written "." or ",").
  const bare = /^[.,;:!'’]+$/.test(key) ? key : key.replace(/[.,;:!]+$/g, '');
  const compact = key.replace(/[\s.]/g, '');

  // A sign on one note.
  const sign = SIGNS[text] ?? SIGNS[bare] ?? SIGNS[key];
  if (sign) {
    const long = /lunga|long pause/.test(bare);
    return [{ kind: 'sign', text: sign, sign, ...(sign === 'pause' ? { scale: long ? LONG_PAUSE_HOLD : PAUSE_HOLD } : {}) }];
  }

  // Louder and softer.
  const dynamic = DYNAMICS.find((d) => d.text === compact) ?? DYNAMICS.find((d) => d.text === DYNAMIC_WORDS[compact]);
  if (dynamic) return [{ kind: 'dynamic', text: dynamic.text, level: dynamic.level }];
  if (SOFT_WORDS[bare]) return [{ kind: 'dynamic', text: bare, level: levelOf(SOFT_WORDS[bare]) }];
  const subito = bare.match(/^(?:subito|sub\.?)\s+(\w+)$|^(\w+)\s+(?:subito|sub\.?)$/);
  if (subito) {
    const word = (subito[1] ?? subito[2]).replace(/\./g, '');
    const d = DYNAMICS.find((x) => x.text === word) ?? DYNAMICS.find((x) => x.text === DYNAMIC_WORDS[word]);
    if (d) return [{ kind: 'dynamic', text: `subito ${d.text}`, level: d.level }];
  }
  const accent = ACCENTS[compact];
  if (accent) {
    const [shown, level, after] = accent;
    return [{ kind: 'accent', text: shown, level }, ...(after ? [{ kind: 'dynamic' as const, text: after, level: levelOf(after), hidden: true }] : [])];
  }
  const gradual = bare.replace(GRADUALLY, '').replace(GRADUALLY, '');
  if (CRESC.test(gradual)) return [{ kind: 'cresc', text: 'cresc.' }];
  if (DIM.test(gradual)) return [{ kind: 'dim', text: 'dim.' }];
  if (HAIRPIN_UP.test(key)) return [{ kind: 'cresc', text: '<' }];
  if (HAIRPIN_DOWN.test(key)) return [{ kind: 'dim', text: '>' }];
  if (DYING.test(gradual)) return [{ kind: 'dim', text }, { kind: 'rit', text: '', hidden: true }];

  // Faster and slower.
  if (ALLARGANDO.test(gradual)) return [{ kind: 'rit', text: 'allarg.' }, { kind: 'cresc', text: '', hidden: true }];
  if (RIT.test(gradual)) return [{ kind: 'rit', text: gradual.startsWith('rall') ? 'rall.' : 'rit.' }];
  if (ACCEL.test(gradual)) return [{ kind: 'accel', text: 'accel.' }];
  if (A_TEMPO.test(bare)) return [{ kind: 'atempo', text: 'a tempo' }];
  if (TEMPO_PRIMO.test(bare)) return [{ kind: 'atempo', text: 'Tempo I', primo: true }];
  const relative = RELATIVE_TEMPO[bare];
  if (relative !== undefined) return [{ kind: 'tempo', text, scale: relative }];
  const metronome = text.match(METRONOME);
  const bpm = metronome ? Number(metronome[1]) : tempoOf(bare);
  if (bpm && bpm >= 20 && bpm <= 300) {
    const character = characterOf(bare);
    return [{ kind: 'tempo', text: tidyTempo(text), bpm, ...(character ? { character } : {}) }];
  }

  // A direction: one SolfaScores knows, alone or with "molto", "poco", "più", "meno" and the like before it.
  const words = bare.replace(/^(?:molto|poco|più|piu|meno|sempre|ben|assai|very|more)\s+/, '');
  const character = CHARACTERS[words] ?? CHARACTERS[bare];
  if (character) return [{ kind: 'direction', text, character }];
  if (DIRECTIONS.has(words) || DIRECTIONS.has(bare)) return [{ kind: 'direction', text }];
  return null;
}

/**
 * Beats a minute for a tempo in words: a tempo word ("Allegro", 126), moved by those with it ("molto", "ma non
 * troppo", "moderato", "maestoso", "con moto": Allegro moderato 116, Andante con moto 84), or an English one
 * ("Moderately slow", 84). Null if it has none.
 */
export function tempoOf(words: string): number | null {
  const key = words.toLowerCase().replace(/[.,;:!]/g, ' ').replace(/\s+/g, ' ').trim();
  if (ENGLISH_TEMPO[key]) return ENGLISH_TEMPO[key];
  const list = key.split(' ');
  const at = list.findIndex((w) => w in TEMPO_WORDS);
  if (at < 0) return null;
  let bpm = TEMPO_WORDS[list[at]];
  const fast = bpm >= 100;
  const rest = ` ${list.filter((_, i) => i !== at).join(' ')} `;
  if (/ (?:molto|assai) /.test(rest)) bpm *= fast ? 1.12 : 0.88;
  if (/ poco /.test(rest) && !/ poco a poco /.test(rest)) bpm *= fast ? 0.95 : 1.06;
  if (/ (?:ma )?non (?:troppo|tanto) /.test(rest)) bpm *= fast ? 0.93 : 1.07;
  if (/ moderato /.test(rest)) bpm *= fast ? 0.92 : 1.08;
  if (/ maestoso /.test(rest)) bpm *= 0.92;
  if (/ (?:vivace|vivo) /.test(rest) && fast) bpm *= 1.12;
  if (/ con moto /.test(rest)) bpm *= 1.1;
  if (/ con brio /.test(rest)) bpm *= 1.06;
  if (/ sostenuto /.test(rest)) bpm *= 0.92;
  return Math.round(bpm);
}

/** How a tempo mark's other words play ("Allegro maestoso": stately), or null if they say nothing more. */
function characterOf(words: string): Character | null {
  const key = ` ${words.toLowerCase().replace(/[.,;:!]/g, ' ').replace(/\s+/g, ' ').trim()} `;
  for (const [name, c] of Object.entries(CHARACTERS)) if (Object.keys(c).length && key.includes(` ${name} `) && !c.tempo) return c;
  for (const [name, c] of Object.entries(CHARACTERS)) {
    if (!key.includes(` ${name} `) || !Object.keys(c).length) continue;
    // Its pace is in the tempo already.
    const { tempo: _tempo, ...rest } = c;
    return Object.keys(rest).length ? rest : null;
  }
  return null;
}

/**
 * "andante m.70" → "Andante M. 70": a tempo mark as sheets print it, its first word capitalised and the rest as
 * written ("Allegro con brio", not "Allegro Con Brio").
 */
function tidyTempo(text: string): string {
  return text
    .replace(/^([a-z])/, (c) => c.toUpperCase())
    .replace(/\bM\.?\s*M?\.?\s*=?\s*(\d{2,3})/i, 'M. $1')
    .replace(/♩\s*=?\s*(\d{2,3})/, '♩ = $1');
}

/** Whether a mark sets or changes the tempo (so it's for every part, wherever it's written). */
export const isTempo = (kind: Expression['kind']): boolean => kind === 'tempo' || kind === 'rit' || kind === 'accel' || kind === 'atempo';

/**
 * What a mark means, in plain words, for the score to say when its bar is tapped ("rit.: gradually slower"); null
 * for one that says it itself (an English direction) or isn't shown.
 */
export function meaningOf(e: Pick<Expression, 'kind' | 'text' | 'sign' | 'bpm' | 'scale' | 'primo' | 'hidden'>): string | null {
  if (e.hidden) return null;
  const lower = e.text.toLowerCase().replace(/[.,;:!]+$/, '');
  switch (e.kind) {
    case 'sign':
      return e.sign ? SIGN_LOOKS[e.sign].meaning : null;
    case 'dynamic': {
      const names: Record<string, string> = {
        ppp: 'pianississimo: as soft as can be',
        pp: 'pianissimo: very soft',
        p: 'piano: soft',
        mp: 'mezzo-piano: fairly soft',
        mf: 'mezzo-forte: fairly loud',
        f: 'forte: loud',
        ff: 'fortissimo: very loud',
        fff: 'fortississimo: as loud as can be',
        'sotto voce': 'under the voice: very soft',
        'mezza voce': 'half voice: fairly soft',
        'a mezza voce': 'half voice: fairly soft',
      };
      if (lower.startsWith('subito ')) return `suddenly ${names[lower.slice(7)]?.split(': ')[1] ?? 'changed'}`;
      return names[lower]?.split(': ')[1] ?? null;
    }
    case 'accent':
      return lower === 'fp' || lower === 'sfp' || lower === 'sfzp' ? 'loud, then at once soft' : 'a sudden strong accent';
    case 'cresc':
      return 'gradually louder';
    case 'dim':
      return e.text === '>' || /^(?:dim|decresc)/.test(lower) ? 'gradually softer' : 'dying away: softer and slower';
    case 'rit':
      return lower === 'allarg' ? 'broadening: slower and fuller' : 'gradually slower';
    case 'accel':
      return 'gradually faster';
    case 'atempo':
      return e.primo ? 'back to the first speed' : 'back to the speed before';
    case 'tempo': {
      if (e.scale !== undefined) return e.scale === 1 ? 'the same speed' : e.scale < 1 ? 'slower' : 'faster';
      const word = (lower.match(/[a-z]+/g) ?? []).find((w) => w in TEMPO_MEANINGS);
      const what = word ? TEMPO_MEANINGS[word] : null;
      const speed = e.bpm ? `${e.bpm} beats a minute` : null;
      return [what, speed].filter(Boolean).join(', ') || null;
    }
    case 'direction': {
      const words = lower.replace(/^(?:molto|poco|più|piu|meno|sempre|ben|assai)\s+/, '');
      const said = DIRECTION_MEANINGS[words] ?? DIRECTION_MEANINGS[lower];
      return said ? (words !== lower ? `${lower.split(' ')[0]} ${said}` : said) : null;
    }
  }
}
