/**
 * Songs sung with their words (the owner, 3 December 2026: "So we do the sulfur part, the one they sing the sulfur
 * notation, and then the ones they sing the words. So you can now integrate it into the app… And it has to also pass
 * through the admin for each change. So the admin has to approve it again, because anyone that needs improvement would
 * be maybe re-render again").
 *
 * The singing is done by an AI singing model on the owner's Mac (abu-app/scripts/sounds/solfa/singer.py), which can't
 * run on Cloudflare, so songs wait here in a queue: the Mac takes the oldest job (`nextJob`), sings each part, sends
 * each part's recording (SHEETS, singing/<song>/<job>/<part>.m4a) and says it's done. An admin listens on the song's
 * page and puts it live (`approveSinging`) or asks for it to be sung again with a note (`askToSing`). A job is sung
 * from the song's music as it is when the Mac takes it (a hash of its text, key and time): a change to the music puts
 * the song back in the queue (`musicChanged`), and a recording is only ever heard while the music is what it was sung
 * from. Publishing a song queues it (`queueSinging`).
 */
import { badRequest, conflict, notFound } from '../errors';
import { newId, nowIso } from './access';

export type SingingStatus = 'waiting' | 'singing' | 'ready' | 'approved' | 'failed';

/** A part's recording: its key in SHEETS, served at /api/<key>. */
export interface SungPart {
  part: string;
  key: string;
  seconds: number;
  bytes: number;
}

/** A recording to play: its parts, the tempo it was sung at and how long before beat 0 each part starts. */
export interface Sung {
  job: string;
  tempo: number;
  lead_in: number;
  parts: SungPart[];
}

/** What a song's page gets: the recording everyone hears, and for an admin, the job and where it's got to. */
export interface SongSinging {
  live: Sung | null;
  job?: {
    status: SingingStatus;
    note: string | null;
    asked_at: string;
    sung_at: string | null;
    /** How many jobs are before it in the queue (waiting). */
    ahead: number;
    /** The recording sung for it, waiting for an admin (ready). */
    sung: Sung | null;
  } | null;
}

interface Row {
  song_id: string;
  job: string;
  status: SingingStatus;
  hash: string | null;
  tempo: number | null;
  lead_in: number | null;
  parts: string | null;
  note: string | null;
  asked_at: string;
  taken_at: string | null;
  sung_at: string | null;
  live_job: string | null;
  live_hash: string | null;
  live_tempo: number | null;
  live_lead_in: number | null;
  live_parts: string | null;
}

/** A job taken by the Mac but not finished in this long is taken again (the Mac slept, or stopped). */
const STALE_HOURS = 6;
/** The most characters of an admin's note on what to sing better. */
export const SINGING_NOTE_LENGTH = 300;

/** The song's music as sung: its text, key and time, as a hash. */
export async function musicHash(song: { solfa: string; doh: number; time_signature: string }): Promise<string> {
  const bytes = new TextEncoder().encode(`${song.doh}\n${song.time_signature}\n${song.solfa}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const music = (db: D1Database, songId: string) =>
  db
    .prepare('select id, title, solfa, doh, time_signature, tags from songs where id = ?')
    .bind(songId)
    .first<{ id: string; title: string; solfa: string; doh: number; time_signature: string; tags: string }>();
const rowOf = (db: D1Database, songId: string) => db.prepare('select * from song_singing where song_id = ?').bind(songId).first<Row>();
const sungOf = (job: string | null, tempo: number | null, leadIn: number | null, parts: string | null): Sung | null =>
  job && tempo && parts ? { job, tempo, lead_in: leadIn ?? 0, parts: JSON.parse(parts) as SungPart[] } : null;

/** A job for the song: sung (again) from its music as it is, with what the admin said to do better, if anything. */
export async function askToSing(db: D1Database, me: string | null, songId: string, note: string | null = null): Promise<void> {
  if (!(await music(db, songId))) throw notFound('That song doesn’t exist.');
  const why = (note ?? '').replace(/\s+/g, ' ').trim().slice(0, SINGING_NOTE_LENGTH) || null;
  await db
    .prepare(
      `insert into song_singing (song_id, job, status, note, asked_by, asked_at) values (?1, ?2, 'waiting', ?3, ?4, ?5)
       on conflict (song_id) do update set job = ?2, status = 'waiting', hash = null, tempo = null, lead_in = null, parts = null,
         note = ?3, asked_by = ?4, asked_at = ?5, taken_at = null, sung_at = null`,
    )
    .bind(songId, newId(), why, me, nowIso())
    .run();
}

/** Queued once, when it goes live; a song already queued, sung or being sung is left as it is. */
export async function queueSinging(db: D1Database, me: string, songId: string): Promise<void> {
  if (await rowOf(db, songId)) return;
  await askToSing(db, me, songId);
}

/**
 * After a song's music has changed: sung again, unless its job is already waiting (it'll be sung as it is now). Its
 * live recording stays where it was but is heard no more (its music isn't the song's now).
 */
export async function musicChanged(db: D1Database, songId: string): Promise<void> {
  const row = await rowOf(db, songId);
  if (!row || row.status === 'waiting') return;
  await askToSing(db, null, songId, 'The music changed: sung again.');
}

/**
 * The next job for the Mac: the oldest waiting (or taken long ago and never finished), with the song as it is (its
 * tags say its language: the model sings English only).
 */
export async function nextJob(
  db: D1Database,
): Promise<{ song_id: string; job: string; title: string; solfa: string; doh: number; time_signature: string; tags: string[]; hash: string } | null> {
  const stale = new Date(Date.now() - STALE_HOURS * 3600_000).toISOString();
  const row = await db
    .prepare(`select song_id, job from song_singing where status = 'waiting' or (status = 'singing' and taken_at < ?) order by asked_at limit 1`)
    .bind(stale)
    .first<{ song_id: string; job: string }>();
  if (!row) return null;
  const song = await music(db, row.song_id);
  if (!song) return null;
  const hash = await musicHash(song);
  await db.prepare(`update song_singing set status = 'singing', hash = ?, taken_at = ? where song_id = ? and job = ?`).bind(hash, nowIso(), row.song_id, row.job).run();
  return { song_id: song.id, job: row.job, title: song.title, solfa: song.solfa, doh: song.doh, time_signature: song.time_signature, tags: JSON.parse(song.tags) as string[], hash };
}

/** Whether `job` is the song's job the Mac is singing now (a part's recording is only kept for it). */
export async function isSinging(db: D1Database, songId: string, job: string): Promise<boolean> {
  const row = await rowOf(db, songId);
  return !!row && row.job === job && row.status === 'singing';
}

/**
 * The Mac has sung the job: waiting for an admin. If the song's music changed while it sang, it's put back in the
 * queue instead (`stale`). Says which of the song's files are no longer needed (neither this job's nor the live one's).
 */
export async function jobSung(db: D1Database, songId: string, job: string, sung: { tempo: number; lead_in: number; parts: SungPart[] }): Promise<{ stale: boolean }> {
  const row = await rowOf(db, songId);
  if (!row || row.job !== job || row.status !== 'singing') throw conflict('That job isn’t being sung now.');
  if (!sung.parts.length || sung.parts.some((p) => !p.key.startsWith(`singing/${songId}/${job}/`))) throw badRequest('Which parts were sung?');
  const song = await music(db, songId);
  if (!song) throw notFound('That song doesn’t exist.');
  if ((await musicHash(song)) !== row.hash) {
    await askToSing(db, null, songId, 'The music changed while it was sung: sung again.');
    return { stale: true };
  }
  await db
    .prepare(`update song_singing set status = 'ready', tempo = ?, lead_in = ?, parts = ?, sung_at = ? where song_id = ? and job = ?`)
    .bind(Math.round(sung.tempo), sung.lead_in, JSON.stringify(sung.parts), nowIso(), songId, job)
    .run();
  return { stale: false };
}

/** The Mac couldn't sing it (its words aren't English, say): why, for the admin. */
export async function jobFailed(db: D1Database, songId: string, job: string, note: string): Promise<void> {
  const r = await db
    .prepare(`update song_singing set status = 'failed', note = ? where song_id = ? and job = ? and status = 'singing'`)
    .bind(note.replace(/\s+/g, ' ').trim().slice(0, SINGING_NOTE_LENGTH) || 'It couldn’t be sung.', songId, job)
    .run();
  if (!r.meta.changes) throw conflict('That job isn’t being sung now.');
}

/** An admin's yes: the recording waiting is the one everyone hears, if the song's music is still what it was sung from. */
export async function approveSinging(db: D1Database, me: string, songId: string): Promise<void> {
  const row = await rowOf(db, songId);
  if (!row || row.status !== 'ready') throw badRequest('There’s no singing waiting for a check.');
  const song = await music(db, songId);
  if (!song || (await musicHash(song)) !== row.hash) throw conflict('The song’s music has changed since it was sung: it’s being sung again.');
  await db
    .prepare(
      `update song_singing set status = 'approved', live_job = job, live_hash = hash, live_tempo = tempo, live_lead_in = lead_in, live_parts = parts,
         checked_by = ?, checked_at = ? where song_id = ? and job = ?`,
    )
    .bind(me, nowIso(), songId, row.job)
    .run();
}

/** The keys of a song's recordings to keep: its job's and its live one's (others can go). */
export async function keptSinging(db: D1Database, songId: string): Promise<Set<string>> {
  const row = await rowOf(db, songId);
  return new Set([row?.job, row?.live_job].filter((x): x is string => !!x).map((j) => `singing/${songId}/${j}/`));
}

/** What a song's page plays and shows: the live recording while it fits the song's music; for an admin, the job too. */
export async function songSinging(db: D1Database, songId: string, admin: boolean): Promise<SongSinging> {
  const row = await rowOf(db, songId);
  if (!row) return { live: null, ...(admin ? { job: null } : {}) };
  const song = await music(db, songId);
  const hash = song ? await musicHash(song) : null;
  const live = row.live_hash && row.live_hash === hash ? sungOf(row.live_job, row.live_tempo, row.live_lead_in, row.live_parts) : null;
  if (!admin) return { live };
  const ahead =
    row.status === 'waiting'
      ? ((await db.prepare(`select count(*) as n from song_singing where status in ('waiting', 'singing') and asked_at < ?`).bind(row.asked_at).first<{ n: number }>())?.n ?? 0)
      : 0;
  return {
    live,
    job: {
      status: row.status,
      note: row.note,
      asked_at: row.asked_at,
      sung_at: row.sung_at,
      ahead,
      sung: row.status === 'ready' ? sungOf(row.job, row.tempo, row.lead_in, row.parts) : null,
    },
  };
}

/** The singing queue for the admin page: songs being sung, waiting, sung and waiting for a check, or not possible. */
export async function singingQueue(db: D1Database): Promise<{ song_id: string; title: string; status: SingingStatus; note: string | null; asked_at: string; sung_at: string | null }[]> {
  const { results } = await db
    .prepare(
      `select g.song_id, s.title, g.status, g.note, g.asked_at, g.sung_at from song_singing g join songs s on s.id = g.song_id
       where g.status <> 'approved'
       order by case g.status when 'ready' then 0 when 'singing' then 1 when 'waiting' then 2 else 3 end, g.asked_at`,
    )
    .all<{ song_id: string; title: string; status: SingingStatus; note: string | null; asked_at: string; sung_at: string | null }>();
  return results;
}
