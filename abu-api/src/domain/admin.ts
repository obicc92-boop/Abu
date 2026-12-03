/**
 * The admin page (owner's request, 29 November 2026: "the admin can accept or authorize any song published by other
 * users… the admin to be publishing… most of the songs himself"). Admins are named by the email they sign in with, in
 * the ADMIN_EMAILS secret (never in the code: the repository is public). A song someone else shares with everyone
 * waits here until an admin puts it live or says no (with a note); an admin's own songs for everyone are live as
 * they're saved, and ones they keep to themselves can be put live from here. Live songs can be taken down.
 */
import { badRequest, forbidden, notFound } from '../errors';
import { nowIso } from './access';
import { mustBeChecked } from './line-checks';
import { queueSinging } from './singing';
import { changesForAdmins, type AdminChange } from './song-edits';
import { LIVE, type Review } from './songs';

/** The admins' emails, in lower case, from a list separated by commas, semicolons or spaces. */
export function adminEmails(list: string | undefined): Set<string> {
  return new Set((list ?? '').split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean));
}

/** Keeps the profile's admin flag as ADMIN_EMAILS says, for the song rules (seenBy), which read it. */
export async function syncAdmin(db: D1Database, me: string, admin: boolean): Promise<void> {
  const flag = admin ? 1 : 0;
  await db.prepare('update profiles set is_admin = ? where id = ? and is_admin <> ?').bind(flag, me, flag).run();
}

/** A song as the admin page lists it: no sol-fa (each opens on its own page). */
export interface AdminSong {
  id: string;
  title: string;
  composer: string;
  doh: number;
  time_signature: string;
  tags: string[];
  cover_key: string | null;
  audience: 'me' | 'group' | 'everyone';
  review: Review | null;
  review_note: string | null;
  shared_by: string | null;
  shared_by_name: string | null;
  group_name: string | null;
  created_at: string;
  updated_at: string;
  reviewed_at: string | null;
  /** Lines with the original sheet to check them against (src/domain/line-checks.ts), and how many are checked. */
  sheet_lines: number;
  lines_checked: number;
}

export interface AdminQueue {
  /** Changes to songs live for everyone, waiting for an admin (src/domain/song-edits.ts): the song as it was is live meanwhile. */
  changes: AdminChange[];
  /** Shared with everyone by others, waiting for an admin: oldest first. */
  waiting: AdminSong[];
  /** Your own songs that aren't live: saved for yourself or your group, or taken down. */
  yours: AdminSong[];
  /** Others' songs an admin said no to (each still its group's). */
  declined: AdminSong[];
  /** Live for everyone. */
  live: AdminSong[];
  /**
   * Others' songs kept to themselves or their group: seen, not put live (owner's request, 29 November 2026: "the admin
   * should also be able to see the songs which other people also are using in the app, even though they can't publish
   * it live").
   */
  kept: AdminSong[];
}

const COLUMNS = `s.id, s.title, s.composer, s.doh, s.time_signature, s.tags, s.cover_key, s.audience, s.review, s.review_note,
  s.shared_by, p.display_name as shared_by_name, g.name as group_name, s.created_at, s.updated_at, s.reviewed_at,
  (select count(*) from song_line_sheets l where l.song_id = s.id) as sheet_lines,
  (select count(*) from song_line_checks c where c.song_id = s.id and instr(s.solfa, c.text) > 0
     and exists (select 1 from song_line_sheets l where l.song_id = s.id and l.line = c.line)) as lines_checked,
  -- Its verses after the first (line 0 of the checks, src/domain/line-checks.ts), counted with its lines.
  (instr(lower(s.solfa), '[verses]') > 0) as has_verses,
  exists (select 1 from song_line_checks c where c.song_id = s.id and c.line = 0 and instr(s.solfa, c.text) > 0) as verses_checked,
  -- Its accompaniment, listened to as one more (src/domain/accompaniment.ts).
  exists (select 1 from song_accompaniments a where a.song_id = s.id) as has_acc,
  exists (select 1 from song_accompaniments a where a.song_id = s.id and a.checked_at is not null) as acc_checked
  from songs s left join profiles p on p.id = s.shared_by left join groups g on g.id = s.shared_from_group`;

type Row = Omit<AdminSong, 'tags'> & { tags: string; has_verses: number; verses_checked: number; has_acc: number; acc_checked: number };
const toSong = ({ has_verses, verses_checked, has_acc, acc_checked, ...r }: Row): AdminSong => {
  // The verses after the first, and the accompaniment, each count as one more line to check, for a song checked
  // against its sheet.
  const lined = r.sheet_lines > 0;
  const verses = lined && !!has_verses;
  const acc = lined && !!has_acc;
  return {
    ...r,
    tags: JSON.parse(r.tags),
    sheet_lines: r.sheet_lines + (verses ? 1 : 0) + (acc ? 1 : 0),
    lines_checked: r.lines_checked + (verses && verses_checked ? 1 : 0) + (acc && acc_checked ? 1 : 0),
  };
};

export async function adminQueue(db: D1Database, me: string): Promise<AdminQueue> {
  const [waiting, yours, declined, live, kept] = await db.batch([
    db.prepare(`select ${COLUMNS} where s.review = 'pending' order by s.updated_at`),
    db.prepare(`select ${COLUMNS} where s.shared_by = ? and not ${LIVE} order by s.updated_at desc`).bind(me),
    db.prepare(`select ${COLUMNS} where s.review = 'declined' and coalesce(s.shared_by, '') <> ? order by s.reviewed_at desc`).bind(me),
    db.prepare(`select ${COLUMNS} where ${LIVE} order by s.title collate nocase`),
    db.prepare(`select ${COLUMNS} where s.audience <> 'everyone' and coalesce(s.shared_by, '') <> ? order by s.updated_at desc`).bind(me),
  ]);
  const list = (r: D1Result<unknown>) => (r.results as Row[]).map(toSong);
  return { waiting: list(waiting), changes: await changesForAdmins(db), yours: list(yours), declined: list(declined), live: list(live), kept: list(kept) };
}

/** How many songs, and changes to live songs, are waiting for an admin (for the admin's row on Me). */
export async function waitingCount(db: D1Database): Promise<number> {
  const r = await db
    .prepare(
      `select (select count(*) from songs where review = 'pending') + (select count(*) from song_edits where status = 'pending' and stage = 'admin') as n`,
    )
    .first<{ n: number }>();
  return r?.n ?? 0;
}

async function songFor(db: D1Database, songId: string) {
  const s = await db.prepare('select id, shared_by, audience, review from songs where id = ?').bind(songId).first<{ id: string; shared_by: string | null; audience: string; review: Review | null }>();
  if (!s) throw notFound('That song doesn’t exist.');
  return s;
}

/**
 * Live for everyone: a song someone shared with everyone (waiting, or said no to before), or an admin's own song. A
 * song someone keeps to themselves or their group stays theirs: only they can open it to everyone.
 */
export async function approveSong(db: D1Database, me: string, songId: string): Promise<void> {
  const s = await songFor(db, songId);
  if (s.audience !== 'everyone' && s.shared_by !== me) throw forbidden('Only songs shared with everyone can be put live: this one is kept for its group.');
  // A song with its original sheet's lines goes live only once an admin has checked every line against them.
  await mustBeChecked(db, songId);
  await db
    .prepare(`update songs set audience = 'everyone', review = 'approved', review_note = null, reviewed_by = ?, reviewed_at = ? where id = ?`)
    .bind(me, nowIso(), songId)
    .run();
  // Live: in the queue to be sung with its words, once (src/domain/singing.ts).
  await queueSinging(db, me, songId);
}

/** The most characters of an admin's note on a song they say no to. */
export const NOTE_LENGTH = 300;

/** Not live: a song waiting (said no to), or a live one taken down, with a note for whoever shared it. */
export async function declineSong(db: D1Database, me: string, songId: string, note: string | null): Promise<void> {
  const s = await songFor(db, songId);
  if (s.audience !== 'everyone') throw badRequest('That song isn’t shared with everyone.');
  const why = (note ?? '').replace(/\s+/g, ' ').trim().slice(0, NOTE_LENGTH) || null;
  await db.prepare(`update songs set review = 'declined', review_note = ?, reviewed_by = ?, reviewed_at = ? where id = ?`).bind(why, me, nowIso(), songId).run();
}
