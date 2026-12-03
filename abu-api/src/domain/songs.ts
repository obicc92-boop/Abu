/**
 * The song library, sharing and editing songs, who can see each song, original sheets, covers, and each group's
 * repertoire.
 */
// The same sol-fa reader as the app, so nothing with broken sol-fa is ever saved.
import { parseSolfa, songVoices, voicesPattern } from '../../../abu-app/src/solfa';
import { badRequest, forbidden, friendly, notFound } from '../errors';
import { followCorrection, type AccFollowed } from './acc-follow';
import { musicChanged, queueSinging } from './singing';
import { membershipOf, newId, nowIso, requireLeader, requireMember } from './access';

export interface Song {
  id: string;
  title: string;
  composer: string;
  /** Doh as semitones above C. */
  doh: number;
  time_signature: string;
  tags: string[];
  solfa: string;
  /**
   * Who sings it ("Choir", "Tenor solo", "Duet"…): chosen among its tags, or worked out from its parts on each save
   * (abu-app/src/solfa/voices.ts). Null for a song not saved since 3 December 2026 nor filled in yet.
   */
  voices: string | null;
  /** R2 key and file type of the original sheet, if attached. */
  sheet_key: string | null;
  sheet_type: string | null;
  /** R2 key of the song's cover picture (served at /api/<cover_key>), and where it came from; null without one. */
  cover_key: string | null;
  cover_source: CoverSource | null;
  /** Who can see it: whoever shared it, the group it was shared from, or everyone. */
  audience: Audience;
  /**
   * For a song shared with everyone: waiting for an admin, live for everyone, or not (with the admin's note); until
   * it's approved, only its group (or whoever shared it) sees it. null for songs not shared with everyone.
   */
  review: Review | null;
  review_note: string | null;
  /** Which admin approved it (or said no), and when. */
  reviewed_by: string | null;
  reviewed_at: string | null;
  shared_by: string | null;
  shared_by_name: string | null;
  shared_from_group: string | null;
  /** Name of the group it was shared from: "Shared by St. Mary's Choir". */
  group_name: string | null;
  created_at: string;
  updated_at: string;
  /** Who saved it last (null for saves before 21 November 2026). */
  updated_by: string | null;
  /** After an edit that went to the group's creator to approve (the song unchanged meanwhile): who it went to. */
  proposed?: { to: string };
  /** After a save that changed its music: how its accompaniment followed (src/domain/acc-follow.ts), if it has one. */
  accompaniment_followed?: AccFollowed;
}

/**
 * Who can see a song (owner's request, 21 November 2026: "Only me", "My group" or "Everyone", chosen when it's
 * saved). Songs saved before then are everyone's. Admins will see every song, with the admin page to come.
 */
export type Audience = 'me' | 'group' | 'everyone';
export const AUDIENCES: readonly Audience[] = ['me', 'group', 'everyone'];

/** Where a song's cover came from: a picture someone chose, or one made by AI. */
export type CoverSource = 'upload' | 'ai';

/**
 * The songs someone can see, as SQL on `s` (songs) with its values: everyone's; their own; their group's; and any
 * song in the repertoire or a song order of a group they're in (a leader who could see it put it there). Signed
 * out, only everyone's. Home's feed (src/domain/home.ts) uses the same rule, so it never shows a song the list wouldn't.
 */
export function seenBy(viewer: string | null, { asAdmin = true }: { asAdmin?: boolean } = {}): { sql: string; values: unknown[] } {
  if (!viewer) return { sql: LIVE, values: [] };
  // A song for everyone that's waiting for an admin (or that an admin said no to) is its group's in the meantime.
  // Admins see every song (owner, 21 November 2026), to approve them.
  return {
    sql: `(${LIVE} or s.shared_by = ?
      or (s.audience in ('group', 'everyone') and s.shared_from_group in (select group_id from memberships where user_id = ? and status = 'active'))
      or ${asAdmin ? 'exists (select 1 from profiles a where a.id = ? and a.is_admin = 1)' : '? is null'}
      or exists (select 1 from repertoire r join memberships m on m.group_id = r.group_id
                 where r.song_id = s.id and m.user_id = ? and m.status = 'active')
      or exists (select 1 from event_items i join events e on e.id = i.event_id join memberships m on m.group_id = e.group_id
                 where i.song_id = s.id and m.user_id = ? and m.status = 'active'))`,
    values: [viewer, viewer, viewer, viewer, viewer],
  };
}

/** A song live for everyone: shared with everyone, and approved by an admin (or saved by one). */
export const LIVE = `(s.audience = 'everyone' and s.review = 'approved')`;

export type Review = 'pending' | 'approved' | 'declined';

/**
 * A song's review as it's saved for `audience`: an admin's song for everyone is live at once; anyone else's waits for
 * an admin, unless it's live already (an edit to a live song keeps it live; admins can take it down). A song that's
 * not for everyone has none.
 */
export function reviewOnSave(audience: Audience, admin: boolean, was: Review | null): Review | null {
  if (audience !== 'everyone') return null;
  if (was === 'approved') return 'approved';
  // An admin's song they took down stays down until they put it live again from the admin page.
  if (admin) return was === 'declined' ? 'declined' : 'approved';
  return 'pending';
}

type SongRow = Omit<Song, 'tags'> & { tags: string };
const toSong = (r: SongRow): Song => ({ ...r, tags: JSON.parse(r.tags) });

const SELECT = `select s.*, g.name as group_name, p.display_name as shared_by_name
  from songs s left join groups g on g.id = s.shared_from_group left join profiles p on p.id = s.shared_by`;

export interface SongInput {
  title?: string;
  composer?: string;
  doh?: number;
  time_signature?: string;
  tags?: string[];
  solfa?: string;
  /**
   * Save it even though the sol-fa has problems the checker found (owner's request, 21 November 2026: "a button
   * which says to ignore these rules"). The person chose it; the song plays as best it can until they're fixed.
   */
  ignore_problems?: boolean;
  /** Who can see it. A new song without one is everyone's (as from an app from before the choice). */
  audience?: Audience;
}

export interface SongFilters {
  /** Matches title, composer, or the song's words and sol-fa. */
  query?: string;
  /** Only songs with this tag, e.g. "Communion" or "Igbo", or for these voices, e.g. "Choir" or "Solo". */
  tag?: string;
  /** Only songs someone has typed the sol-fa for. */
  playable?: boolean;
  limit?: number;
}

/** The songs someone can see (signed out: everyone's), searched and filtered. */
export async function listSongs(db: D1Database, viewer: string | null, filters: SongFilters = {}): Promise<Song[]> {
  // An admin's library is a member's: songs waiting for an admin aren't listed as if they were live (the owner, 30
  // November 2026: "there are still unapproved songs still showing on the song page"); they're on the admin page,
  // and an admin still opens any song (getSong).
  const seen = seenBy(viewer, { asAdmin: false });
  const where = [seen.sql];
  const values: unknown[] = [...seen.values];
  const q = filters.query?.trim().replace(/[%_]/g, '');
  if (q) {
    // Also who sings it: "tenor solo", "duet", "choir".
    where.push('(s.title like ? or s.composer like ? or s.solfa like ? or s.voices like ?)');
    values.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (filters.tag?.trim()) {
    // A tag, or voices ("Solo" finds every solo, a tenor's or inside a choir piece too).
    const voices = voicesPattern(filters.tag);
    where.push(`(exists (select 1 from json_each(s.tags) t where t.value = ? collate nocase)${voices ? ' or s.voices like ?' : ''})`);
    values.push(filters.tag.trim(), ...(voices ? [voices] : []));
  }
  if (filters.playable) where.push(`length(trim(s.solfa)) > 0`);
  const limit = Math.min(Math.max(filters.limit ?? 100, 1), 200);
  const { results } = await db
    .prepare(`${SELECT} where ${where.join(' and ')} order by s.title collate nocase limit ?`)
    .bind(...values, limit)
    .all<SongRow>();
  return results.map(toSong);
}

/** A song, if the viewer can see it (signed out: only everyone's). One they can't see is "not found". */
export async function getSong(db: D1Database, songId: string, viewer: string | null): Promise<Song> {
  const seen = seenBy(viewer);
  const row = await db.prepare(`${SELECT} where s.id = ? and ${seen.sql}`).bind(songId, ...seen.values).first<SongRow>();
  if (!row) throw notFound('That song doesn’t exist, or it isn’t shared with you.');
  return toSong(row);
}

/** Who sings a song, from its sol-fa's parts and the voices chosen among its tags (see `Song.voices`). */
export function voicesOf(song: Pick<Song, 'solfa' | 'time_signature' | 'doh' | 'tags'>): string | null {
  return songVoices(parseSolfa(song.solfa, { time: song.time_signature, key: song.doh }).parts, song.tags);
}

/** Checks who a song is for: "My group" needs the group it's shared from. */
function audienceFor(audience: unknown, group: string | null): Audience {
  if (!AUDIENCES.includes(audience as Audience)) throw badRequest('Choose who can see the song.');
  if (audience === 'group' && !group) throw badRequest('Choose the group it’s shared from, so its members can see it.');
  return audience as Audience;
}

/** Checks a song's details, and its sol-fa with the same reader the app uses. */
function validate(song: Required<Pick<SongInput, 'title' | 'composer' | 'doh' | 'time_signature' | 'tags' | 'solfa'>>, ignoreProblems = false): void {
  if (!song.title.trim()) throw badRequest('Give the song a title.');
  if (song.title.length > 200) throw badRequest('Keep the title under 200 characters.');
  if (song.composer.length > 200) throw badRequest('Keep the composer under 200 characters.');
  if (!Number.isInteger(song.doh) || song.doh < 0 || song.doh > 11) throw badRequest('Choose the key (doh).');
  if (!/^\d{1,2}\/\d{1,2}$/.test(song.time_signature)) throw badRequest('Choose the time, e.g. 4/4.');
  if (!Array.isArray(song.tags) || song.tags.length > 12 || song.tags.some((t) => typeof t !== 'string' || !t.trim() || t.length > 30)) {
    throw badRequest('Use up to 12 tags, each under 30 characters.');
  }
  if (song.solfa.length > 100_000) throw badRequest('That sol-fa is too long to save.');
  if (song.solfa.trim() && !ignoreProblems) {
    const parsed = parseSolfa(song.solfa, { time: song.time_signature, key: song.doh });
    if (parsed.errors.length) throw badRequest(`The sol-fa has a problem: ${parsed.errors[0].message}`);
  }
}

/** Share a song, optionally on behalf of a group you're in, for yourself, that group or everyone. */
export async function shareSong(db: D1Database, me: string, input: SongInput & { title: string; shared_from_group?: string | null }, admin = false): Promise<Song> {
  const song = {
    title: input.title?.trim() ?? '',
    composer: input.composer?.trim() ?? '',
    doh: input.doh ?? 0,
    time_signature: input.time_signature ?? '4/4',
    tags: (input.tags ?? []).map((t) => t.trim()),
    solfa: input.solfa ?? '',
  };
  validate(song, input.ignore_problems);
  if (input.shared_from_group) await requireMember(db, input.shared_from_group, me);
  const audience = audienceFor(input.audience ?? 'everyone', input.shared_from_group ?? null);
  const review = reviewOnSave(audience, admin, null);
  const id = newId();
  try {
    await db
      .prepare(
        `insert into songs (id, title, composer, doh, time_signature, tags, solfa, voices, shared_by, shared_from_group, audience, updated_by, review, reviewed_by, reviewed_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        song.title,
        song.composer,
        song.doh,
        song.time_signature,
        JSON.stringify(song.tags),
        song.solfa,
        voicesOf(song),
        me,
        input.shared_from_group ?? null,
        audience,
        me,
        review,
        review === 'approved' ? me : null,
        review === 'approved' ? nowIso() : null,
      )
      .run();
  } catch (e) {
    throw friendly(e);
  }
  // Live at once (an admin's): in the queue to be sung with its words (singing.ts).
  if (review === 'approved') await queueSinging(db, me, id);
  return getSong(db, id, me);
}

/** Whoever shared a song, or anyone in the group it was shared from, can edit it. */
export async function canEditSong(db: D1Database, me: string, song: Pick<Song, 'shared_by' | 'shared_from_group' | 'audience'>, admin = false): Promise<boolean> {
  if (song.shared_by === me) return true;
  // An admin edits any song shared with everyone, waiting or live (fixing a line found wrong against its sheet:
  // src/app/admin-check.tsx); songs kept to a group or their sharer stay theirs.
  if (admin && song.audience === 'everyone') return true;
  if (!song.shared_from_group) return false;
  const m = await membershipOf(db, song.shared_from_group, me);
  return m?.status === 'active';
}

const CANT_EDIT = 'Only whoever shared this song, or their group, can edit it.';

/**
 * Who puts in changes to a group's songs (owner, 29 November 2026: "The edit should go through the group creator",
 * first for songs live for everyone, then "Yes" for songs kept to the group too): the person who started the group a
 * song was shared from, while they're still one of its leaders; else its leaders. null when nobody needs to: a song
 * kept to its sharer ("Only me"), or not shared from a group (your own space's songs are only yours to edit).
 */
export async function editApprover(db: D1Database, song: Pick<Song, 'audience' | 'shared_from_group'>): Promise<{ ids: string[]; name: string } | null> {
  if (song.audience === 'me' || !song.shared_from_group) return null;
  const g = await db
    .prepare(
      `select g.type, g.created_by, p.display_name as name,
         (select role from memberships m where m.group_id = g.id and m.user_id = g.created_by and m.status = 'active') as role
       from groups g left join profiles p on p.id = g.created_by where g.id = ?`,
    )
    .bind(song.shared_from_group)
    .first<{ type: string; created_by: string | null; name: string | null; role: string | null }>();
  if (!g || g.type === 'personal') return null;
  if (g.created_by && g.role === 'leader') return { ids: [g.created_by], name: g.name ?? 'the group’s leader' };
  const { results } = await db
    .prepare(
      `select m.user_id, p.display_name as name from memberships m join profiles p on p.id = m.user_id
       where m.group_id = ? and m.role = 'leader' and m.status = 'active' order by m.joined_at`,
    )
    .bind(song.shared_from_group)
    .all<{ user_id: string; name: string }>();
  if (!results.length) return null;
  return { ids: results.map((r) => r.user_id), name: results.length === 1 ? results[0].name : 'the group’s leaders' };
}

/** Whether `me`'s changes to a song wait for someone (and who): not an admin's, nor its approver's. */
/**
 * Who `me`'s changes to a song wait for, as the app says it: the group's creator, or for a song live for everyone
 * (past the creator, or the creator's own), an admin (src/domain/song-edits.ts); null when they go in at once.
 */
export async function changesWaitFor(db: D1Database, me: string, song: Pick<Song, 'audience' | 'shared_from_group' | 'review'>, admin = false): Promise<string | null> {
  if (admin) return null;
  return (await editsGoTo(db, me, song)) ?? (song.audience === 'everyone' && song.review === 'approved' ? 'an admin' : null);
}

export async function editsGoTo(db: D1Database, me: string, song: Pick<Song, 'audience' | 'shared_from_group'>, admin = false): Promise<string | null> {
  if (admin) return null;
  const approver = await editApprover(db, song);
  return approver && !approver.ids.includes(me) ? approver.name : null;
}

type SongFields = Pick<Song, 'title' | 'composer' | 'doh' | 'time_signature' | 'tags' | 'solfa'>;

export async function editSong(db: D1Database, me: string, songId: string, patch: SongInput, admin = false): Promise<Song> {
  const current = await getSong(db, songId, me);
  if (!(await canEditSong(db, me, current, admin))) throw forbidden(CANT_EDIT);
  // Only whoever shared it changes who sees it (so nobody else can make it theirs alone, or open it to everyone).
  const audience = patch.audience === undefined || patch.audience === current.audience ? current.audience : audienceFor(patch.audience, current.shared_from_group);
  if (audience !== current.audience && current.shared_by !== me) throw forbidden('Only whoever shared this song can change who sees it.');
  const next = {
    title: patch.title?.trim() ?? current.title,
    composer: patch.composer?.trim() ?? current.composer,
    doh: patch.doh ?? current.doh,
    time_signature: patch.time_signature ?? current.time_signature,
    tags: patch.tags?.map((t) => t.trim()) ?? current.tags,
    solfa: patch.solfa ?? current.solfa,
  };
  validate(next, patch.ignore_problems);
  const changed =
    next.title !== current.title ||
    next.composer !== current.composer ||
    next.doh !== current.doh ||
    next.time_signature !== current.time_signature ||
    JSON.stringify(next.tags) !== JSON.stringify(current.tags) ||
    next.solfa !== current.solfa;
  // A change to a group's song waits for the group's creator; the song stays as it is meanwhile. (A song kept to its
  // sharer, before or after, is theirs alone: saved at once.)
  if (changed && current.audience !== 'me' && audience !== 'me') {
    const to = await editsGoTo(db, me, { audience, shared_from_group: current.shared_from_group }, admin);
    if (to) {
      // Who sees it, changed by its sharer, changes now; the music waits.
      if (audience !== current.audience) await saveSong(db, me, current, current, audience, admin, false);
      await db.batch([
        db.prepare(`delete from song_edits where song_id = ? and proposed_by = ? and status <> 'approved'`).bind(songId, me),
        db
          .prepare(
            `insert into song_edits (id, song_id, group_id, proposed_by, title, composer, doh, time_signature, tags, solfa) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(newId(), songId, current.shared_from_group, me, next.title, next.composer, next.doh, next.time_signature, JSON.stringify(next.tags), next.solfa),
      ]);
      return { ...(await getSong(db, songId, me)), proposed: { to } };
    }
    // Live for everyone and staying so: the change waits for an admin, the song as it was meanwhile (the owner, 30
    // November 2026: "No song should go without the admin having a look at it"). The group's creator's own change,
    // or the sharer's from their own space; an admin's is in at once.
    if (!admin && current.audience === 'everyone' && current.review === 'approved' && audience === 'everyone') {
      if (!current.shared_from_group) throw forbidden('Only an admin can change this song.');
      const at = nowIso();
      await db.batch([
        db.prepare(`delete from song_edits where song_id = ? and proposed_by = ? and status <> 'approved'`).bind(songId, me),
        db
          .prepare(
            `insert into song_edits (id, song_id, group_id, proposed_by, title, composer, doh, time_signature, tags, solfa, stage, passed_by, passed_at)
             values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'admin', ?, ?)`,
          )
          .bind(newId(), songId, current.shared_from_group, me, next.title, next.composer, next.doh, next.time_signature, JSON.stringify(next.tags), next.solfa, me, at),
      ]);
      return { ...(await getSong(db, songId, me)), proposed: { to: 'an admin' } };
    }
  }
  return saveSong(db, me, current, next, audience, admin, changed);
}

/**
 * Saves a song's new details and music, `by` whom (kept as who saved it, and who replaced the version kept), with who
 * sees it and its review as they follow from that. Used by editing, and by putting in a change that waited.
 */
export async function saveSong(db: D1Database, by: string, current: Song, next: SongFields, audience: Audience, admin: boolean, changed: boolean): Promise<Song> {
  const songId = current.id;
  const me = by;
  const now = nowIso();
  // For everyone: a song not live yet waits for an admin again (with what was changed), one live stays live.
  let review = changed || audience !== current.audience ? reviewOnSave(audience, admin, current.review) : current.review;
  // A song with its original sheet's lines goes live only from Put live once every line is checked
  // (src/domain/line-checks.ts), never by being saved, even by an admin (Abide with Me went live on 30 November 2026
  // when its sharer, an admin, saved it unchecked).
  if (review === 'approved' && current.review !== 'approved' && (await db.prepare('select 1 as x from song_line_sheets where song_id = ? limit 1').bind(songId).first())) {
    review = 'pending';
  }
  const newlyApproved = review === 'approved' && current.review !== 'approved';
  const update = db
    .prepare(
      `update songs set title = ?, composer = ?, doh = ?, time_signature = ?, tags = ?, solfa = ?, voices = ?, audience = ?, updated_at = ?, updated_by = ?,
         review = ?, review_note = ?, reviewed_by = ?, reviewed_at = ? where id = ?`,
    )
    .bind(
      next.title,
      next.composer,
      next.doh,
      next.time_signature,
      JSON.stringify(next.tags),
      next.solfa,
      voicesOf(next),
      audience,
      now,
      changed ? me : current.updated_by,
      review,
      review === current.review ? current.review_note : null,
      newlyApproved ? me : review === current.review ? current.reviewed_by : null,
      newlyApproved ? now : review === current.review ? current.reviewed_at : null,
      songId,
    );
  // Its accompaniment follows the corrected music (the staff score's mistakes it doubled), in the same transaction.
  const follow = changed ? await followCorrection(db, songId, current, next) : { update: null, followed: null };
  try {
    // A change keeps the song as it was, in the same transaction as the change (see `songVersions`).
    await db.batch(changed ? [...keepVersion(db, songId, me, now), update, ...(follow.update ? [follow.update] : [])] : [update]);
  } catch (e) {
    throw friendly(e);
  }
  if (newlyApproved) await queueSinging(db, me, songId);
  // Sung with its words: its music changed, so it's sung again, and heard once an admin has approved that (singing.ts).
  if (next.solfa !== current.solfa || next.doh !== current.doh || next.time_signature !== current.time_signature) await musicChanged(db, songId);
  const saved = await getSong(db, songId, me);
  return follow.followed ? { ...saved, accompaniment_followed: follow.followed } : saved;
}

/* ---------- Earlier versions ---------- */

/**
 * Earlier versions of a song (owner's yes, 21 November 2026, after the song editor's "Fill in an example" was saved
 * over Worthy is the Lamb and its music had to be got back by rewinding the whole database): every save that changes
 * a song keeps it as it was, the last `VERSIONS_KEPT`. Whoever can edit the song sees them and can bring one back,
 * which keeps the song as it was too, so bringing one back can be undone the same way.
 */
export const VERSIONS_KEPT = 20;

export interface SongVersion {
  id: string;
  title: string;
  composer: string;
  doh: number;
  time_signature: string;
  tags: string[];
  solfa: string;
  /** When this version was saved, and by whom (null when not known: saves before versions were kept). */
  saved_at: string;
  saved_by_name: string | null;
  /** When a newer save replaced it, and by whom. */
  replaced_at: string;
  replaced_by_name: string | null;
}

/** The statements that keep a song as it is now, before `me` changes it, and let go of versions past the last few. */
function keepVersion(db: D1Database, songId: string, me: string, now: string): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `insert into song_versions (id, song_id, title, composer, doh, time_signature, tags, solfa, saved_at, saved_by, replaced_at, replaced_by)
         select ?, id, title, composer, doh, time_signature, tags, solfa, updated_at, updated_by, ?, ? from songs where id = ?`,
      )
      .bind(newId(), now, me, songId),
    db
      .prepare(
        `delete from song_versions where song_id = ? and id not in
           (select id from song_versions where song_id = ? order by replaced_at desc, rowid desc limit ${VERSIONS_KEPT})`,
      )
      .bind(songId, songId),
  ];
}

/** A song's earlier versions, newest first: for whoever can edit it. */
export async function songVersions(db: D1Database, me: string, songId: string, admin = false): Promise<SongVersion[]> {
  const song = await getSong(db, songId, me);
  if (!(await canEditSong(db, me, song, admin))) throw forbidden(CANT_EDIT);
  const { results } = await db
    .prepare(
      `select v.id, v.title, v.composer, v.doh, v.time_signature, v.tags, v.solfa, v.saved_at, v.replaced_at,
         sp.display_name as saved_by_name, rp.display_name as replaced_by_name
       from song_versions v left join profiles sp on sp.id = v.saved_by left join profiles rp on rp.id = v.replaced_by
       where v.song_id = ? order by v.replaced_at desc, v.rowid desc`,
    )
    .bind(songId)
    .all<Omit<SongVersion, 'tags'> & { tags: string }>();
  return results.map((r) => ({ ...r, tags: JSON.parse(r.tags) }));
}

/** Brings an earlier version back, keeping the song as it is now as a version too. */
export async function bringBackVersion(db: D1Database, me: string, songId: string, versionId: string, admin = false): Promise<Song> {
  const version = (await songVersions(db, me, songId, admin)).find((v) => v.id === versionId);
  if (!version) throw notFound('That version isn’t kept any more.');
  // It was saved once: bring it back as it was, even if its bars don't all add up.
  const { title, composer, doh, time_signature, tags, solfa } = version;
  return editSong(db, me, songId, { title, composer, doh, time_signature, tags, solfa, ignore_problems: true }, admin);
}

/**
 * Whoever shared it, or a leader of the group it was shared from. Not while a
 * song order uses it. Returns the R2 keys of its sheet and its cover, for the caller to delete.
 */
export async function deleteSong(db: D1Database, me: string, songId: string): Promise<{ sheet: string | null; cover: string | null }> {
  const song = await getSong(db, songId, me);
  const leader = song.shared_from_group ? (await membershipOf(db, song.shared_from_group, me))?.role === 'leader' : false;
  if (song.shared_by !== me && !leader) throw forbidden('Only whoever shared this song, or their group’s leader, can delete it.');
  try {
    await db.prepare('delete from songs where id = ?').bind(songId).run();
  } catch (e) {
    throw friendly(e, 'This song is in a song order, so it can’t be deleted. Take it out of the order first.');
  }
  return { sheet: song.sheet_key, cover: song.cover_key };
}

/* ---------- Original sheets (the files live in R2) ---------- */

/** The R2 key and type for a new sheet, after checking you may change the song. */
export async function prepareSheet(db: D1Database, me: string, songId: string, admin = false): Promise<Song> {
  const song = await getSong(db, songId, me);
  if (!(await canEditSong(db, me, song, admin))) throw forbidden(CANT_EDIT);
  // A group's song: its sheet is changed (or taken off) by whoever its changes go through; one with none yet can be
  // given one (a song just saved, its sheet sent after it).
  const to = song.sheet_key ? await changesWaitFor(db, me, song, admin) : null;
  if (to) throw forbidden(`Only ${to} can change this song’s sheet.`);
  return song;
}

/** Records a new sheet; returns the old sheet's key, for the caller to delete. */
export async function setSheet(db: D1Database, songId: string, key: string | null, type: string | null): Promise<string | null> {
  const old = await db.prepare('select sheet_key from songs where id = ?').bind(songId).first<{ sheet_key: string | null }>();
  await db.prepare('update songs set sheet_key = ?, sheet_type = ?, updated_at = ? where id = ?').bind(key, type, nowIso(), songId).run();
  return old?.sheet_key ?? null;
}

/* ---------- Covers (the pictures live in R2; made by AI in src/covers.ts) ---------- */

/** The song, after checking you may change its cover: whoever can edit the song. */
export async function prepareCover(db: D1Database, me: string, songId: string): Promise<Song> {
  const song = await getSong(db, songId, me);
  if (!(await canEditSong(db, me, song))) throw forbidden(CANT_EDIT);
  return song;
}

/**
 * `songs.cover_tried_at` for a song whose cover someone took away: the AI doesn't make it another without being
 * asked (src/auto-covers.ts only claims songs never tried, or tried before a date, and this sorts after every date).
 */
export const NO_AUTO_COVER = 'never';

/**
 * Records a song's new cover and where it came from, or takes it away (both null). A cover isn't an edit of the
 * song: no version is kept, and updated_at and updated_by stay as they were. Returns the old cover's key, for the
 * caller to delete; read in the same transaction as the change, so two new covers at once can't both miss it.
 */
export async function setCover(db: D1Database, songId: string, key: string | null, source: CoverSource | null): Promise<string | null> {
  // A cover taken away stays away: no cover is made for the song without anyone asking (src/auto-covers.ts).
  const [old, update] = await db.batch<{ cover_key: string | null }>([
    db.prepare('select cover_key from songs where id = ?').bind(songId),
    key
      ? db.prepare('update songs set cover_key = ?, cover_source = ? where id = ?').bind(key, source, songId)
      : db.prepare('update songs set cover_key = null, cover_source = null, cover_tried_at = ? where id = ?').bind(NO_AUTO_COVER, songId),
  ]);
  // Deleted meanwhile: the caller takes back the picture it just put in the bucket.
  if (!update.meta.changes) throw notFound('That song doesn’t exist, or it isn’t shared with you.');
  return old.results[0]?.cover_key ?? null;
}

/* ---------- Repertoire ("Our repertoire", or "My songs" in your own space) ---------- */

export async function addToRepertoire(db: D1Database, me: string, groupId: string, songId: string): Promise<void> {
  await requireLeader(db, groupId, me, 'Only a leader can add songs to the repertoire.');
  await getSong(db, songId, me);
  await db.prepare('insert into repertoire (group_id, song_id, added_by) values (?, ?, ?) on conflict do nothing').bind(groupId, songId, me).run();
}

export async function removeFromRepertoire(db: D1Database, me: string, groupId: string, songId: string): Promise<void> {
  await requireLeader(db, groupId, me, 'Only a leader can remove songs from the repertoire.');
  await db.prepare('delete from repertoire where group_id = ? and song_id = ?').bind(groupId, songId).run();
}

export async function listRepertoire(db: D1Database, me: string, groupId: string): Promise<Song[]> {
  await requireMember(db, groupId, me);
  const { results } = await db
    .prepare(`${SELECT} join repertoire r on r.song_id = s.id where r.group_id = ? order by s.title collate nocase`)
    .bind(groupId)
    .all<SongRow>();
  return results.map(toSong);
}

/* ---------- A song, as seen by you ---------- */

export interface SongForMe {
  can_edit: boolean;
  /** Who your changes go to first (a song live for everyone: its group's creator), or null when they save at once. */
  edits_go_to: string | null;
  /** Groups you're in that have it in their repertoire (your own space = "My songs"). */
  in_groups: string[];
  plays: number;
  knows_part: boolean;
}

export async function songForMe(db: D1Database, me: string, songId: string, admin = false): Promise<SongForMe> {
  const song = await getSong(db, songId, me);
  const [groups, practice] = await Promise.all([
    db
      .prepare(
        `select r.group_id from repertoire r join memberships m on m.group_id = r.group_id
         where r.song_id = ? and m.user_id = ? and m.status = 'active'`,
      )
      .bind(songId, me)
      .all<{ group_id: string }>(),
    db.prepare('select plays, knows_part from practice where user_id = ? and song_id = ?').bind(me, songId).first<{ plays: number; knows_part: number }>(),
  ]);
  const canEdit = await canEditSong(db, me, song, admin);
  return {
    can_edit: canEdit,
    edits_go_to: canEdit ? await changesWaitFor(db, me, song, admin) : null,
    in_groups: groups.results.map((g) => g.group_id),
    plays: practice?.plays ?? 0,
    knows_part: practice?.knows_part === 1,
  };
}
