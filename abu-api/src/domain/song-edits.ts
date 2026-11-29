/**
 * Changes waiting for approval (owner, 29 November 2026: "The edit should go through the group creator", for songs live
 * for everyone and, the same day, for songs kept to the group too). A change to a group's song, by anyone but the
 * person who started the group it was shared from (or an admin), is kept
 * here (`editSong` in songs.ts) and the song stays as it is. Its approver sees it on the song's page and in their To
 * do, opens it to see and play it, and puts it in (as if its writer had saved it: an earlier version is kept, so it
 * can be undone) or says no, with a note the writer sees. The writer can take it back while it waits.
 */
import { badRequest, forbidden, notFound } from '../errors';
import { nowIso } from './access';
import { editApprover, getSong, saveSong, type Song } from './songs';

export interface SongEdit {
  id: string;
  song_id: string;
  proposed_by: string;
  proposed_by_name: string;
  created_at: string;
  status: 'pending' | 'approved' | 'declined';
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  note: string | null;
  title: string;
  composer: string;
  doh: number;
  time_signature: string;
  tags: string[];
  solfa: string;
}

type EditRow = Omit<SongEdit, 'tags'> & { tags: string };
const toEdit = (r: EditRow): SongEdit => ({ ...r, tags: JSON.parse(r.tags) });

const SELECT = `select e.id, e.song_id, e.proposed_by, pp.display_name as proposed_by_name, e.created_at, e.status,
    rp.display_name as reviewed_by_name, e.reviewed_at, e.note, e.title, e.composer, e.doh, e.time_signature, e.tags, e.solfa
  from song_edits e join profiles pp on pp.id = e.proposed_by left join profiles rp on rp.id = e.reviewed_by`;

/** A said-no change shows its writer the note for this long. */
const DECLINED_SHOWN_DAYS = 14;

/**
 * A song's changes for `me`: to its approver, every one waiting; to anyone else, their own (waiting, or said no to
 * lately). Oldest first.
 */
export async function songEdits(db: D1Database, me: string, songId: string): Promise<{ to_approve: SongEdit[]; mine: SongEdit | null; approver: string | null }> {
  const song = await getSong(db, songId, me);
  const approver = await editApprover(db, song);
  const approving = !!approver?.ids.includes(me);
  const since = new Date(Date.now() - DECLINED_SHOWN_DAYS * 864e5).toISOString();
  const [waiting, mine] = await Promise.all([
    approving
      ? db.prepare(`${SELECT} where e.song_id = ? and e.status = 'pending' order by e.created_at`).bind(songId).all<EditRow>()
      : Promise.resolve({ results: [] as EditRow[] }),
    db
      .prepare(`${SELECT} where e.song_id = ? and e.proposed_by = ? and (e.status = 'pending' or (e.status = 'declined' and e.reviewed_at > ?)) order by e.created_at desc limit 1`)
      .bind(songId, me, since)
      .first<EditRow>(),
  ]);
  return { to_approve: waiting.results.map(toEdit), mine: mine ? toEdit(mine) : null, approver: approver?.name ?? null };
}

/** A waiting change and its song, for whoever approves it. */
async function forApprover(db: D1Database, me: string, editId: string): Promise<{ edit: SongEdit; song: Song }> {
  const row = await db.prepare(`${SELECT} where e.id = ?`).bind(editId).first<EditRow>();
  if (!row) throw notFound('That change isn’t there any more.');
  const song = await getSong(db, row.song_id, me);
  const approver = await editApprover(db, song);
  if (!approver?.ids.includes(me)) throw forbidden(`Only ${approver?.name ?? 'the group’s creator'} can put in changes to this song.`);
  if (row.status !== 'pending') throw badRequest(row.status === 'approved' ? 'That change is in already.' : 'That change was said no to.');
  return { edit: toEdit(row), song };
}

/** Puts a waiting change in, as its writer's save (the song as it was is kept as an earlier version). */
export async function approveEdit(db: D1Database, me: string, editId: string): Promise<{ song: Song; proposedBy: string }> {
  const { edit, song } = await forApprover(db, me, editId);
  const next = { title: edit.title, composer: edit.composer, doh: edit.doh, time_signature: edit.time_signature, tags: edit.tags, solfa: edit.solfa };
  const changed =
    next.title !== song.title ||
    next.composer !== song.composer ||
    next.doh !== song.doh ||
    next.time_signature !== song.time_signature ||
    JSON.stringify(next.tags) !== JSON.stringify(song.tags) ||
    next.solfa !== song.solfa;
  const saved = await saveSong(db, edit.proposed_by, song, next, song.audience, false, changed);
  await db.prepare(`update song_edits set status = 'approved', reviewed_by = ?, reviewed_at = ? where id = ?`).bind(me, nowIso(), editId).run();
  return { song: saved, proposedBy: edit.proposed_by };
}

/** Says no to a waiting change, with a note its writer sees (optional). */
export async function declineEdit(db: D1Database, me: string, editId: string, note: string | null): Promise<{ song: Song; proposedBy: string; note: string | null }> {
  const { edit, song } = await forApprover(db, me, editId);
  const said = note?.trim().slice(0, 300) || null;
  await db.prepare(`update song_edits set status = 'declined', reviewed_by = ?, reviewed_at = ?, note = ? where id = ?`).bind(me, nowIso(), said, editId).run();
  return { song, proposedBy: edit.proposed_by, note: said };
}

/** Its writer takes back a change still waiting, or puts away one said no to. */
export async function withdrawEdit(db: D1Database, me: string, editId: string): Promise<void> {
  const row = await db.prepare('select proposed_by, status from song_edits where id = ?').bind(editId).first<{ proposed_by: string; status: string }>();
  if (!row) throw notFound('That change isn’t there any more.');
  if (row.proposed_by !== me) throw forbidden('Only whoever made a change can take it back.');
  if (row.status === 'approved') throw badRequest('That change is in already.');
  await db.prepare('delete from song_edits where id = ?').bind(editId).run();
}

/** Changes waiting in a group's songs for `me` to put in (their To do): how many, and the first's song. */
export async function editsToApprove(db: D1Database, me: string, groupId: string): Promise<{ count: number; song_id: string; song_title: string } | null> {
  const { results } = await db
    .prepare(
      `select e.song_id, s.title, s.audience, s.review, s.shared_from_group from song_edits e join songs s on s.id = e.song_id
       where e.group_id = ? and e.status = 'pending' order by e.created_at`,
    )
    .bind(groupId)
    .all<{ song_id: string; title: string; audience: Song['audience']; review: Song['review']; shared_from_group: string | null }>();
  if (!results.length) return null;
  const approver = await editApprover(db, { audience: 'group', shared_from_group: groupId });
  if (!approver?.ids.includes(me)) return null;
  // Only songs still the group's (one its sharer has kept to themselves since is theirs to change at once).
  const live = results.filter((r) => r.audience !== 'me');
  return live.length ? { count: live.length, song_id: live[0].song_id, song_title: live[0].title } : null;
}
