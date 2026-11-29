/** Mentions in a chat message ("@Adaeze Obi"): who a message's words name. */

export type Person = { id: string; name: string };

/**
 * Who the text mentions: each person whose whole "@Name" is in it. Longer names first, each taken out once found, so
 * "@Ada Obi" mentions Ada Obi and not also an Ada; "@Adaeze" isn't "@Ada".
 */
export function mentionsIn(text: string, people: Person[]): string[] {
  let rest = text;
  const ids: string[] = [];
  for (const p of [...people].sort((a, b) => b.name.length - a.name.length)) {
    const at = new RegExp(`@${p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu');
    if (!at.test(rest)) continue;
    ids.push(p.id);
    rest = rest.replace(at, ' ');
  }
  return ids;
}
