/**
 * A song's accompaniment following a correction to its sol-fa, in the same save (the owner, 2 December 2026: the
 * staff score's mistakes, corrected in the sol-fa, were still played by the accompaniment taken from it; "if the
 * system can correct the staff score with the corrections from the solfa score it can get the work done with one
 * single stroke"). How it follows: abu-app/src/solfa/follow-voices.ts. Its check ("Sounds right") stays: it's the
 * same accompaniment, playing what the voices now sing, and the line corrected is checked again with it.
 */
import { followVoices, parseSolfa, readAccompaniment } from '../../../abu-app/src/solfa';

interface Music {
  solfa: string;
  doh: number;
  time_signature: string;
}

/** What following did: its notes changed, and corrections it played along with but not note for note (left). */
export interface AccFollowed {
  changed: number;
  left: number;
}

/**
 * The statement that brings a song's accompaniment in line with its music changed from `before` to `after` (null when
 * it has none, or nothing it plays changed), and what it did.
 */
export async function followCorrection(db: D1Database, songId: string, before: Music, after: Music): Promise<{ update: D1PreparedStatement | null; followed: AccFollowed | null }> {
  if (before.solfa === after.solfa && before.time_signature === after.time_signature) return { update: null, followed: null };
  const row = await db.prepare('select source, label, instrument, notes, layers from song_accompaniments where song_id = ?').bind(songId).first<Record<string, string | null>>();
  if (!row) return { update: null, followed: null };
  const acc = readAccompaniment({ ...row, notes: JSON.parse(row.notes ?? '[]'), layers: row.layers ? JSON.parse(row.layers) : undefined });
  if (!acc) return { update: null, followed: null };
  const was = parseSolfa(before.solfa, { time: before.time_signature, key: before.doh });
  const now = parseSolfa(after.solfa, { time: after.time_signature, key: after.doh });
  const out = followVoices(was, now, acc);
  if (!out.changed) return { update: null, followed: out.left ? { changed: 0, left: out.left } : null };
  // Kept as an accompaniment the player can take (MAX_NOTES and the rest), or left as it was.
  const next = readAccompaniment(out.acc);
  if (!next) return { update: null, followed: { changed: 0, left: out.left + 1 } };
  const update = db
    .prepare(`update song_accompaniments set notes = ?, layers = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where song_id = ?`)
    .bind(JSON.stringify(next.notes), next.layers?.length ? JSON.stringify(next.layers) : null, songId);
  return { update, followed: { changed: out.changed, left: out.left } };
}
