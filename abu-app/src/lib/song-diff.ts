/** What differs between two forms of a song (an earlier version, or a change waiting for approval, and the song now). */

type SongFields = { title: string; composer: string; doh: number; time_signature: string; tags: string[]; solfa: string };

/** What differs between `v` and the song as it is now: "the music", "the title"… */
export function differences(v: SongFields, now: SongFields): string[] {
  return [
    v.solfa !== now.solfa ? 'the music' : null,
    v.title !== now.title ? 'the title' : null,
    v.composer !== now.composer ? 'the composer' : null,
    v.doh !== now.doh ? 'the key' : null,
    v.time_signature !== now.time_signature ? 'the time' : null,
    JSON.stringify(v.tags) !== JSON.stringify(now.tags) ? 'the tags' : null,
  ].filter((d): d is string => !!d);
}

/** "a, b and c". */
export const andList = (items: string[]) => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
