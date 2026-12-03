/**
 * The "abu" Worker. Pages and files of the web app are served straight from
 * static assets (see wrangler.jsonc); only /api/* runs this code, and the pages
 * of shared links (a song's, an invite's), which get their own preview (src/share.ts).
 *
 * Every signed-in route goes through src/domain, which checks who may do what.
 */
import { Hono } from 'hono';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';

import { getAuth } from './auth';
import type { Role } from './domain/access';
import {
  approveMember,
  createGroup,
  getGroup,
  getProfile,
  groupPreview,
  joinGroup,
  leaveGroup,
  newGroupCode,
  listMembers,
  myGroups,
  removeMember,
  setAvatar,
  setPart,
  setRole,
  updateGroup,
  updateProfile,
  type GroupSettings,
  type GroupType,
} from './domain/groups';
import {
  addToOrder,
  copyOrder,
  createEvent,
  deleteEvent,
  eventDetails,
  listEvents,
  listReplies,
  removeFromOrder,
  reply,
  setOrder,
  songHistory,
  updateEvent,
  type EventKind,
  type Reply,
} from './domain/events';
import {
  attendanceReport,
  attendanceSheet,
  checkIn,
  checkInCode,
  markAttendance,
  markRest,
  myAttendance,
  reportCsv,
  type AttendanceStatus,
} from './domain/attendance';
import { adminEmails, adminQueue, approveSong, declineSong, syncAdmin, waitingCount } from './domain/admin';
import { checkAccompaniment, getAccompaniment, putAccompaniment, removeAccompaniment } from './domain/accompaniment';
import { checkLine as checkSheetLine, checkWhole, LINE_KINDS, lineSheetKeys, putLineSheet, sheetCheck, uncheckLine, type LineKind } from './domain/line-checks';
import { approveSinging, askToSing, isSinging, jobFailed, jobSung, keptSinging, nextJob, singingQueue, songSinging, type SungPart } from './domain/singing';
import {
  chatDetails,
  deleteMessage,
  editMessage,
  getMessage,
  latestUnread,
  listChats,
  listMessages,
  markRead,
  CHAT_MEDIA_TYPES,
  mediaPrefix,
  openChat,
  react,
  sendMessage,
  setLeadersOnly,
  unreadTotal,
  type NewMessage,
} from './domain/chats';
import { ChatRoom } from './live';
import { isExpoToken, knownPushService } from './push';
import { deleteNotice, listNotices, pinNotice, postNotice } from './domain/notices';
import { leaderTodo } from './domain/todo';
import { AN_ADMIN, approveEdit, declineEdit, songEdits, withdrawEdit } from './domain/song-edits';
import { deleteAccount } from './domain/account';
import { alertPeople, listAlerts, markAlertsRead, recentAlerts, type Alert } from './alerts';
import { createFeedback, deleteFeedback, deleteFeedbackReply, feedbackPrefix, listFeedback, mayHear, openFeedback, replyToFeedback, setFeedbackStatus, type FeedbackShow } from './domain/feedback';
import { myPractice, partReadiness, practiceSummary, recordPlay, setKnowsPart } from './domain/practice';
import {
  addToRepertoire,
  deleteSong,
  editApprover,
  canEditSong,
  editSong,
  getSong,
  listRepertoire,
  listSongs,
  prepareCover,
  prepareSheet,
  removeFromRepertoire,
  setCover,
  setSheet,
  bringBackVersion,
  shareSong,
  songForMe,
  songVersions,
  type Audience,
  type CoverSource,
  type Song,
  type SongInput,
} from './domain/songs';
import { homeFeed } from './domain/home';
import { newId, requireMember } from './domain/access';
import { refundCover, reserveCover } from './domain/covers';
import { coverMaker, MAX_IDEA, oneLine, pictureType, promptFor } from './covers';
import { autoCoverSong, coverLiveSongs, coverWhatHomeShowed } from './auto-covers';
import { scanAllowance, useScan } from './domain/scan';
import { checkImage, checkLine, cloudflareReady, fixLine, partOf, readHeading, readLayout, readLine, readLineWords, readMarks, readPage, readWords, scanningReady, scanReaders } from './scan';
import { AppError, badRequest, forbidden, notFound } from './errors';
import { sitePage } from './share';

type App = { Bindings: Env; Variables: { userId: string; admin: boolean } };

const app = new Hono<App>().basePath('/api');

/** Who's asking, if they're signed in: songs can be seen signed out, but only everyone's. */
async function viewer(c: { env: Env; req: { raw: Request } }): Promise<string | null> {
  const session = await getAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  return session?.user.id ?? null;
}

/* ---------- Open to everyone ---------- */

app.get('/health', async (c) => {
  const row = await c.env.DB.prepare(`select count(*) as tables from sqlite_master where type = 'table'`).first<{ tables: number }>();
  return c.json({ ok: true, tables: row?.tables ?? 0 });
});

/**
 * Too many tries in a minute (guessing a password, or group codes to join): Cloudflare's rate limiting (wrangler.jsonc:
 * ratelimits). Sign-in tries are counted by the email tried, not the address, as a whole choir signing in on one
 * hall's Wi-Fi, or many people behind a phone network's one address, shares it; joining, by the person. Skipped where
 * Cloudflare gives no address (the tests, wrangler dev).
 */
const limited = (pick: (env: Env) => RateLimit | undefined, keyOf: (c: Context<App>) => Promise<string | null>) =>
  createMiddleware<App>(async (c, next) => {
    const limiter = pick(c.env);
    const ip = c.req.header('cf-connecting-ip');
    if (limiter && ip) {
      const key = (await keyOf(c)) ?? `ip:${ip}`;
      const { success } = await limiter.limit({ key });
      if (!success) throw new AppError(429, 'Too many tries. Wait a minute, then try again.');
    }
    await next();
  });
/** The email a sign-in or password reset is for (read from a copy of the request, which Better Auth reads after). */
const emailTried = async (c: Context<App>) => {
  const b = (await c.req.raw.clone().json().catch(() => null)) as { email?: unknown } | null;
  return typeof b?.email === 'string' && b.email.trim() ? `email:${b.email.trim().toLowerCase()}` : null;
};
const byPerson = async (c: Context<App>) => (c.get('userId') ? `user:${c.get('userId')}` : null);
const authLimit = limited((env) => env.AUTH_LIMIT, emailTried);
const signUpLimit = limited((env) => env.SIGN_UP_LIMIT, async () => null);
const joinLimit = limited((env) => env.JOIN_LIMIT, byPerson);
for (const path of ['/auth/sign-in/*', '/auth/request-password-reset', '/auth/forget-password', '/auth/change-password']) app.use(path, authLimit);
app.use('/auth/sign-up/*', signUpLimit);

// Sign up, sign in, sign out, session: handled by Better Auth.
app.on(['GET', 'POST'], '/auth/*', (c) => getAuth(c.env).handler(c.req.raw));

app.get('/songs', async (c) =>
  c.json(
    await listSongs(c.env.DB, await viewer(c), {
      query: c.req.query('q'),
      tag: c.req.query('tag'),
      playable: c.req.query('playable') === '1',
    }),
  ),
);
app.get('/songs/:id', async (c) => c.json(await getSong(c.env.DB, c.req.param('id'), await viewer(c))));

/** The original sheet (PDF or photo), for whoever can see the song. */
app.get('/songs/:id/sheet', async (c) => {
  const song = await getSong(c.env.DB, c.req.param('id'), await viewer(c));
  const file = song.sheet_key ? await c.env.SHEETS.get(song.sheet_key) : null;
  if (!file) throw notFound('This song has no original sheet attached.');
  const ext = song.sheet_key!.split('.').pop();
  const name = song.title.replace(/[^\w .-]+/g, '').trim() || 'sheet';
  return new Response(file.body, {
    headers: {
      'content-type': song.sheet_type ?? 'application/octet-stream',
      'content-disposition': `inline; filename="${name}.${ext}"`,
      // A song not for everyone isn't kept by shared caches.
      'cache-control': song.audience === 'everyone' && song.review === 'approved' ? 'public, max-age=86400' : 'private, max-age=86400',
    },
  });
});

/**
 * A profile picture, by its key (avatars/<person>/<picture>.jpg). Each picture has a key of its own that's hard to
 * guess, so it's served like a song's sheet, and kept by phones for good: a new picture gets a new key.
 */
app.get('/avatars/:user/:file', async (c) => {
  const key = `avatars/${c.req.param('user')}/${c.req.param('file')}`;
  const file = await c.env.AVATARS.get(key);
  if (!file) throw notFound('No such picture.');
  return new Response(file.body, {
    headers: {
      'content-type': file.httpMetadata?.contentType ?? 'image/jpeg',
      'cache-control': 'public, max-age=31536000, immutable',
    },
  });
});

/**
 * A song's cover, by its key (covers/<song>/<picture>.jpg). Served like a profile picture: each picture has a key of
 * its own that's hard to guess, kept by phones for good, as a new cover gets a new key.
 */
/** A line of a song's original sheet (src/domain/line-checks.ts), by its key, hard to guess, as covers are. */
app.get('/lines/:song/:file', async (c) => {
  const file = await c.env.SHEETS.get(`lines/${c.req.param('song')}/${c.req.param('file')}`);
  if (!file) throw notFound('No such picture.');
  return new Response(file.body, {
    headers: { 'content-type': file.httpMetadata?.contentType ?? 'image/png', 'cache-control': 'public, max-age=31536000, immutable' },
  });
});

/** A part of a song sung with its words (src/domain/singing.ts), by its key: a new recording gets a new key. */
app.get('/singing/:song/:job/:file', async (c) => {
  const file = await c.env.SHEETS.get(`singing/${c.req.param('song')}/${c.req.param('job')}/${c.req.param('file')}`);
  if (!file) throw notFound('No such recording.');
  return new Response(file.body, { headers: { 'content-type': 'audio/mp4', 'cache-control': 'public, max-age=31536000, immutable' } });
});

/** What a song's page plays sung with its words: the approved recording, while it fits the music; for an admin, the job too. */
app.get('/songs/:id/singing', async (c) => {
  const session = await getAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  // Only for whoever can see the song.
  await getSong(c.env.DB, c.req.param('id'), session?.user.id ?? null);
  const admin = !!session && adminEmails(c.env.ADMIN_EMAILS).has(session.user.email.toLowerCase());
  return c.json(await songSinging(c.env.DB, c.req.param('id'), admin), 200, { 'cache-control': 'private, no-cache' });
});

/** A song's recordings that are no longer needed (neither its job's nor its live one's), deleted. */
async function tidySinging(env: Env, songId: string, all = false): Promise<void> {
  const keep = all ? new Set<string>() : await keptSinging(env.DB, songId);
  const listed = await env.SHEETS.list({ prefix: `singing/${songId}/` });
  const gone = listed.objects.map((o) => o.key).filter((k) => ![...keep].some((p) => k.startsWith(p)));
  if (gone.length) await env.SHEETS.delete(gone);
}

app.get('/covers/:song/:file', async (c) => {
  const key = `covers/${c.req.param('song')}/${c.req.param('file')}`;
  const file = await c.env.COVERS.get(key);
  if (!file) throw notFound('No such picture.');
  return new Response(file.body, {
    headers: {
      'content-type': file.httpMetadata?.contentType ?? 'image/jpeg',
      'cache-control': 'public, max-age=31536000, immutable',
    },
  });
});

/** Home's feed (src/domain/home.ts), for whoever is looking (signed out: only everyone's songs); ?tag= for one tag. */
app.get('/home', async (c) => {
  const feed = await homeFeed(c.env.DB, await viewer(c), { tag: c.req.query('tag') });
  // Covers for songs and collections it shows without one, made after the answer has gone (src/auto-covers.ts).
  c.executionCtx.waitUntil(coverWhatHomeShowed(c.env, feed));
  return c.json(feed);
});

/* ---------- Signed in ---------- */

const signedIn = createMiddleware<App>(async (c, next) => {
  const session = await getAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  if (!session) throw new AppError(401, 'Sign in first.');
  c.set('userId', session.user.id);
  // An admin: named by email in the ADMIN_EMAILS secret (src/domain/admin.ts).
  c.set('admin', adminEmails(c.env.ADMIN_EMAILS).has(session.user.email.toLowerCase()));
  await next();
});

/** The JSON body as an object, or {} when there isn't one. */
async function body(c: { req: { json: () => Promise<unknown> } }): Promise<Record<string, unknown>> {
  const value = await c.req.json().catch(() => ({}));
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
const text = (b: Record<string, unknown>, key: string): string | undefined => (typeof b[key] === 'string' ? (b[key] as string) : undefined);
/** The lines of a whole-sheet check: [{ line, text }], a line counted from 1 (0: the verses after the first). */
function wholeLines(v: unknown): { line: number; text: string }[] {
  if (!Array.isArray(v) || v.length > 500) throw badRequest('Which lines were checked?');
  return v.map((x) => {
    const r = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    if (typeof r.line !== 'number' || !Number.isInteger(r.line) || r.line < 0 || typeof r.text !== 'string') throw badRequest('Which lines were checked?');
    return { line: r.line, text: r.text };
  });
}
const flag = (b: Record<string, unknown>, key: string): boolean | undefined => (typeof b[key] === 'boolean' ? (b[key] as boolean) : undefined);
/** A voice part, or null for "not set" / "I don't sing". */
function part(b: Record<string, unknown>): string | null {
  const p = text(b, 'part')?.trim() || null;
  if (p && p.length > 12) throw badRequest('A part’s name is 12 letters at most.');
  return p;
}

/* ---------- Songs (signed in) ---------- */

function songInput(b: Record<string, unknown>): SongInput {
  return {
    title: text(b, 'title'),
    composer: text(b, 'composer'),
    doh: typeof b.doh === 'number' ? b.doh : undefined,
    time_signature: text(b, 'time_signature'),
    tags: Array.isArray(b.tags) ? b.tags.filter((t): t is string => typeof t === 'string') : undefined,
    solfa: text(b, 'solfa'),
    ignore_problems: flag(b, 'ignore_problems'),
    audience: text(b, 'audience') as Audience | undefined,
  };
}

app.post('/songs', signedIn, async (c) => {
  const b = await body(c);
  const song = await shareSong(c.env.DB, c.get('userId'), {
    ...songInput(b),
    title: text(b, 'title') ?? '',
    shared_from_group: text(b, 'shared_from_group') ?? null,
  }, c.get('admin'));
  // A new song gets a cover made by AI, after the answer has gone (src/auto-covers.ts): it's there by the time the
  // song shows on Home, unless its sharer chooses a picture first.
  if (c.env.AUTO_COVERS === 'on') c.executionCtx.waitUntil(autoCoverSong(c.env, song.id).catch((e) => console.error('auto covers:', e)));
  return c.json(song, 201);
});

/** The group's creator told of a change waiting for them (src/alerts.ts), after the answer has gone. */
async function tellApprover(c: { env: Env; executionCtx: { waitUntil(p: Promise<unknown>): void }; get(k: 'userId'): string }, song: Song) {
  if (!song.proposed) return;
  // With the admins (a change to a song live for everyone): every admin is told.
  const approver = song.proposed.to === AN_ADMIN ? { ids: await adminIds(c.env.DB) } : await editApprover(c.env.DB, song);
  const who = (await c.env.DB.prepare('select display_name from profiles where id = ?').bind(c.get('userId')).first<{ display_name: string }>())?.display_name ?? 'Someone';
  const people = (approver?.ids ?? []).filter((p) => p !== c.get('userId'));
  c.executionCtx.waitUntil(
    alertPeople(c.env, people, { title: `A change to “${song.title}”`, body: `${who} suggested a change. Look at it, then put it in or say no.`, url: `/song/${song.id}`, kind: 'song' }).catch((e: unknown) =>
      console.error('alerts:', e),
    ),
  );
}

app.patch('/songs/:id', signedIn, async (c) => {
  const song = await editSong(c.env.DB, c.get('userId'), c.req.param('id'), songInput(await body(c)), c.get('admin'));
  await tellApprover(c, song);
  return c.json(song);
});

app.delete('/songs/:id', signedIn, async (c) => {
  // The pictures of its sheet's lines, read before the song (and so their rows) goes.
  const lines = await lineSheetKeys(c.env.DB, [c.req.param('id')]);
  const { sheet, cover } = await deleteSong(c.env.DB, c.get('userId'), c.req.param('id'));
  if (sheet) await c.env.SHEETS.delete(sheet);
  if (lines.length) await c.env.SHEETS.delete(lines);
  if (cover) await c.env.COVERS.delete(cover);
  // Its words' recordings too.
  c.executionCtx.waitUntil(tidySinging(c.env, c.req.param('id'), true).catch((e: unknown) => console.error('singing files:', e)));
  return c.json({ ok: true });
});

/** Earlier versions of a song, for whoever can edit it, and bringing one back (src/domain/songs.ts). */
app.get('/songs/:id/versions', signedIn, async (c) => c.json(await songVersions(c.env.DB, c.get('userId'), c.req.param('id'), c.get('admin'))));
app.post('/songs/:id/versions/:version/bring-back', signedIn, async (c) => {
  const song = await bringBackVersion(c.env.DB, c.get('userId'), c.req.param('id'), c.req.param('version'), c.get('admin'));
  await tellApprover(c, song);
  return c.json(song);
});

/** What you can do with a song, and your own practice of it. */
app.get('/songs/:id/me', signedIn, async (c) => c.json(await songForMe(c.env.DB, c.get('userId'), c.req.param('id'), c.get('admin'))));

/** Changes to a song live for everyone, waiting for its group's creator (src/domain/song-edits.ts). */
app.get('/songs/:id/edits', signedIn, async (c) => c.json(await songEdits(c.env.DB, c.get('userId'), c.req.param('id'), c.get('admin'))));
/** Its writer told, after the answer has gone. */
const tellWriter = (c: { env: Env; executionCtx: { waitUntil(p: Promise<unknown>): void } }, to: string, alert: Alert) =>
  c.executionCtx.waitUntil(alertPeople(c.env, [to], alert).catch((e: unknown) => console.error('alerts:', e)));
/** The admins (profiles.is_admin, kept in step with ADMIN_EMAILS by /me). */
async function adminIds(db: D1Database): Promise<string[]> {
  return (await db.prepare('select id from profiles where is_admin = 1').all<{ id: string }>()).results.map((r) => r.id);
}
const nameOf = async (db: D1Database, id: string) => (await db.prepare('select display_name from profiles where id = ?').bind(id).first<{ display_name: string }>())?.display_name ?? 'The group’s leader';
app.post('/song-edits/:id/approve', signedIn, async (c) => {
  const { song, proposedBy, passedOn } = await approveEdit(c.env.DB, c.get('userId'), c.req.param('id'), c.get('admin'));
  const who = await nameOf(c.env.DB, c.get('userId'));
  if (passedOn) {
    // A change to a song live for everyone: on to the admins, its writer told it's on its way.
    if (proposedBy !== c.get('userId')) tellWriter(c, proposedBy, { title: `Your change to “${song.title}”`, body: `${who} said yes. It goes in once an admin has looked at it too.`, url: `/song/${song.id}`, kind: 'song' });
    const admins = (await adminIds(c.env.DB)).filter((p) => p !== c.get('userId'));
    c.executionCtx.waitUntil(
      alertPeople(c.env, admins, { title: `A change to “${song.title}”`, body: `${who} said yes to a change. Look at it, then put it live or say no.`, url: `/song/${song.id}`, kind: 'song' }).catch(
        (e: unknown) => console.error('alerts:', e),
      ),
    );
    return c.json(song);
  }
  tellWriter(c, proposedBy, { title: `Your change to “${song.title}” is in`, body: `${who} put it in.`, url: `/song/${song.id}`, kind: 'song' });
  return c.json(song);
});
app.post('/song-edits/:id/decline', signedIn, async (c) => {
  const note = (await body(c)).note;
  const { song, proposedBy, note: said } = await declineEdit(c.env.DB, c.get('userId'), c.req.param('id'), typeof note === 'string' ? note : null, c.get('admin'));
  tellWriter(c, proposedBy, {
    title: `Your change to “${song.title}”`,
    body: `${await nameOf(c.env.DB, c.get('userId'))} said no${said ? `: “${said}”` : '.'}`,
    url: `/song/${song.id}`,
    kind: 'song',
  });
  return c.json({ ok: true });
});
app.delete('/song-edits/:id', signedIn, async (c) => {
  await withdrawEdit(c.env.DB, c.get('userId'), c.req.param('id'));
  return c.json({ ok: true });
});

const SHEET_TYPES: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_SHEET_BYTES = 10 * 1024 * 1024;

/** Attach or replace the original sheet. The body is the file; Content-Type says what it is. */
app.put('/songs/:id/sheet', signedIn, async (c) => {
  const songId = c.req.param('id');
  const type = (c.req.header('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const ext = SHEET_TYPES[type];
  if (!ext) throw badRequest('Attach a PDF, or a photo (JPEG, PNG or WebP).');
  if (Number(c.req.header('content-length') ?? 0) > MAX_SHEET_BYTES) throw badRequest('That file is over 10 MB. Try a smaller photo or PDF.');
  await prepareSheet(c.env.DB, c.get('userId'), songId, c.get('admin'));
  const file = await c.req.arrayBuffer();
  if (!file.byteLength) throw badRequest('That file is empty.');
  if (file.byteLength > MAX_SHEET_BYTES) throw badRequest('That file is over 10 MB. Try a smaller photo or PDF.');
  const key = `sheets/${songId}/${newId()}.${ext}`;
  await c.env.SHEETS.put(key, file, { httpMetadata: { contentType: type } });
  const old = await setSheet(c.env.DB, songId, key, type);
  if (old) await c.env.SHEETS.delete(old);
  return c.json(await getSong(c.env.DB, songId, c.get('userId')));
});

app.delete('/songs/:id/sheet', signedIn, async (c) => {
  const songId = c.req.param('id');
  await prepareSheet(c.env.DB, c.get('userId'), songId, c.get('admin'));
  const old = await setSheet(c.env.DB, songId, null, null);
  if (old) await c.env.SHEETS.delete(old);
  return c.json(await getSong(c.env.DB, songId, c.get('userId')));
});

/*
 * Covers (Home's redesign, 25 November 2026), in the COVERS bucket: a picture chosen by whoever can edit the song, or
 * one made by AI (src/covers.ts). Each picture has a key of its own, so it can be kept by phones for good, and the old
 * one is deleted. A new cover isn't an edit of the song: it keeps no version (see setCover).
 */
const COVER_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_COVER_BYTES = 5 * 1024 * 1024;

/** Puts a new cover in the bucket, records it on the song, and deletes the picture it replaces. */
async function storeCover(env: Env, songId: string, file: ArrayBuffer | Uint8Array, type: string, ext: string, source: CoverSource): Promise<void> {
  const key = `covers/${songId}/${newId()}.${ext}`;
  await env.COVERS.put(key, file, { httpMetadata: { contentType: type } });
  let old: string | null;
  try {
    old = await setCover(env.DB, songId, key, source);
  } catch (e) {
    await env.COVERS.delete(key);
    throw e;
  }
  if (old) await env.COVERS.delete(old);
}

/** A picture chosen for the cover. The body is the picture; Content-Type says what it is. */
app.put('/songs/:id/cover', signedIn, async (c) => {
  const songId = c.req.param('id');
  const type = (c.req.header('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const ext = COVER_TYPES[type];
  if (!ext) throw badRequest('Choose a picture (JPEG, PNG or WebP).');
  if (Number(c.req.header('content-length') ?? 0) > MAX_COVER_BYTES) throw badRequest('That picture is over 5 MB. Try a smaller one.');
  await prepareCover(c.env.DB, c.get('userId'), songId);
  const file = await c.req.arrayBuffer();
  if (!file.byteLength) throw badRequest('That picture is empty.');
  if (file.byteLength > MAX_COVER_BYTES) throw badRequest('That picture is over 5 MB. Try a smaller one.');
  await storeCover(c.env, songId, file, type, ext, 'upload');
  return c.json(await getSong(c.env.DB, songId, c.get('userId')));
});

app.delete('/songs/:id/cover', signedIn, async (c) => {
  const songId = c.req.param('id');
  await prepareCover(c.env.DB, c.get('userId'), songId);
  const old = await setCover(c.env.DB, songId, null, null);
  if (old) await c.env.COVERS.delete(old);
  return c.json(await getSong(c.env.DB, songId, c.get('userId')));
});

/**
 * A cover made by AI from the song's title and tags, and `idea`, the creator's own words for what it should show
 * (optional). Within the daily allowance (src/domain/covers.ts), counted only once the picture is made.
 */
app.post('/songs/:id/cover/make', signedIn, async (c) => {
  const [me, songId] = [c.get('userId'), c.req.param('id')];
  const idea = oneLine(text(await body(c), 'idea') ?? '');
  if (idea.length > MAX_IDEA) throw badRequest(`Keep what the cover should show under ${MAX_IDEA} characters.`);
  const song = await prepareCover(c.env.DB, me, songId);
  await reserveCover(c.env.DB, me);
  let picture: Uint8Array;
  try {
    picture = await coverMaker.make(c.env, await promptFor(c.env, song, idea));
  } catch (e) {
    console.error('covers: the image model failed', e);
    await refundCover(c.env.DB, me);
    throw new AppError(503, 'The cover couldn’t be made just now. Try again in a minute.');
  }
  const kind = pictureType(picture);
  if (!kind) {
    console.error('covers: the image model gave something that isn’t a picture', picture.byteLength);
    await refundCover(c.env.DB, me);
    throw new AppError(503, 'The cover couldn’t be made just now. Try again in a minute.');
  }
  await storeCover(c.env, songId, picture, kind.type, kind.ext, 'ai');
  return c.json(await getSong(c.env.DB, songId, me));
});

/* ---------- Scanning sheets (src/scan.ts) ---------- */

const contentType = (c: { req: { header: (name: string) => string | undefined } }) => (c.req.header('content-type') ?? '').split(';')[0].trim().toLowerCase();

/** What's left of today's allowance, and which AI readers are switched on (the app tries them in order). */
app.get('/scan/allowance', signedIn, async (c) => c.json({ ...(await scanAllowance(c.env.DB, c.get('userId'))), readers: scanReaders(c.env) }));

/** The parts of a line (?parts=S,A,T,B), checked. */
function lineParts(c: { req: { query: (name: string) => string | undefined } }): string[] {
  const parts = (c.req.query('parts') ?? 'S')
    .split(',')
    .map((p) => partOf(p))
    .filter((p): p is string => !!p)
    .slice(0, 6);
  if (!parts.length) throw badRequest('Say which parts the line has (S, A, T, B or Solo).');
  return parts;
}

/** ?time= and ?key=, when known, checked. */
function timeAndKey(c: { req: { query: (name: string) => string | undefined } }): { time?: string; key?: string } {
  const time = c.req.query('time');
  if (time && !/^\d{1,2}\/\d{1,2}$/.test(time)) throw badRequest('The time should look like 4/4.');
  const key = c.req.query('key');
  if (key && !/^[A-G][b#♭♯]?$/.test(key)) throw badRequest('The key should be a note name, like Ab.');
  return { time: time || undefined, key: key || undefined };
}

/** Corrects a line SolfaScores' own model read that fails the checker (?draft=), with Cloudflare's reader; the body is the line's picture. */
app.post('/scan/fix', signedIn, async (c) => {
  cloudflareReady(c.env);
  const parts = lineParts(c);
  const draft = (c.req.query('draft') ?? '').slice(0, 4000);
  if (!draft.trim()) throw badRequest('Send the reading to correct.');
  const opts = timeAndKey(c);
  checkImage(contentType(c), Number(c.req.header('content-length') ?? 1) || 1);
  const image = await c.req.arrayBuffer();
  const type = checkImage(contentType(c), image.byteLength);
  await useScan(c.env.DB, c.get('userId'), 'line');
  return c.json(await fixLine(c.env, image, type, { parts, draft, ...opts }));
});

/** Reads a row of words from its picture (the body), with Cloudflare's reader. */
app.post('/scan/words', signedIn, async (c) => {
  cloudflareReady(c.env);
  checkImage(contentType(c), Number(c.req.header('content-length') ?? 1) || 1);
  const image = await c.req.arrayBuffer();
  const type = checkImage(contentType(c), image.byteLength);
  await useScan(c.env.DB, c.get('userId'), 'line');
  return c.json({ words: await readWords(c.env, image, type) });
});

/** Reads a sheet's heading (title, composer, key, time, tempo) from a picture of the top of its first page, with Cloudflare's reader. */
app.post('/scan/heading', signedIn, async (c) => {
  cloudflareReady(c.env);
  checkImage(contentType(c), Number(c.req.header('content-length') ?? 1) || 1);
  const image = await c.req.arrayBuffer();
  const type = checkImage(contentType(c), image.byteLength);
  await useScan(c.env.DB, c.get('userId'), 'line');
  return c.json(await readHeading(c.env, image, type));
});

/** Finds the lines of music on a page. The body is the picture; ?w= and ?h= give its size in pixels. */
app.post('/scan/page', signedIn, async (c) => {
  scanningReady(c.env);
  const width = Number(c.req.query('w'));
  const height = Number(c.req.query('h'));
  if (!(width >= 50 && height >= 50 && width <= 5000 && height <= 5000)) throw badRequest('Say how big the picture is (w and h, in pixels).');
  checkImage(contentType(c), Number(c.req.header('content-length') ?? 1) || 1);
  const image = await c.req.arrayBuffer();
  const type = checkImage(contentType(c), image.byteLength);
  await useScan(c.env.DB, c.get('userId'), 'page');
  return c.json(await readPage(c.env, image, type, Math.round(width), Math.round(height)));
});

/**
 * How a page's rows make lines of music, judged by Claude: the body is JSON, `image` (the page with the app's
 * rows boxed and numbered, a base64 JPEG) and `rows` (each row's top and bottom in that picture, and what the
 * app read in it). Answers `{ lines }`, or `{ lines: null }` when Claude's answer can't be used.
 */
app.post('/scan/layout', signedIn, async (c) => {
  scanningReady(c.env);
  const body = await c.req.json<{ image?: unknown; rows?: unknown }>().catch(() => ({}) as { image?: unknown; rows?: unknown });
  const rows = Array.isArray(body.rows) ? body.rows : [];
  if (!rows.length || rows.length > 200) throw badRequest('Send the page’s rows.');
  const clean = rows.map((r) => ({ top: Number(r?.top) || 0, bottom: Number(r?.bottom) || 0, text: String(r?.text ?? '').slice(0, 300) }));
  if (typeof body.image !== 'string' || !body.image) throw badRequest('Send the page’s picture.');
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(body.image), (ch) => ch.charCodeAt(0));
  } catch {
    throw badRequest('Send the page’s picture as base64.');
  }
  const type = checkImage('image/jpeg', bytes.byteLength);
  await useScan(c.env.DB, c.get('userId'), 'page');
  return c.json({ lines: await readLayout(c.env, bytes.buffer as ArrayBuffer, type, clean) });
});

/** Reads one line of music. The body is the picture; ?parts=S,A,T,B, and ?time= and ?key= when known. */
app.post('/scan/line', signedIn, async (c) => {
  scanningReady(c.env);
  const parts = lineParts(c);
  const opts = timeAndKey(c);
  checkImage(contentType(c), Number(c.req.header('content-length') ?? 1) || 1);
  const image = await c.req.arrayBuffer();
  const type = checkImage(contentType(c), image.byteLength);
  await useScan(c.env.DB, c.get('userId'), 'line');
  return c.json(await readLine(c.env, image, type, { parts, ...opts }));
});

/**
 * A line's words, each part's, given its notes as read (?notes=), with the line's picture as the body (Opus).
 * With ?marks=1, its rows of notes come back too, with the marks and slurs printed with them.
 */
app.post('/scan/line-words', signedIn, async (c) => {
  scanningReady(c.env);
  const parts = lineParts(c);
  const notes = (c.req.query('notes') ?? '').slice(0, 4000);
  if (!notes.trim()) throw badRequest('Send the line’s notes.');
  checkImage(contentType(c), Number(c.req.header('content-length') ?? 1) || 1);
  const image = await c.req.arrayBuffer();
  const type = checkImage(contentType(c), image.byteLength);
  await useScan(c.env.DB, c.get('userId'), 'line');
  return c.json(await readLineWords(c.env, image, type, { parts, notes, marks: c.req.query('marks') === '1' }));
});

/**
 * The marks and slurs printed with a line that reads right already (?notes=, its rows), with the line's picture
 * as the body: Cloudflare's reader, or Claude's cheap model with ?by=claude. Counted as a line.
 */
app.post('/scan/marks', signedIn, async (c) => {
  const by = c.req.query('by') === 'claude' ? 'claude' : 'cloudflare';
  if (by === 'claude') scanningReady(c.env);
  else cloudflareReady(c.env);
  const parts = lineParts(c);
  const notes = (c.req.query('notes') ?? '').slice(0, 4000);
  if (!notes.trim()) throw badRequest('Send the line’s notes.');
  checkImage(contentType(c), Number(c.req.header('content-length') ?? 1) || 1);
  const image = await c.req.arrayBuffer();
  const type = checkImage(contentType(c), image.byteLength);
  await useScan(c.env.DB, c.get('userId'), 'line');
  return c.json(await readMarks(c.env, image, type, { parts, notes, by }));
});

/** Checks a line SolfaScores' own model read (?draft=, the reading as text), with the line's picture as the body. */
app.post('/scan/check', signedIn, async (c) => {
  scanningReady(c.env);
  const parts = lineParts(c);
  const draft = (c.req.query('draft') ?? '').slice(0, 4000);
  if (!draft.trim()) throw badRequest('Send the reading to check.');
  const opts = timeAndKey(c);
  checkImage(contentType(c), Number(c.req.header('content-length') ?? 1) || 1);
  const image = await c.req.arrayBuffer();
  const type = checkImage(contentType(c), image.byteLength);
  await useScan(c.env.DB, c.get('userId'), 'line');
  return c.json(await checkLine(c.env, image, type, { parts, draft, ...opts }));
});

/** Count a play-through (the player calls this at the end of a song). */
/** One play-through, counted on `day` (the phone's date, "2026-11-11") for the week and streak on Me. */
app.post('/songs/:id/plays', signedIn, async (c) => c.json(await recordPlay(c.env.DB, c.get('userId'), c.req.param('id'), text(await body(c), 'day'))));

/** "I know my part", on or off. */
app.put('/songs/:id/knows', signedIn, async (c) => {
  const knows = flag(await body(c), 'knows');
  if (knows === undefined) throw badRequest('Say whether you know your part.');
  await setKnowsPart(c.env.DB, c.get('userId'), c.req.param('id'), knows);
  return c.json({ ok: true });
});

app.use('/me', signedIn);
app.use('/me/*', signedIn);
app.use('/groups', signedIn);
app.use('/groups/*', signedIn);
app.use('/events/*', signedIn);
app.use('/notices/*', signedIn);
app.use('/admin/*', signedIn);
// Group codes can't be guessed by trying one after another.
app.use('/groups/join', joinLimit);
app.use('/groups/preview/*', joinLimit);

app.get('/me', async (c) => {
  const me = c.get('userId');
  const admin = c.get('admin');
  // The profile's admin flag follows ADMIN_EMAILS, for the song rules; the app opens with this, so it's kept up here.
  await syncAdmin(c.env.DB, me, admin);
  return c.json({
    profile: await getProfile(c.env.DB, me, me),
    groups: await myGroups(c.env.DB, me),
    admin: admin ? { waiting: await waitingCount(c.env.DB), feedback: await openFeedback(c.env.DB) } : null,
  });
});

/* ---------- The admin page (src/domain/admin.ts) ---------- */

const adminOnly = createMiddleware<App>(async (c, next) => {
  if (!c.get('admin')) throw new AppError(403, 'Only an admin can do that.');
  await syncAdmin(c.env.DB, c.get('userId'), true);
  await next();
});
app.get('/admin/songs', adminOnly, async (c) => c.json(await adminQueue(c.env.DB, c.get('userId'))));
app.post('/admin/songs/:id/approve', adminOnly, async (c) => {
  // From Check the whole sheet: every line, the verses and the accompaniment checked at once first, each line's text as
  // the page drew it ({ whole: [{ line, text }] }; src/domain/line-checks.ts `checkWhole`).
  const whole = (await body(c)).whole;
  if (whole !== undefined) await checkWhole(c.env.DB, c.get('userId'), c.req.param('id'), wholeLines(whole));
  await approveSong(c.env.DB, c.get('userId'), c.req.param('id'));
  // Live without a cover: one made by AI, after the answer has gone (src/auto-covers.ts).
  if (c.env.AUTO_COVERS === 'on') c.executionCtx.waitUntil(autoCoverSong(c.env, c.req.param('id')).catch((e) => console.error('auto covers:', e)));
  return c.json({ ok: true });
});
/**
 * A scanned song's line picture (a JPEG, PNG or WebP of one line of the sheet), put as the song is saved: whoever can
 * edit it, while it isn't live. ?width=&height= its size, &kind= hand, typed or staff (src/domain/line-checks.ts).
 */
const LINE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_LINE_BYTES = 3 * 1024 * 1024;
app.put('/songs/:id/lines/:line', signedIn, async (c) => {
  const songId = c.req.param('id');
  const line = Number(c.req.param('line'));
  if (!Number.isInteger(line) || line < 1 || line > 500) throw badRequest('Which line?');
  const type = (c.req.header('content-type') ?? '').split(';')[0].trim();
  const ext = LINE_TYPES[type];
  if (!ext) throw badRequest('A line’s picture must be a JPEG, PNG or WebP.');
  const width = Math.round(Number(c.req.query('width')));
  const height = Math.round(Number(c.req.query('height')));
  if (!(width > 0 && height > 0 && width <= 20000 && height <= 20000)) throw badRequest('Give the picture’s width and height.');
  const kind = c.req.query('kind') ?? null;
  if (kind !== null && !(LINE_KINDS as readonly string[]).includes(kind)) throw badRequest('Unknown kind of sheet.');
  const song = await getSong(c.env.DB, songId, c.get('userId'));
  if (!(await canEditSong(c.env.DB, c.get('userId'), song, c.get('admin')))) throw forbidden('Only whoever can edit this song can put its lines’ pictures.');
  const image = await c.req.arrayBuffer();
  if (!image.byteLength || image.byteLength > MAX_LINE_BYTES) throw badRequest('That picture is too big (3 MB at most).');
  const key = `lines/${songId}/${line}-${newId()}.${ext}`;
  await c.env.SHEETS.put(key, image, { httpMetadata: { contentType: type } });
  const old = await putLineSheet(c.env.DB, songId, line, key, { width, height }, kind as LineKind | null).catch(async (e: unknown) => {
    await c.env.SHEETS.delete(key);
    throw e;
  });
  if (old) await c.env.SHEETS.delete(old);
  return c.json({ ok: true, key });
});

/** The pictures of a song's original sheet, line by line (For the pianist), for whoever can see the song. */
app.get('/songs/:id/lines', async (c) => {
  await getSong(c.env.DB, c.req.param('id'), await viewer(c));
  const { lines } = await sheetCheck(c.env.DB, c.req.param('id'));
  return c.json(lines.map(({ line, key, width, height }) => ({ line, key, width, height })));
});

/** A song's accompaniment (src/domain/accompaniment.ts): heard by whoever can see the song. */
app.get('/songs/:id/accompaniment', async (c) => c.json(await getAccompaniment(c.env.DB, await viewer(c), c.req.param('id'))));
app.put('/songs/:id/accompaniment', signedIn, async (c) => {
  await putAccompaniment(c.env.DB, c.get('userId'), c.req.param('id'), await body(c), c.get('admin'));
  return c.json({ ok: true });
});
app.delete('/songs/:id/accompaniment', signedIn, async (c) => {
  await removeAccompaniment(c.env.DB, c.get('userId'), c.req.param('id'), c.get('admin'));
  return c.json({ ok: true });
});

/** Checking a song line by line against its original sheet before it goes live (src/domain/line-checks.ts). */
app.get('/admin/songs/:id/lines', adminOnly, async (c) => c.json(await sheetCheck(c.env.DB, c.req.param('id'))));
const lineNumber = (raw: string) => {
  // 0: the verses after the first (VERSES in src/domain/line-checks.ts).
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw badRequest('Which line?');
  return n;
};
app.post('/admin/songs/:id/lines/:line/check', adminOnly, async (c) => {
  const lineText = text(await body(c), 'text');
  if (!lineText) throw badRequest('Which line’s text was checked?');
  await checkSheetLine(c.env.DB, c.get('userId'), c.req.param('id'), lineNumber(c.req.param('line')), lineText);
  return c.json({ ok: true });
});
app.delete('/admin/songs/:id/lines/:line/check', adminOnly, async (c) => {
  await uncheckLine(c.env.DB, c.req.param('id'), lineNumber(c.req.param('line')));
  return c.json({ ok: true });
});
/** An admin's "Sounds right" on a song's accompaniment, or taken back. */
app.post('/admin/songs/:id/accompaniment/check', adminOnly, async (c) => {
  await checkAccompaniment(c.env.DB, c.get('userId'), c.req.param('id'), true);
  return c.json({ ok: true });
});
app.delete('/admin/songs/:id/accompaniment/check', adminOnly, async (c) => {
  await checkAccompaniment(c.env.DB, c.get('userId'), c.req.param('id'), false);
  return c.json({ ok: true });
});
/**
 * Sung with its words (src/domain/singing.ts): ask for it to be sung (again, with a note on what to do better), put
 * the recording waiting live, and the queue.
 */
app.post('/admin/songs/:id/singing', adminOnly, async (c) => {
  await askToSing(c.env.DB, c.get('userId'), c.req.param('id'), text(await body(c), 'note') ?? null);
  c.executionCtx.waitUntil(tidySinging(c.env, c.req.param('id')).catch((e: unknown) => console.error('singing files:', e)));
  return c.json({ ok: true });
});
app.post('/admin/songs/:id/singing/approve', adminOnly, async (c) => {
  await approveSinging(c.env.DB, c.get('userId'), c.req.param('id'));
  c.executionCtx.waitUntil(tidySinging(c.env, c.req.param('id')).catch((e: unknown) => console.error('singing files:', e)));
  return c.json({ ok: true });
});
app.get('/admin/singing', adminOnly, async (c) => c.json(await singingQueue(c.env.DB)));

/* ---------- The Mac that sings (abu-app/scripts/sounds/solfa/singer.py), with SINGER_TOKEN ---------- */

/** The same, in a time that doesn't depend on where they differ. */
function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const singerOnly = createMiddleware<App>(async (c, next) => {
  const token = c.env.SINGER_TOKEN;
  const given = (c.req.header('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token || token.length < 32 || !sameSecret(given, token)) throw new AppError(403, 'Only SolfaScores’ singer can do that.');
  await next();
});
/** The next song to sing (204: none). */
app.get('/singer/next', singerOnly, async (c) => {
  const job = await nextJob(c.env.DB);
  return job ? c.json(job) : c.body(null, 204);
});
/** A part's recording (AAC in an .m4a), for the job being sung. */
app.put('/singer/:song/:job/:part', singerOnly, async (c) => {
  const { song, job, part } = c.req.param();
  if (!/^[A-Za-z0-9]{1,12}$/.test(part)) throw badRequest('Which part is it?');
  if (!(await isSinging(c.env.DB, song, job))) throw new AppError(409, 'That job isn’t being sung now.');
  const audio = await c.req.arrayBuffer();
  if (!audio.byteLength || audio.byteLength > 40 * 1024 * 1024) throw badRequest('A part’s recording is up to 40 MB.');
  const key = `singing/${song}/${job}/${part}.m4a`;
  await c.env.SHEETS.put(key, audio, { httpMetadata: { contentType: 'audio/mp4' } });
  return c.json({ key, bytes: audio.byteLength });
});
/** Sung: waiting for an admin (or, if the music changed meanwhile, back in the queue). */
app.post('/singer/:song/:job/done', singerOnly, async (c) => {
  const b = await body(c);
  const parts = Array.isArray(b.parts) ? (b.parts as Record<string, unknown>[]) : [];
  const sung = {
    tempo: typeof b.tempo === 'number' ? b.tempo : 0,
    lead_in: typeof b.lead_in === 'number' ? b.lead_in : 0,
    parts: parts.map((p): SungPart => ({ part: String(p.part ?? ''), key: String(p.key ?? ''), seconds: Number(p.seconds) || 0, bytes: Number(p.bytes) || 0 })),
  };
  if (!(sung.tempo >= 20 && sung.tempo <= 300) || !(sung.lead_in >= 0 && sung.lead_in < 5)) throw badRequest('At what tempo was it sung?');
  const r = await jobSung(c.env.DB, c.req.param('song'), c.req.param('job'), sung);
  c.executionCtx.waitUntil(tidySinging(c.env, c.req.param('song')).catch((e: unknown) => console.error('singing files:', e)));
  return c.json(r);
});
/** It couldn't be sung, and why (for the admin). */
app.post('/singer/:song/:job/failed', singerOnly, async (c) => {
  await jobFailed(c.env.DB, c.req.param('song'), c.req.param('job'), text(await body(c), 'note') ?? '');
  c.executionCtx.waitUntil(tidySinging(c.env, c.req.param('song')).catch((e: unknown) => console.error('singing files:', e)));
  return c.json({ ok: true });
});

app.post('/admin/songs/:id/decline', adminOnly, async (c) => {
  const note = (await body(c)).note;
  await declineSong(c.env.DB, c.get('userId'), c.req.param('id'), typeof note === 'string' ? note : null);
  return c.json({ ok: true });
});

app.patch('/me', async (c) => {
  const b = await body(c);
  return c.json(await updateProfile(c.env.DB, c.get('userId'), { display_name: text(b, 'display_name') }));
});

/*
 * Profile pictures (owner's request, 21 November 2026), in the AVATARS bucket: the app sends a small square JPEG
 * (it shrinks the photo first), each picture under a key of its own, so it can be kept by phones for good.
 */
const AVATAR_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

app.put('/me/avatar', async (c) => {
  const me = c.get('userId');
  const type = (c.req.header('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const ext = AVATAR_TYPES[type];
  if (!ext) throw badRequest('Choose a photo (JPEG, PNG or WebP).');
  if (Number(c.req.header('content-length') ?? 0) > MAX_AVATAR_BYTES) throw badRequest('That photo is over 5 MB. Try a smaller one.');
  const file = await c.req.arrayBuffer();
  if (!file.byteLength) throw badRequest('That photo is empty.');
  if (file.byteLength > MAX_AVATAR_BYTES) throw badRequest('That photo is over 5 MB. Try a smaller one.');
  const key = `avatars/${me}/${newId()}.${ext}`;
  await c.env.AVATARS.put(key, file, { httpMetadata: { contentType: type } });
  const old = await setAvatar(c.env.DB, me, key);
  if (old) await c.env.AVATARS.delete(old);
  return c.json(await getProfile(c.env.DB, me, me));
});

/** Deleting your own account, with your password (src/domain/account.ts); its files go after the answer. */
app.post('/me/delete', limited((env) => env.AUTH_LIMIT, byPerson), async (c) => {
  const password = text(await body(c), 'password');
  if (!password) throw badRequest('Enter your password to delete your account.');
  const files = await deleteAccount(c.env.DB, c.get('userId'), password);
  c.executionCtx.waitUntil(
    Promise.all([
      ...files.avatars.map((k) => c.env.AVATARS.delete(k)),
      ...files.sheets.map((k) => c.env.SHEETS.delete(k)),
      ...files.covers.map((k) => c.env.COVERS.delete(k)),
    ]).catch((e: unknown) => console.error('account files:', e)),
  );
  return c.json({ ok: true });
});

app.delete('/me/avatar', async (c) => {
  const me = c.get('userId');
  const old = await setAvatar(c.env.DB, me, null);
  if (old) await c.env.AVATARS.delete(old);
  return c.json(await getProfile(c.env.DB, me, me));
});

app.post('/groups', async (c) => {
  const b = await body(c);
  const group = await createGroup(c.env.DB, c.get('userId'), {
    name: text(b, 'name') ?? '',
    type: (text(b, 'type') ?? '') as Exclude<GroupType, 'personal'>,
    church: text(b, 'church'),
    town: text(b, 'town'),
    part: part(b),
  });
  return c.json(group, 201);
});

app.get('/groups/preview/:code', async (c) => c.json(await groupPreview(c.env.DB, c.req.param('code'))));

app.post('/groups/join', async (c) => {
  const b = await body(c);
  const code = text(b, 'code');
  if (!code?.trim()) throw badRequest('Enter the group’s code.');
  return c.json(await joinGroup(c.env.DB, c.get('userId'), code, part(b)));
});

app.get('/groups/:id', async (c) => c.json(await getGroup(c.env.DB, c.get('userId'), c.req.param('id'))));

/** A new invite code (leaders): the old one stops working, for a code shared too widely. */
app.post('/groups/:id/invite-code', async (c) => c.json(await newGroupCode(c.env.DB, c.get('userId'), c.req.param('id'))));

app.patch('/groups/:id', async (c) => {
  const b = await body(c);
  const patch: GroupSettings = {
    name: text(b, 'name'),
    church: text(b, 'church'),
    town: text(b, 'town'),
    leader_title: text(b, 'leader_title'),
    requires_approval: flag(b, 'requires_approval'),
    self_check_in: flag(b, 'self_check_in'),
    part_leaders_edit_orders: flag(b, 'part_leaders_edit_orders'),
    sections: Array.isArray(b.sections) ? b.sections.filter((s): s is string => typeof s === 'string') : undefined,
  };
  return c.json(await updateGroup(c.env.DB, c.get('userId'), c.req.param('id'), patch));
});

app.get('/groups/:id/members', async (c) => c.json(await listMembers(c.env.DB, c.get('userId'), c.req.param('id'))));

app.post('/groups/:id/members/:userId/approve', async (c) => {
  await approveMember(c.env.DB, c.get('userId'), c.req.param('id'), c.req.param('userId'));
  return c.json({ ok: true });
});

/** Change a member's role (leaders) or part (yourself, or leaders for anyone). */
app.patch('/groups/:id/members/:userId', async (c) => {
  const b = await body(c);
  const [me, groupId, userId] = [c.get('userId'), c.req.param('id'), c.req.param('userId')];
  const role = text(b, 'role');
  if (role !== undefined) {
    if (!['leader', 'part_leader', 'member'].includes(role)) throw badRequest('Choose leader, part leader or member.');
    await setRole(c.env.DB, me, groupId, userId, role as Role);
  }
  if ('part' in b) await setPart(c.env.DB, me, groupId, userId, part(b));
  return c.json({ ok: true });
});

/** Leave the group (your own id) or, for leaders, remove someone. */
app.delete('/groups/:id/members/:userId', async (c) => {
  const [me, groupId, userId] = [c.get('userId'), c.req.param('id'), c.req.param('userId')];
  if (userId === me) await leaveGroup(c.env.DB, me, groupId);
  else await removeMember(c.env.DB, me, groupId, userId);
  return c.json({ ok: true });
});

app.get('/me/practice', async (c) => c.json(await myPractice(c.env.DB, c.get('userId'))));
/** Your week, streak and songs you know; `today` is the phone's date. */
app.get('/me/practice/summary', async (c) => c.json(await practiceSummary(c.env.DB, c.get('userId'), c.req.query('today'))));

/** "Our repertoire" (or "My songs" in your own space). */
app.get('/groups/:id/repertoire', async (c) => c.json(await listRepertoire(c.env.DB, c.get('userId'), c.req.param('id'))));
app.post('/groups/:id/repertoire', async (c) => {
  const songId = text(await body(c), 'song_id');
  if (!songId) throw badRequest('Choose a song.');
  await addToRepertoire(c.env.DB, c.get('userId'), c.req.param('id'), songId);
  return c.json({ ok: true });
});
app.delete('/groups/:id/repertoire/:songId', async (c) => {
  await removeFromRepertoire(c.env.DB, c.get('userId'), c.req.param('id'), c.req.param('songId'));
  return c.json({ ok: true });
});

/* ---------- Schedule: services, rehearsals, concerts and their song orders ---------- */

const kind = (b: Record<string, unknown>): EventKind | undefined => text(b, 'kind') as EventKind | undefined;

app.get('/groups/:id/events', async (c) =>
  c.json(await listEvents(c.env.DB, c.get('userId'), c.req.param('id'), { from: c.req.query('from'), to: c.req.query('to') })),
);

app.post('/groups/:id/events', async (c) => {
  const b = await body(c);
  const event = await createEvent(c.env.DB, c.get('userId'), c.req.param('id'), {
    kind: kind(b) ?? ('' as EventKind),
    title: text(b, 'title') ?? '',
    startsAt: text(b, 'starts_at') ?? '',
    venue: text(b, 'venue'),
    note: text(b, 'note'),
    repeatWeeks: typeof b.repeat_weeks === 'number' ? b.repeat_weeks : 0,
    alsoAt: Array.isArray(b.also_at) ? b.also_at.filter((t): t is string => typeof t === 'string') : undefined,
  });
  return c.json(event, 201);
});

/** When each song was last sung, for "last sung 3 weeks ago" while planning. */
app.get('/groups/:id/song-history', async (c) => c.json(await songHistory(c.env.DB, c.get('userId'), c.req.param('id'))));

app.get('/events/:id', async (c) => c.json(await eventDetails(c.env.DB, c.get('userId'), c.req.param('id'))));

app.patch('/events/:id', async (c) => {
  const b = await body(c);
  return c.json(
    await updateEvent(c.env.DB, c.get('userId'), c.req.param('id'), {
      kind: kind(b),
      title: text(b, 'title'),
      startsAt: text(b, 'starts_at'),
      venue: text(b, 'venue'),
      note: text(b, 'note'),
    }),
  );
});

app.delete('/events/:id', async (c) => {
  await deleteEvent(c.env.DB, c.get('userId'), c.req.param('id'));
  return c.json({ ok: true });
});

app.post('/events/:id/items', async (c) => {
  const b = await body(c);
  const songId = text(b, 'song_id');
  if (!songId) throw badRequest('Choose a song.');
  return c.json(await addToOrder(c.env.DB, c.get('userId'), c.req.param('id'), { songId, section: text(b, 'section') }), 201);
});

app.delete('/events/:id/items/:itemId', async (c) => {
  await removeFromOrder(c.env.DB, c.get('userId'), c.req.param('itemId'));
  return c.json({ ok: true });
});

/** The whole order, top to bottom, each song with its section. */
app.put('/events/:id/order', async (c) => {
  const b = await body(c);
  const items = Array.isArray(b.items)
    ? b.items
        .filter((i): i is Record<string, unknown> => !!i && typeof i === 'object')
        .map((i) => ({ id: String(i.id ?? ''), section: typeof i.section === 'string' ? i.section : '' }))
    : null;
  if (!items) throw badRequest('Send the order as a list.');
  return c.json(await setOrder(c.env.DB, c.get('userId'), c.req.param('id'), items));
});

app.post('/events/:id/copy-order', async (c) => {
  const from = text(await body(c), 'from_event_id');
  if (!from) throw badRequest('Choose which service to copy from.');
  return c.json(await copyOrder(c.env.DB, c.get('userId'), c.req.param('id'), from));
});

app.put('/events/:id/reply', async (c) => {
  const input = await body(c);
  const status = text(input, 'status') as Reply | undefined;
  // Why you can't come: text, null to take it away, or left out to keep it.
  const reason = 'reason' in input ? (typeof input.reason === 'string' ? input.reason : null) : undefined;
  await reply(c.env.DB, c.get('userId'), c.req.param('id'), status ?? ('' as Reply), reason);
  return c.json({ ok: true });
});

app.get('/events/:id/replies', async (c) => c.json(await listReplies(c.env.DB, c.get('userId'), c.req.param('id'))));

/** How ready each part is: totals only, for leaders and part leaders. */
app.get('/events/:id/readiness', async (c) => c.json(await partReadiness(c.env.DB, c.get('userId'), c.req.param('id'))));

/* ---------- Attendance ---------- */

/** The register for one service or rehearsal: everyone, their reply and mark (leaders and part leaders). */
app.get('/events/:id/attendance', async (c) => c.json(await attendanceSheet(c.env.DB, c.get('userId'), c.req.param('id'))));

/** Mark one person present, absent or excused. */
app.put('/events/:id/attendance/:userId', async (c) => {
  const status = text(await body(c), 'status') as AttendanceStatus | undefined;
  await markAttendance(c.env.DB, c.get('userId'), c.req.param('id'), c.req.param('userId'), status ?? ('' as AttendanceStatus));
  return c.json({ ok: true });
});

/** Mark everyone not marked yet as present or absent; "Can't come" replies become excused. */
app.post('/events/:id/attendance/rest', async (c) => {
  const status = text(await body(c), 'status') as 'present' | 'absent' | undefined;
  return c.json({ marked: await markRest(c.env.DB, c.get('userId'), c.req.param('id'), status ?? ('' as 'present')) });
});

/** The 4-digit code to show at the rehearsal (leaders and part leaders). */
app.get('/events/:id/check-in-code', async (c) => c.json({ code: await checkInCode(c.env.DB, c.get('userId'), c.req.param('id')) }));

/** Check yourself in with the code: "present", "wrong_code" or "locked" (after five wrong codes). */
app.post('/events/:id/check-in', async (c) => {
  const code = text(await body(c), 'code') ?? '';
  return c.json({ result: await checkIn(c.env.DB, c.get('userId'), c.req.param('id'), code) });
});

/** Your own attendance in a group, seen only by you. */
app.get('/groups/:id/my-attendance', async (c) => c.json(await myAttendance(c.env.DB, c.get('userId'), c.req.param('id'))));

/** Rates and the register by member, part and month (leaders and part leaders). */
const reportRange = (c: { req: { query: (k: string) => string | undefined } }) => ({
  from: c.req.query('from'),
  to: c.req.query('to'),
  tz: c.req.query('tz') === undefined ? undefined : Number(c.req.query('tz')),
});

app.get('/groups/:id/attendance', async (c) => c.json(await attendanceReport(c.env.DB, c.get('userId'), c.req.param('id'), reportRange(c))));

/** The same register as a spreadsheet to download. */
app.get('/groups/:id/attendance.csv', async (c) => {
  const report = await attendanceReport(c.env.DB, c.get('userId'), c.req.param('id'), reportRange(c));
  const name = `abu-attendance-${report.from.slice(0, 10)}-to-${report.to.slice(0, 10)}.csv`;
  // The byte order mark makes Excel read names like "Ọkafor" correctly.
  return c.body(`\uFEFF${reportCsv(report)}`, 200, {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': `attachment; filename="${name}"`,
    'cache-control': 'private, no-store',
  });
});

/* ---------- The leader's To do ---------- */

/** What needs doing now, most urgent first (leaders; part leaders for their part). */
app.get('/groups/:id/todo', async (c) => c.json(await leaderTodo(c.env.DB, c.get('userId'), c.req.param('id'))));

/* ---------- Notices ---------- */

/** Pinned first, then newest. Everyone in the group reads them all; Home picks yours. */
app.get('/groups/:id/notices', async (c) => c.json(await listNotices(c.env.DB, c.get('userId'), c.req.param('id'))));

/** Leaders and part leaders post, to everyone or to one part (`part`). */
app.post('/groups/:id/notices', async (c) => {
  const b = await body(c);
  const me = c.get('userId');
  const groupId = c.req.param('id');
  const notice = await postNotice(c.env.DB, me, groupId, text(b, 'body') ?? '', part(b));
  // Its readers told (under the bell, and a notification): the group, or the part it's for.
  c.executionCtx.waitUntil(
    (async () => {
      const g = await c.env.DB.prepare('select name from groups where id = ?').bind(groupId).first<{ name: string }>();
      const { results } = await c.env.DB
        .prepare(`select user_id from memberships where group_id = ? and status = 'active' and user_id <> ? and (? is null or part = ?)`)
        .bind(groupId, me, notice.part, notice.part)
        .all<{ user_id: string }>();
      await alertPeople(
        c.env,
        results.map((r) => r.user_id),
        { title: `${notice.author_name ?? 'A leader'} · ${g?.name ?? 'your group'}`, body: notice.body.replace(/\s+/g, ' ').slice(0, 160), url: '/group', kind: 'notice' },
      );
    })().catch((e: unknown) => console.error('alerts:', e)),
  );
  return c.json(notice, 201);
});

/** Leaders pin or unpin. */
app.put('/notices/:id/pin', async (c) => {
  await pinNotice(c.env.DB, c.get('userId'), c.req.param('id'), flag(await body(c), 'pinned') ?? true);
  return c.json({ ok: true });
});

/** Whoever posted it, or a leader. */
app.delete('/notices/:id', async (c) => {
  await deleteNotice(c.env.DB, c.get('userId'), c.req.param('id'));
  return c.json({ ok: true });
});

/* ---------- Chats (src/domain/chats.ts; live connection src/live.ts; notifications src/push.ts) ---------- */

app.use('/chats', signedIn);
app.use('/chats/*', signedIn);
app.use('/messages/*', signedIn);
app.use('/chat-media/*', signedIn);
app.use('/live', signedIn);
app.use('/push/*', signedIn);

/** A group's live room (one Durable Object a group). */
const room = (env: Env, groupId: string) => (env.LIVE as DurableObjectNamespace<ChatRoom>).get(env.LIVE.idFromName(groupId));
/** Tells a chat's people's open apps, after the answer has gone; those not in the app are notified of a new message. */
function tell(c: { env: Env; executionCtx: { waitUntil(p: Promise<unknown>): void } }, groupId: string, people: string[], event: unknown, notify: string[] = []) {
  c.executionCtx.waitUntil(room(c.env, groupId).publish(people, event, notify).catch((e: unknown) => console.error('live:', e)));
}

app.get('/chats', async (c) => {
  const group = c.req.query('group');
  if (!group) throw badRequest('Which group?');
  return c.json(await listChats(c.env.DB, c.get('userId'), group));
});
app.get('/chats/unread', async (c) => c.json({ total: await unreadTotal(c.env.DB, c.get('userId')) }));
/** For the service worker, as a notification arrives: what's newest and unread. */
app.get('/chats/latest-unread', async (c) => c.json(await latestUnread(c.env.DB, c.get('userId'))));
/** The bell at the top of Home: your alerts of the last 30 days, and seeing them. */
app.use('/alerts', signedIn);
app.use('/alerts/*', signedIn);
app.get('/alerts', async (c) => c.json(await listAlerts(c.env.DB, c.get('userId'))));
app.post('/alerts/read', async (c) => {
  await markAlertsRead(c.env.DB, c.get('userId'));
  return c.json({ ok: true });
});
/** For the service worker, as a notification arrives: the last few minutes' alerts (src/alerts.ts) and the newest message. */
app.get('/push/latest', async (c) => c.json({ alerts: await recentAlerts(c.env.DB, c.get('userId')), chat: await latestUnread(c.env.DB, c.get('userId')) }));
app.get('/chats/:id', async (c) => c.json(await chatDetails(c.env.DB, c.get('userId'), c.req.param('id'))));
app.get('/chats/:id/messages', async (c) =>
  c.json(await listMessages(c.env.DB, c.get('userId'), c.req.param('id'), { before: c.req.query('before') || undefined, after: c.req.query('after') || undefined })),
);
app.post('/chats/:id/messages', async (c) => {
  const me = c.get('userId');
  const b = await body(c);
  const num = (k: string) => (typeof b[k] === 'number' ? (b[k] as number) : undefined);
  // A recording or photo: one this person sent up (to this chat: sendMessage checks its key), of the type it was sent as.
  const mediaKey = text(b, 'media_key');
  let mediaType = text(b, 'media_type');
  if (mediaKey && text(b, 'kind') !== 'text') {
    const file = await c.env.CHAT_MEDIA.head(mediaKey);
    const by = file?.customMetadata?.by;
    if (!file || (by && by !== me)) throw badRequest('The recording or picture didn’t arrive. Try again.');
    mediaType = file.httpMetadata?.contentType ?? mediaType;
  }
  const { message, people, groupId, again } = await sendMessage(c.env.DB, me, c.req.param('id'), {
    kind: text(b, 'kind') as NewMessage['kind'],
    body: typeof b.body === 'string' ? b.body : undefined,
    media_key: mediaKey,
    media_type: mediaType,
    duration_ms: num('duration_ms'),
    width: num('width'),
    height: num('height'),
    song_id: text(b, 'song_id'),
    part: text(b, 'part'),
    reply_to: text(b, 'reply_to'),
    mentions: Array.isArray(b.mentions) ? (b.mentions as string[]) : undefined,
    client_id: text(b, 'client_id'),
  });
  // Sent before (a phone sending again what it wrote offline): the same message, told once already.
  if (again) return c.json(message, 200);
  tell(c, groupId, people, { type: 'message', chat_id: message.chat_id, message_id: message.id }, people.filter((p) => p !== me));
  return c.json(message, 201);
});
/** A voice message, a recording of someone singing, or a photo, before the message that sends it (CHAT_MEDIA_TYPES). */
const MAX_CHAT_MEDIA_BYTES = 12 * 1024 * 1024;
app.post('/chats/:id/media', async (c) => {
  const chatId = c.req.param('id');
  await openChat(c.env.DB, c.get('userId'), chatId);
  const type = (c.req.header('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const ext = CHAT_MEDIA_TYPES[type];
  if (!ext) throw badRequest('Send a recording or a photo (JPEG, PNG or WebP).');
  if (Number(c.req.header('content-length') ?? 0) > MAX_CHAT_MEDIA_BYTES) throw badRequest('That’s over 12 MB. Try a shorter recording or a smaller photo.');
  const file = await c.req.arrayBuffer();
  if (!file.byteLength) throw badRequest('That file is empty.');
  if (file.byteLength > MAX_CHAT_MEDIA_BYTES) throw badRequest('That’s over 12 MB. Try a shorter recording or a smaller photo.');
  const key = `${mediaPrefix(chatId)}${newId()}.${ext}`;
  // Who sent it up, so only they can send it in a message.
  await c.env.CHAT_MEDIA.put(key, file, { httpMetadata: { contentType: (c.req.header('content-type') ?? type).trim() }, customMetadata: { by: c.get('userId') } });
  return c.json({ key, type }, 201);
});
/** A chat's file, only to its members; in parts when asked (a phone's audio player asks for a range). */
app.get('/chat-media/:chat/:file', async (c) => {
  const chatId = c.req.param('chat');
  await openChat(c.env.DB, c.get('userId'), chatId);
  const key = `${mediaPrefix(chatId)}${c.req.param('file')}`;
  const range = c.req.header('range');
  const file = await c.env.CHAT_MEDIA.get(key, range ? { range: c.req.raw.headers } : {});
  if (!file) throw notFound('That file is gone.');
  const headers = new Headers({ 'content-type': file.httpMetadata?.contentType ?? 'application/octet-stream', 'cache-control': 'private, max-age=31536000, immutable', 'accept-ranges': 'bytes', etag: file.httpEtag });
  const part = 'range' in file ? (file.range as { offset?: number; length?: number } | undefined) : undefined;
  if (range && part && typeof part.offset === 'number' && typeof part.length === 'number') {
    headers.set('content-range', `bytes ${part.offset}-${part.offset + part.length - 1}/${file.size}`);
    headers.set('content-length', String(part.length));
    return new Response((file as R2ObjectBody).body, { status: 206, headers });
  }
  headers.set('content-length', String(file.size));
  return new Response((file as R2ObjectBody).body, { headers });
});
/* ---------- Feedback (src/domain/feedback.ts) ---------- */

app.use('/feedback', signedIn);
app.use('/feedback/*', signedIn);
app.use('/feedback-media/*', signedIn);
/** What a post or reply says, for a notification: its words, or what it holds. */
const gist = (body: string, voice: unknown, photos = 0) => (body ? body.slice(0, 200) : voice ? 'A voice note' : photos ? (photos > 1 ? `${photos} photos` : 'A photo') : '');
app.get('/feedback', async (c) => {
  const show = c.req.query('show');
  const shown: FeedbackShow = show === 'open' || show === 'done' || show === 'mine' ? show : 'all';
  return c.json(await listFeedback(c.env.DB, c.get('userId'), shown, c.req.query('before') || undefined, c.get('admin')));
});
app.post('/feedback', async (c) => {
  const me = c.get('userId');
  const b = await body(c);
  // Its files: ones this person sent up.
  for (const key of [b.voice_key, ...(Array.isArray(b.photos) ? (b.photos as { key?: unknown }[]).map((p) => p?.key) : [])]) {
    if (typeof key === 'string' && key && !(await c.env.CHAT_MEDIA.head(key))) throw badRequest('A recording or photo didn’t arrive. Try again.');
  }
  const post = await createFeedback(c.env.DB, me, b);
  // The admins told (the writer isn't).
  const admins = (await adminIds(c.env.DB)).filter((p) => p !== me);
  c.executionCtx.waitUntil(
    alertPeople(c.env, admins, { title: `Feedback from ${post.author?.name ?? 'someone'}`, body: gist(post.body, post.voice, post.photos.length), url: `/feedback?post=${post.id}` }).catch((e: unknown) =>
      console.error('alerts:', e),
    ),
  );
  return c.json(post, 201);
});
app.post('/feedback/media', async (c) => {
  const type = (c.req.header('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const ext = CHAT_MEDIA_TYPES[type];
  if (!ext) throw badRequest('Send a recording or a photo (JPEG, PNG or WebP).');
  if (Number(c.req.header('content-length') ?? 0) > MAX_CHAT_MEDIA_BYTES) throw badRequest('That’s over 12 MB. Try a shorter recording or a smaller photo.');
  const file = await c.req.arrayBuffer();
  if (!file.byteLength) throw badRequest('That file is empty.');
  if (file.byteLength > MAX_CHAT_MEDIA_BYTES) throw badRequest('That’s over 12 MB. Try a shorter recording or a smaller photo.');
  const key = `${feedbackPrefix(c.get('userId'))}${newId()}.${ext}`;
  await c.env.CHAT_MEDIA.put(key, file, { httpMetadata: { contentType: (c.req.header('content-type') ?? type).trim() }, customMetadata: { by: c.get('userId') } });
  return c.json({ key, type }, 201);
});
/** A post's recording or photo, only to whoever may read the post (its writer, the admins); in parts when asked. */
app.get('/feedback-media/:user/:file', async (c) => {
  const key = `feedback/${c.req.param('user')}/${c.req.param('file')}`;
  if (!(await mayHear(c.env.DB, c.get('userId'), key, c.get('admin')))) throw notFound('That file is gone.');
  const range = c.req.header('range');
  const file = await c.env.CHAT_MEDIA.get(key, range ? { range: c.req.raw.headers } : {});
  if (!file) throw notFound('That file is gone.');
  const headers = new Headers({ 'content-type': file.httpMetadata?.contentType ?? 'application/octet-stream', 'cache-control': 'private, max-age=31536000, immutable', 'accept-ranges': 'bytes', etag: file.httpEtag });
  const part = 'range' in file ? (file.range as { offset?: number; length?: number } | undefined) : undefined;
  if (range && part && typeof part.offset === 'number' && typeof part.length === 'number') {
    headers.set('content-range', `bytes ${part.offset}-${part.offset + part.length - 1}/${file.size}`);
    headers.set('content-length', String(part.length));
    return new Response((file as R2ObjectBody).body, { status: 206, headers });
  }
  headers.set('content-length', String(file.size));
  return new Response((file as R2ObjectBody).body, { headers });
});
app.post('/feedback/:id/replies', async (c) => {
  const me = c.get('userId');
  const b = await body(c);
  if (typeof b.voice_key === 'string' && b.voice_key && !(await c.env.CHAT_MEDIA.head(b.voice_key))) throw badRequest('The voice note didn’t arrive. Try again.');
  const { reply, post } = await replyToFeedback(c.env.DB, me, c.req.param('id'), b, c.get('admin'));
  // Its writer and the admins told (not whoever replied).
  const to = [...new Set([...(post.author ? [post.author.id] : []), ...(await adminIds(c.env.DB))])].filter((p) => p !== me);
  c.executionCtx.waitUntil(
    alertPeople(c.env, to, { title: `${reply.author?.name ?? 'Someone'} replied to feedback`, body: gist(reply.body, reply.voice), url: `/feedback?post=${post.id}` }).catch((e: unknown) => console.error('alerts:', e)),
  );
  return c.json(post, 201);
});
app.post('/feedback/:id/status', async (c) => {
  const b = await body(c);
  const post = await setFeedbackStatus(c.env.DB, c.get('userId'), c.req.param('id'), b.status, c.get('admin'));
  // Its writer told it's done.
  if (post.status === 'done' && post.author && post.author.id !== c.get('userId')) {
    tellWriter(c, post.author.id, { title: 'Your feedback is done', body: gist(post.body, post.voice, post.photos.length) || 'Thank you for it.', url: `/feedback?post=${post.id}` });
  }
  return c.json(post);
});
app.delete('/feedback/:id', async (c) => {
  const keys = await deleteFeedback(c.env.DB, c.get('userId'), c.req.param('id'), c.get('admin'));
  if (keys.length) c.executionCtx.waitUntil(c.env.CHAT_MEDIA.delete(keys).catch(() => {}));
  return c.json({ ok: true });
});
app.delete('/feedback/replies/:id', async (c) => {
  const key = await deleteFeedbackReply(c.env.DB, c.get('userId'), c.req.param('id'), c.get('admin'));
  if (key) c.executionCtx.waitUntil(c.env.CHAT_MEDIA.delete(key).catch(() => {}));
  return c.json({ ok: true });
});

app.post('/chats/:id/read', async (c) => {
  await markRead(c.env.DB, c.get('userId'), c.req.param('id'));
  return c.json({ ok: true });
});
/** The group chat for leaders only, or for everyone again. */
app.patch('/chats/:id', async (c) => {
  const on = (await body(c)).leaders_only;
  if (typeof on !== 'boolean') throw badRequest('Say whether only leaders post.');
  const { people, groupId } = await setLeadersOnly(c.env.DB, c.get('userId'), c.req.param('id'), on);
  tell(c, groupId, people, { type: 'chat', chat_id: c.req.param('id') });
  return c.json({ ok: true });
});
app.get('/messages/:id', async (c) => c.json(await getMessage(c.env.DB, c.get('userId'), c.req.param('id'))));
/** Your own message's words, edited (and who it mentions: those newly mentioned are told). */
app.patch('/messages/:id', async (c) => {
  const b = await body(c);
  const { message, people, groupId, mentioned } = await editMessage(c.env.DB, c.get('userId'), c.req.param('id'), { body: b.body, mentions: b.mentions });
  tell(c, groupId, people, { type: 'edited', chat_id: message.chat_id, message_id: message.id }, mentioned);
  return c.json(message);
});
app.put('/messages/:id/reaction', async (c) => {
  const emoji = (await body(c)).emoji;
  const { chatId, people, groupId } = await react(c.env.DB, c.get('userId'), c.req.param('id'), typeof emoji === 'string' ? emoji : null);
  tell(c, groupId, people, { type: 'reaction', chat_id: chatId, message_id: c.req.param('id') });
  return c.json(await getMessage(c.env.DB, c.get('userId'), c.req.param('id')));
});
app.delete('/messages/:id', async (c) => {
  const { chatId, media_key, people, groupId } = await deleteMessage(c.env.DB, c.get('userId'), c.req.param('id'));
  if (media_key) c.executionCtx.waitUntil(c.env.CHAT_MEDIA.delete(media_key));
  tell(c, groupId, people, { type: 'deleted', chat_id: chatId, message_id: c.req.param('id') });
  return c.json({ ok: true });
});
/** The live connection: a WebSocket to the group's room, once we know who you are and that you're in the group. */
app.get('/live', async (c) => {
  const group = c.req.query('group');
  if (!group) throw badRequest('Which group?');
  if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') throw badRequest('Connect with a WebSocket.');
  await requireMember(c.env.DB, group, c.get('userId'));
  const headers = new Headers(c.req.raw.headers);
  headers.set('x-user', c.get('userId'));
  return room(c.env, group).fetch(new Request(c.req.url, { headers }));
});
/** Notifications: the key to subscribe with, and this phone's or browser's subscription. */
app.get('/push/key', (c) => c.json({ key: c.env.VAPID_PUBLIC_KEY ?? null, on: !!c.env.VAPID_PRIVATE_JWK }));
app.post('/push/subscribe', async (c) => {
  const b = await body(c);
  // A browser's Web Push subscription, or a phone's own app's Expo push token.
  const expo = text(b, 'expo_token');
  const endpoint = expo ?? text(b, 'endpoint');
  if (!endpoint || endpoint.length > 1000 || (expo ? !isExpoToken(expo) : !knownPushService(endpoint))) throw badRequest('That isn’t a notification subscription SolfaScores can use.');
  // At most 10 phones and browsers a person: the oldest goes.
  await c.env.DB.prepare(
    `delete from push_subscriptions where user_id = ?1 and endpoint <> ?2 and endpoint not in
       (select endpoint from push_subscriptions where user_id = ?1 and endpoint <> ?2 order by created_at desc limit 9)`,
  )
    .bind(c.get('userId'), endpoint)
    .run();
  await c.env.DB.prepare('insert into push_subscriptions (endpoint, user_id, kind) values (?, ?, ?) on conflict (endpoint) do update set user_id = excluded.user_id, kind = excluded.kind')
    .bind(endpoint, c.get('userId'), expo ? 'expo' : 'web')
    .run();
  return c.json({ ok: true });
});
app.delete('/push/subscribe', async (c) => {
  const b = await body(c);
  const endpoint = text(b, 'expo_token') ?? text(b, 'endpoint');
  if (endpoint) await c.env.DB.prepare('delete from push_subscriptions where endpoint = ? and user_id = ?').bind(endpoint, c.get('userId')).run();
  return c.json({ ok: true });
});

/* ---------- Errors ---------- */

app.notFound((c) => c.json({ error: 'Not found.' }, 404));
app.onError((err, c) => {
  if (err instanceof AppError) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: 'Something went wrong. Try again.' }, 500);
});

/** The API alone (tests call it with their own bindings). */
export { app as api };
/** Each choir's live connection (wrangler.jsonc: durable_objects). */
export { ChatRoom };

/**
 * One of the app's own files (/_expo/...), or "not found": not the app's page, which the static files give for any
 * path they don't have. Each update's files have new names, so a phone still running the app from before asks for
 * files that are gone; given the page as its code, it went black (the owner's admin page, 30 November 2026). Not
 * found, the app loads itself as it is now (ErrorBoundary in abu-app/src/app/_layout.tsx).
 */
async function appFile(request: Request, env: Env): Promise<Response> {
  const file = await env.ASSETS.fetch(request);
  if ((file.headers.get('content-type') ?? '').startsWith('text/html')) {
    return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });
  }
  return file;
}

export default {
  fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api' || pathname.startsWith('/api/')) return app.fetch(request, env, ctx);
    if (pathname.startsWith('/_expo/')) return appFile(request, env);
    // Sheets shared to the installed app before its service worker could take them (abu-app/public/share-sw.js).
    if (pathname === '/bring-in/share') return Response.redirect(new URL('/bring-in?shared=lost', request.url).href, 303);
    return sitePage(request, env);
  },
  /** The regular round (wrangler.jsonc's crons): covers for live songs that have none (src/auto-covers.ts). */
  scheduled(_event, env, ctx) {
    ctx.waitUntil(coverLiveSongs(env).then((n) => n && console.log(`auto covers: ${n} made`), (e) => console.error('auto covers:', e)));
  },
} satisfies ExportedHandler<Env>;
