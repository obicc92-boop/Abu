/**
 * Deleting your own account (an MVP need: the Play Store asks that an app with accounts lets people delete theirs, in
 * the app and on the web). With your password, from Me → Account. Goes: your sign-in, sessions and profile; your own
 * space and its setlists; songs only you could see; groups where you were the only member; your replies, marks,
 * practice, reads, reactions, notifications and direct chats (with their messages). Stays, without your name: songs
 * you shared with a group or everyone (the group's or the library's), notices, and your messages in group and part
 * chats ("Deleted account"), as on WhatsApp. A leader of a group with other members makes someone else a leader first,
 * so no group is left without one.
 */
import { verifyPassword } from '../auth';
import { AppError, badRequest } from '../errors';

export interface DeletedFiles {
  avatars: string[];
  sheets: string[];
  covers: string[];
}

export async function deleteAccount(db: D1Database, me: string, password: string): Promise<DeletedFiles> {
  const login = await db.prepare(`select password from account where userId = ? and providerId = 'credential'`).bind(me).first<{ password: string | null }>();
  if (!login?.password || !(await verifyPassword({ hash: login.password, password }))) throw new AppError(403, 'That password isn’t right.');

  // Groups you lead: with others in them, someone else must lead first; with nobody else, they go with you.
  const { results: led } = await db
    .prepare(
      `select g.id, g.name,
         (select count(*) from memberships o where o.group_id = g.id and o.user_id <> ?1 and o.status = 'active') as others,
         (select count(*) from memberships o where o.group_id = g.id and o.user_id <> ?1 and o.status = 'active' and o.role = 'leader') as leaders
       from memberships m join groups g on g.id = m.group_id
       where m.user_id = ?1 and m.role = 'leader' and g.type <> 'personal'`,
    )
    .bind(me)
    .all<{ id: string; name: string; others: number; leaders: number }>();
  const stuck = led.filter((g) => g.others > 0 && g.leaders === 0);
  if (stuck.length) {
    throw badRequest(
      `You lead ${stuck.map((g) => g.name).join(' and ')}. Make someone else a leader first (Group tab, Manage on their name), so the group isn’t left without one.`,
    );
  }
  const alone = led.filter((g) => g.others === 0).map((g) => g.id);
  const personal = await db.prepare(`select id from groups where type = 'personal' and created_by = ?`).bind(me).first<{ id: string }>();
  const gone = [...alone, ...(personal ? [personal.id] : [])];

  // Songs only you could see (kept to you, or in your own space and not live for everyone), with their files.
  const { results: songs } = await db
    .prepare(
      `select id, sheet_key, cover_key from songs where shared_by = ?1
         and (audience = 'me' or (shared_from_group = ?2 and not (audience = 'everyone' and review = 'approved')))`,
    )
    .bind(me, personal?.id ?? '')
    .all<{ id: string; sheet_key: string | null; cover_key: string | null }>();
  const avatar = await db.prepare('select avatar_key from profiles where id = ?').bind(me).first<{ avatar_key: string | null }>();
  // Their sheets' lines' pictures (song_line_sheets), read before the songs (and so these rows) go.
  const { results: lineSheets } = await db
    .prepare('select song_id, sheet_key from song_line_sheets where song_id in (select value from json_each(?))')
    .bind(JSON.stringify(songs.map((s) => s.id)))
    .all<{ song_id: string; sheet_key: string }>();

  // The groups first (their setlists, song orders and repertoires with them), then the songs, then you.
  await db.batch([
    ...gone.map((id) => db.prepare('delete from groups where id = ?').bind(id)),
    // A song in another group's song order stays (its order would break), without your name.
    ...songs.map((s) => db.prepare('delete from songs where id = ? and not exists (select 1 from event_items where song_id = ?)').bind(s.id, s.id)),
    db.prepare('delete from profiles where id = ?').bind(me),
    db.prepare('delete from "user" where id = ?').bind(me),
  ]);
  const { results: left } = await db
    .prepare('select id from songs where id in (select value from json_each(?))')
    .bind(JSON.stringify(songs.map((s) => s.id)))
    .all<{ id: string }>();
  const kept = new Set(left.map((r) => r.id));
  const deleted = songs.filter((s) => !kept.has(s.id));
  return {
    avatars: avatar?.avatar_key ? [avatar.avatar_key] : [],
    sheets: [
      ...deleted.map((s) => s.sheet_key).filter((k): k is string => !!k),
      ...lineSheets.filter((l) => !kept.has(l.song_id)).map((l) => l.sheet_key),
    ],
    covers: deleted.map((s) => s.cover_key).filter((k): k is string => !!k),
  };
}
