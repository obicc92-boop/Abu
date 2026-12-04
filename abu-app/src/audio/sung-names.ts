/**
 * The sol-fa voice (the owner, 2 December 2026: "Is it possible to have a voice that can sing the solfa notation like
 * do, re, mi, fa, sol…?", then "Yes" to building it): each note sung to its own name, as a choir sings a part through
 * on its names before the words. Which name a note is sung to: its name as written, in tonic sol-fa's (Curwen's)
 * sounds, doh ray me fah soh lah te; the raised notes de re fe se le in "ee", the lowered ra ma lo ta in "aw". The
 * other spellings SolfaScores accepts are sung as these (di as de, me and ma as ma, ba as ta, te as t). A bridge note
 * ("s=d") is sung to its name in the new key, as singers do. The recordings: public/sounds/solfa, built by
 * scripts/sounds/solfa.mjs; played by the engine (engine.ts, `sung`) through `SungNames` (instruments.ts).
 */
import { NOTE_RE } from '@/solfa/syllables';
import type { NoteEvent } from '@/solfa/types';

import type { NameVoice } from './instruments';
import { partVoice } from './instruments';

/** The names there are recordings of. */
export const SUNG_NAMES = ['d', 'r', 'm', 'f', 's', 'l', 't', 'de', 're', 'fe', 'se', 'le', 'ra', 'ma', 'lo', 'ta'] as const;
export type SungName = (typeof SUNG_NAMES)[number];

/** Each spelling SolfaScores accepts, as the name it's sung to. */
const SUNG_AS: Readonly<Record<string, SungName>> = {
  d: 'd', de: 'de', di: 'de', ra: 'ra', r: 'r', re: 're', ri: 're', ma: 'ma', me: 'ma', m: 'm', f: 'f', fe: 'fe', fi: 'fe',
  s: 's', se: 'se', si: 'se', lo: 'lo', l: 'l', la: 'l', le: 'le', ta: 'ta', ba: 'ta', t: 't', te: 't',
};
/** A name from the note's place above doh, for a note whose written name can't be read (none should). */
const BY_SEMITONE: readonly SungName[] = ['d', 'de', 'r', 'ma', 'm', 'f', 'fe', 's', 'se', 'l', 'ta', 't'];

/** The name a note is sung to: as written (a bridge note's in the new key), else from its place above doh. */
export function sungName(e: Pick<NoteEvent, 'text' | 'deg'>): SungName {
  const written = e.text.includes('=') ? e.text.slice(e.text.lastIndexOf('=') + 1) : e.text;
  const syllable = NOTE_RE.exec(written.trim())?.[1]?.toLowerCase();
  return (syllable && SUNG_AS[syllable]) || BY_SEMITONE[((e.deg % 12) + 12) % 12];
}

/**
 * Who sings a part's names: each part its own voice (S, S1, SoloS the sopranos'; A the altos'; T the tenors'; B the
 * basses'); a part of no fixed voice (a plain Solo) by its pitch, women's or men's, which the nearest of the parts'
 * voices sings (`STAND_INS` in instruments.ts).
 */
const OWN: Readonly<Record<string, NameVoice>> = { s: 'soprano', a: 'alto', t: 'tenor', b: 'bass' };
export const nameVoice = (part: string, midi: number): NameVoice => {
  const p = part.match(/^solo\s*([satb])$/i)?.[1] ?? part;
  const letter = /^([satb])\d*$/i.exec(p)?.[1].toLowerCase();
  return (letter && OWN[letter]) || partVoice(part) || (midi >= 57 ? 'women' : 'men');
};
