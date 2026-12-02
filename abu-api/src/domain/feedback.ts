/**
 * Feedback on SolfaScores, in one place (the owner, 2 December 2026: "a feedback channel on the project where current
 * users like composers, arrangers, those who upload their works, can write comments and drop audio as feedback… It
 * will even help to compile the feedbacks at a place so we don't lose it when it's posted on WhatsApp"; migration
 * 0025). Anyone signed in posts (words, a voice note, up to four photos, the song it's about). **Only the admins see
 * it** (the owner, the same day: "the feedback is only meant for the admin to see it and correct the mistakes…
 * not for everybody to see it"): each person sees their own posts and the admins' replies, and replies to their own;
 * the admins see and answer everyone's, and mark a post done (or open again); its writer, or an admin, deletes it.
 * Files are sent up first (POST /api/feedback/media), each under feedback/<who sent it>/, and served only to whoever
 * may read the post they're in (`mayHear`).
 */
import { badRequest, forbidden, notFound } from '../errors';
import { newId, nowIso } from './access';

/** The longest a post's or a reply's words can be, and the most photos a post has. */
export const FEEDBACK_TEXT = 4000;
export const FEEDBACK_PHOTOS = 4;
/** The longest a voice note can be (as a chat's). */
export const FEEDBACK_VOICE_MS = 5 * 60 * 1000;
/** Posts a page. */
const PAGE = 40;

export type FeedbackShow = 'all' | 'open' | 'done' | 'mine';

export interface Person {
  id: string;
  name: string;
  avatar_key: string | null;
}

export interface FeedbackReply {
  id: string;
  author: Person | null;
  body: string;
  voice: { key: string; ms: number } | null;
  created_at: string;
}

export interface FeedbackPost {
  id: string;
  author: Person | null;
  body: string;
  voice: { key: string; ms: number } | null;
  photos: { key: string; width: number | null; height: number | null }[];
  song: { id: string; title: string } | null;
  status: 'open' | 'done';
  done: { by: string | null; at: string } | null;
  created_at: string;
  replies: FeedbackReply[];
}

export interface NewFeedback {
  body?: unknown;
  voice_key?: unknown;
  voice_ms?: unknown;
  photos?: unknown;
  song_id?: unknown;
}

/** Where a person's files go: only they can put them in a post. */
export const feedbackPrefix = (me: string) => `feedback/${me}/`;

const words = (b: unknown) => {
  const t = typeof b === 'string' ? b.trim() : '';
  if (t.length > FEEDBACK_TEXT) throw badRequest(`That’s over ${FEEDBACK_TEXT} characters. Split it into two.`);
  return t;
};
/** A voice note this person sent up, and how long it is. */
const voiceOf = (me: string, key: unknown, ms: unknown): { key: string; ms: number } | null => {
  if (key === undefined || key === null || key === '') return null;
  if (typeof key !== 'string' || !key.startsWith(feedbackPrefix(me)) || key.includes('..')) throw badRequest('The voice note didn’t arrive. Try again.');
  const n = typeof ms === 'number' && Number.isFinite(ms) ? Math.round(ms) : 0;
  return { key, ms: Math.max(0, Math.min(FEEDBACK_VOICE_MS, n)) };
};

export async function createFeedback(db: D1Database, me: string, input: NewFeedback): Promise<FeedbackPost> {
  const body = words(input.body);
  const voice = voiceOf(me, input.voice_key, input.voice_ms);
  const raw = Array.isArray(input.photos) ? input.photos : [];
  if (raw.length > FEEDBACK_PHOTOS) throw badRequest(`Up to ${FEEDBACK_PHOTOS} photos.`);
  const photos = raw.map((p) => {
    const o = (p ?? {}) as Record<string, unknown>;
    if (typeof o.key !== 'string' || !o.key.startsWith(feedbackPrefix(me)) || o.key.includes('..')) throw badRequest('A photo didn’t arrive. Try again.');
    const size = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(1, Math.min(10_000, Math.round(n))) : null);
    return { key: o.key, width: size(o.width), height: size(o.height) };
  });
  if (!body && !voice && !photos.length) throw badRequest('Write something, record a voice note or add a photo.');
  let songId: string | null = null;
  if (typeof input.song_id === 'string' && input.song_id) {
    const song = await db.prepare('select id from songs where id = ?').bind(input.song_id).first<{ id: string }>();
    songId = song?.id ?? null;
  }
  const id = newId();
  await db
    .prepare('insert into feedback (id, author_id, body, voice_key, voice_ms, photos, song_id, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, me, body, voice?.key ?? null, voice?.ms ?? null, photos.length ? JSON.stringify(photos) : null, songId, nowIso())
    .run();
  return (await postsWhere(db, 'f.id = ?', [id]))[0];
}

export async function replyToFeedback(
  db: D1Database,
  me: string,
  feedbackId: string,
  input: { body?: unknown; voice_key?: unknown; voice_ms?: unknown },
  admin = false,
): Promise<{ reply: FeedbackReply; post: FeedbackPost }> {
  const body = words(input.body);
  const voice = voiceOf(me, input.voice_key, input.voice_ms);
  if (!body && !voice) throw badRequest('Write something or record a voice note.');
  const post = (await postsWhere(db, 'f.id = ?', [feedbackId]))[0];
  // Someone else's feedback is between them and the admins.
  if (!post || (!admin && post.author?.id !== me)) throw notFound('That feedback is gone.');
  const id = newId();
  await db
    .prepare('insert into feedback_replies (id, feedback_id, author_id, body, voice_key, voice_ms, created_at) values (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, feedbackId, me, body, voice?.key ?? null, voice?.ms ?? null, nowIso())
    .run();
  const updated = (await postsWhere(db, 'f.id = ?', [feedbackId]))[0];
  return { reply: updated.replies.find((r) => r.id === id)!, post: updated };
}

/**
 * Posts, newest first, a page at a time (`before`: a post's time): an admin's, everyone's (or only those open, done,
 * or their own); anyone else's, only their own (open or done).
 */
export async function listFeedback(db: D1Database, me: string, show: FeedbackShow = 'all', before?: string, admin = false): Promise<FeedbackPost[]> {
  const where: string[] = [];
  const binds: unknown[] = [];
  if (!admin) show = show === 'open' || show === 'done' ? show : 'mine';
  if (!admin && show !== 'mine') {
    where.push('f.author_id = ?');
    binds.push(me);
  }
  if (show === 'open' || show === 'done') {
    where.push('f.status = ?');
    binds.push(show);
  }
  if (show === 'mine') {
    where.push('f.author_id = ?');
    binds.push(me);
  }
  if (before) {
    where.push('f.created_at < ?');
    binds.push(before);
  }
  return postsWhere(db, where.join(' and ') || '1 = 1', binds);
}

/**
 * Whether someone may hear or see a post's or reply's file: their own, an admin, or one in a post of theirs (an
 * admin's voice reply to them).
 */
export async function mayHear(db: D1Database, me: string, key: string, admin: boolean): Promise<boolean> {
  if (admin || key.startsWith(feedbackPrefix(me))) return true;
  const r = await db
    .prepare(
      `select 1 as x from feedback f where f.author_id = ?1 and (f.voice_key = ?2 or instr(f.photos, ?2) > 0
         or exists (select 1 from feedback_replies r where r.feedback_id = f.id and r.voice_key = ?2))`,
    )
    .bind(me, key)
    .first();
  return !!r;
}

/** How many posts are open, for the admins' count. */
export async function openFeedback(db: D1Database): Promise<number> {
  return (await db.prepare(`select count(*) as n from feedback where status = 'open'`).first<{ n: number }>())?.n ?? 0;
}

/** An admin marks a post done, or open again. */
export async function setFeedbackStatus(db: D1Database, me: string, feedbackId: string, status: unknown, admin: boolean): Promise<FeedbackPost> {
  if (!admin) throw forbidden('Only an admin marks feedback done.');
  if (status !== 'open' && status !== 'done') throw badRequest('Done or open?');
  const r = await db
    .prepare('update feedback set status = ?, done_by = ?, done_at = ? where id = ?')
    .bind(status, status === 'done' ? me : null, status === 'done' ? nowIso() : null, feedbackId)
    .run();
  if (!r.meta.changes) throw notFound('That feedback is gone.');
  return (await postsWhere(db, 'f.id = ?', [feedbackId]))[0];
}

/** Its writer, or an admin, deletes a post (its replies with it); the files to delete go back. */
export async function deleteFeedback(db: D1Database, me: string, feedbackId: string, admin: boolean): Promise<string[]> {
  const post = (await postsWhere(db, 'f.id = ?', [feedbackId]))[0];
  if (!post) throw notFound('That feedback is gone.');
  if (post.author?.id !== me && !admin) throw forbidden('Only whoever wrote it, or an admin, can delete it.');
  await db.prepare('delete from feedback where id = ?').bind(feedbackId).run();
  return [post.voice?.key, ...post.photos.map((p) => p.key), ...post.replies.map((r) => r.voice?.key)].filter((k): k is string => !!k);
}

/** Its writer, or an admin, deletes a reply; its voice note's file goes back. */
export async function deleteFeedbackReply(db: D1Database, me: string, replyId: string, admin: boolean): Promise<string | null> {
  const r = await db.prepare('select author_id, voice_key from feedback_replies where id = ?').bind(replyId).first<{ author_id: string | null; voice_key: string | null }>();
  if (!r) throw notFound('That reply is gone.');
  if (r.author_id !== me && !admin) throw forbidden('Only whoever wrote it, or an admin, can delete it.');
  await db.prepare('delete from feedback_replies where id = ?').bind(replyId).run();
  return r.voice_key;
}

interface PostRow {
  id: string;
  author_id: string | null;
  author_name: string | null;
  author_avatar: string | null;
  body: string;
  voice_key: string | null;
  voice_ms: number | null;
  photos: string | null;
  song_id: string | null;
  song_title: string | null;
  status: 'open' | 'done';
  done_name: string | null;
  done_at: string | null;
  created_at: string;
}
interface ReplyRow {
  id: string;
  feedback_id: string;
  author_id: string | null;
  author_name: string | null;
  author_avatar: string | null;
  body: string;
  voice_key: string | null;
  voice_ms: number | null;
  created_at: string;
}

const person = (id: string | null, name: string | null, avatar: string | null): Person | null => (id ? { id, name: name ?? 'Someone', avatar_key: avatar } : null);

async function postsWhere(db: D1Database, where: string, binds: unknown[]): Promise<FeedbackPost[]> {
  const { results } = await db
    .prepare(
      `select f.id, f.author_id, a.display_name as author_name, a.avatar_key as author_avatar, f.body, f.voice_key, f.voice_ms, f.photos,
         f.song_id, s.title as song_title, f.status, d.display_name as done_name, f.done_at, f.created_at
       from feedback f
       left join profiles a on a.id = f.author_id
       left join profiles d on d.id = f.done_by
       left join songs s on s.id = f.song_id
       where ${where} order by f.created_at desc limit ${PAGE}`,
    )
    .bind(...binds)
    .all<PostRow>();
  const ids = results.map((r) => r.id);
  const replies = ids.length
    ? (
        await db
          .prepare(
            `select r.id, r.feedback_id, r.author_id, p.display_name as author_name, p.avatar_key as author_avatar, r.body, r.voice_key, r.voice_ms, r.created_at
             from feedback_replies r left join profiles p on p.id = r.author_id
             where r.feedback_id in (select value from json_each(?)) order by r.created_at`,
          )
          .bind(JSON.stringify(ids))
          .all<ReplyRow>()
      ).results
    : [];
  return results.map((r) => ({
    id: r.id,
    author: person(r.author_id, r.author_name, r.author_avatar),
    body: r.body,
    voice: r.voice_key ? { key: r.voice_key, ms: r.voice_ms ?? 0 } : null,
    photos: r.photos ? (JSON.parse(r.photos) as FeedbackPost['photos']) : [],
    song: r.song_id && r.song_title ? { id: r.song_id, title: r.song_title } : null,
    status: r.status,
    done: r.status === 'done' && r.done_at ? { by: r.done_name, at: r.done_at } : null,
    created_at: r.created_at,
    replies: replies
      .filter((x) => x.feedback_id === r.id)
      .map((x) => ({ id: x.id, author: person(x.author_id, x.author_name, x.author_avatar), body: x.body, voice: x.voice_key ? { key: x.voice_key, ms: x.voice_ms ?? 0 } : null, created_at: x.created_at })),
  }));
}
