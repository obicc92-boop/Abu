/**
 * How each note is played beyond its pitch and loudness (the owner, 2 December 2026: "let all the musical terms and
 * symbols apply"): how much of its written length it sounds, whether it ends early for a breath or a caesura, and
 * any stress on its start. From the signs written on notes (`{stacc}`, `{ten}`, `{accent}`, `{marc}`, `{breath}`,
 * `{caesura}`) and the directions that play from where they're written (dolce, staccato, marcato, pesante:
 * `Character` in src/solfa/types.ts). The pause and the caesura's silence are time, in the tempo curve
 * (expression-curve.ts); the directions' loudness is in the loudness curve.
 *
 * Pure module: no React, no Web Audio.
 */
import type { Character, Expression, NoteEvent, ParsedSong, SignName } from '@/solfa';

/** How much of its written length a note sounds with nothing said: a touch short, so each is heard on its own. */
export const NOTE_LENGTH = 0.95;
/** Joined to the next (legato, tenuto): all of it, less a hair so a note never runs into its own repeat. */
const FULL = 0.995;
/** The signs' lengths and stress. */
const SIGN_PLAY: Readonly<Partial<Record<SignName, { length?: number; stress?: number }>>> = {
  staccato: { length: 0.5 },
  staccatissimo: { length: 0.3 },
  tenuto: { length: FULL, stress: 1.05 },
  accent: { stress: 1.3 },
  marcato: { length: 0.85, stress: 1.45 },
};
/** A breath: the note before it ends this much earlier (in beats; at most half the note). */
export const BREATH_BEATS = 0.25;
/** A caesura's silence starts this long before its beat (the tempo curve gives the silence its time: CAESURA_BEATS). */
export const CAESURA_CUT = 1 / 32;
/** How long a caesura's silence lasts, in beats of the tempo there. */
export const CAESURA_BEATS = 0.75;

const SAME = 1e-6;

export interface NotePlay {
  /** How much of its length it sounds (after any cut): 0.95 unless something says otherwise. */
  length: number;
  /** Beats taken off its end, for a breath or a caesura after it. */
  cut: number;
  /** Loudness at its start, as a multiplier (an accent, marcato, a direction's weight). */
  stress: number;
}

export interface Articulation {
  /** How a part's note plays. */
  of(part: string, note: NoteEvent): NotePlay;
  /** The direction in force for a part at a beat (see `characterAt`). */
  character(part: string, beat: number): Character;
}

const PLAIN: NotePlay = { length: NOTE_LENGTH, cut: 0, stress: 1 };

/** Whether a song says anything about how its notes are played: if not, every note plays as before. */
const anything = (song: ParsedSong) => song.expressions.some((e) => e.kind === 'sign' || !!e.character);

/**
 * The direction in force for a part at a beat: the last direction SolfaScores plays (dolce, staccato…) written in
 * its row or for every part, or the last tempo mark (a new tempo starts afresh, "Allegro maestoso" with its own);
 * `{}` if nothing has been said, or "ord." took it back.
 */
export function characterAt(marks: readonly Expression[], part: string, beat: number): Character {
  let found: Character = {};
  for (const m of marks) {
    if (m.beat > beat + SAME) break;
    if (m.kind === 'tempo' && m.bpm) found = m.character ?? {};
    else if (m.character && (m.part === null || m.part === part)) found = m.character;
  }
  return found;
}

/** How a song's notes are played (see NotePlay); worked out once per song, asked about every note. */
export function articulation(song: ParsedSong): Articulation {
  if (!anything(song)) return { of: () => PLAIN, character: () => ({}) };
  const marks = [...song.expressions].sort((a, b) => a.beat - b.beat);
  const signs = marks.filter((m) => m.kind === 'sign' && m.sign);
  const signOn = (part: string, beat: number, name?: SignName) =>
    signs.find((s) => Math.abs(s.beat - beat) < SAME && (s.part === null || s.part === part) && (!name || s.sign === name));
  const caesuras = signs.filter((s) => s.sign === 'caesura').map((s) => s.beat);
  return {
    character: (part, beat) => characterAt(marks, part, beat),
    of(part, note) {
      const c = characterAt(marks, part, note.start);
      const sign = signs.find((s) => Math.abs(s.beat - note.start) < SAME && (s.part === null || s.part === part) && SIGN_PLAY[s.sign!]);
      const play = sign ? SIGN_PLAY[sign.sign!]! : {};
      const length = play.length ?? (c.length !== undefined ? Math.min(FULL, c.length) : NOTE_LENGTH);
      const stress = (play.stress ?? 1) * (c.stress ?? 1);
      // Ending where a breath is taken (in its part) or a caesura falls (for everyone): a little early.
      const end = note.start + note.dur;
      let cut = 0;
      if (caesuras.some((b) => Math.abs(b - end) < SAME)) cut = Math.min(note.dur / 2, CAESURA_CUT);
      if (signOn(part, end, 'breath')) cut = Math.max(cut, Math.min(note.dur / 2, BREATH_BEATS));
      return length === NOTE_LENGTH && stress === 1 && cut === 0 ? PLAIN : { length, cut, stress };
    },
  };
}
