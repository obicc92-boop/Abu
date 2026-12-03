/**
 * Who sings a song: its voices (the owner, 3 December 2026: "It helps whoever is searching, if the song is also
 * described according to the vocal arrangements. Eg: solo, duet, trio, choir. In solo it can specify if it's tenor
 * solo, bass or alto solo. If not any voice can take it").
 *
 * Chosen with the song (one of VOICES, kept among its tags, so it goes with its versions and the changes a group
 * approves), or else worked out from its parts: four or more singing lines are a choir, three a trio, two a duet; one
 * line is a solo, for any voice when it's written as the melody (S) or a plain "Solo", else for its voice ("Tenor
 * solo"). A solo inside a choir piece is said too: "Choir with tenor solo". The API keeps the result on each song
 * (`songs.voices`) to search and filter by; the app shows it. Pure.
 */
import { partName } from './syllables';

/** The voices a song can be said to be for. "Solo" is for any voice. */
export const VOICES = ['Solo', 'Soprano solo', 'Alto solo', 'Tenor solo', 'Bass solo', 'Duet', 'Trio', 'Quartet', 'Choir'] as const;
export type Voices = (typeof VOICES)[number];

const CHOIR_PART = /^[SATB]\d?$/;
const SOLO_PART = /^Solo([SATB])?$/;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.toLowerCase();

/** The voices chosen among a song's tags, if any. */
export function chosenVoices(tags: readonly string[]): Voices | null {
  for (const t of tags) {
    const v = VOICES.find((x) => same(t, x));
    if (v) return v;
  }
  return null;
}

/** A song's tags with `voices` as its chosen voices (null: none chosen, worked out from its parts). */
export function withVoices(tags: readonly string[], voices: Voices | null): string[] {
  const rest = tags.filter((t) => !VOICES.some((x) => same(t, x)));
  return voices ? [...rest, voices] : rest;
}

/** "Tenor solo" for a tenor solo's part ("SoloT"); "Solo" for a solo of no voice named. */
const soloName = (part: string): Voices => {
  const voice = SOLO_PART.exec(part)?.[1];
  return voice ? (`${partName(voice)} solo` as Voices) : 'Solo';
};

/** The voices a song's parts (as parsed: "S", "A", "T1", "SoloB") are for; null with no singing parts. */
export function voicesFromParts(parts: readonly string[]): Voices | null {
  const lines = parts.filter((p) => CHOIR_PART.test(p));
  const solos = parts.filter((p) => SOLO_PART.test(p));
  const count = lines.length + solos.length;
  if (count >= 4) return 'Choir';
  if (count === 3) return 'Trio';
  if (count === 2) return 'Duet';
  if (count === 0) return null;
  if (solos.length) return soloName(solos[0]);
  // One line: the melody (S) for any voice; an alto's, tenor's or bass's for that voice.
  const part = lines[0].charAt(0);
  return part === 'S' ? 'Solo' : (`${partName(part)} solo` as Voices);
}

/**
 * A song's voices as shown and searched: chosen with it, else from its parts, with a solo inside a choir piece said
 * ("Choir with tenor solo"). Null when neither says.
 */
export function songVoices(parts: readonly string[], tags: readonly string[]): string | null {
  const base = chosenVoices(tags) ?? voicesFromParts(parts);
  if (!base) return null;
  const solo = parts.find((p) => SOLO_PART.test(p));
  if (solo && (base === 'Choir' || base === 'Quartet')) return `${base} with ${soloName(solo).toLowerCase()}`;
  return base;
}

/** Whether a song's voices are what a filter for voices asks for (as `voicesPattern` finds them in the API). */
export function voicesMatch(voices: string | null | undefined, filter: string): boolean {
  const pattern = voicesPattern(filter);
  if (!pattern || !voices) return false;
  const v = voices.toLowerCase();
  const core = pattern.replace(/%/g, '').toLowerCase();
  return pattern.startsWith('%') ? v.includes(core) : v.startsWith(core);
}

/**
 * What a search for voices ("Solo", "Choir", "Tenor solo") looks for in a song's voices, as a SQL `like` pattern:
 * a solo of any voice, or inside a choir piece, for "Solo"; the voices as they start otherwise. Null for anything
 * else.
 */
export function voicesPattern(filter: string): string | null {
  const v = VOICES.find((x) => same(filter, x));
  if (!v) return null;
  return v === 'Solo' ? '%solo%' : /solo$/.test(v) ? `%${v.toLowerCase()}%` : `${v}%`;
}
