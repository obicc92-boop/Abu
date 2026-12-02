/**
 * A song's accompaniment, kept beside its sol-fa (migration 0022; the shape and its reading are the app's:
 * abu-app/src/solfa/accompaniment.ts). Whoever can see the song can hear it; whoever can edit the song puts it (a
 * MusicXML file's piano, kept as the song is saved) while it isn't live, an admin any time. An admin listens to it,
 * as to each line, before a song checked against its sheet goes live ("Sounds right", or turns it off).
 */
import { readAccompaniment, type Accompaniment } from '../../../abu-app/src/solfa/accompaniment';
import { badRequest, forbidden, notFound } from '../errors';
import { nowIso } from './access';
import { canEditSong, getSong } from './songs';

export interface SongAccompaniment extends Accompaniment {
  /** An admin has listened to it and said it sounds right. */
  checked: boolean;
}

interface Row {
  source: Accompaniment['source'];
  label: string;
  instrument: Accompaniment['instrument'];
  notes: string;
  /** Its layers, as JSON (migration 0023); null for most songs. */
  layers: string | null;
  checked_at: string | null;
}

export async function getAccompaniment(db: D1Database, viewer: string | null, songId: string): Promise<SongAccompaniment> {
  await getSong(db, songId, viewer);
  const r = await db.prepare('select source, label, instrument, notes, layers, checked_at from song_accompaniments where song_id = ?').bind(songId).first<Row>();
  if (!r) throw notFound('This song has no accompaniment.');
  const layers = r.layers ? (JSON.parse(r.layers) as Accompaniment['layers']) : undefined;
  return { source: r.source, label: r.label, instrument: r.instrument, notes: JSON.parse(r.notes), ...(layers?.length ? { layers } : {}), checked: !!r.checked_at };
}

async function mayChange(db: D1Database, me: string, songId: string, admin: boolean) {
  const song = await getSong(db, songId, me);
  if (admin && song.audience === 'everyone') return song;
  if (!(await canEditSong(db, me, song, admin))) throw forbidden('Only whoever can edit this song can change its accompaniment.');
  if (song.review === 'approved' && song.audience === 'everyone') throw forbidden('This song is live: only an admin can change its accompaniment.');
  return song;
}

/** Puts (or replaces) a song's accompaniment; it's listened to again. */
export async function putAccompaniment(db: D1Database, me: string, songId: string, body: unknown, admin = false): Promise<void> {
  const acc = readAccompaniment(body);
  if (!acc) throw badRequest('That isn’t an accompaniment SolfaScores can play.');
  await mayChange(db, me, songId, admin);
  await db
    .prepare(
      `insert into song_accompaniments (song_id, source, label, instrument, notes, layers, checked_by, checked_at, updated_at) values (?1, ?2, ?3, ?4, ?5, ?7, null, null, ?6)
       on conflict (song_id) do update set source = ?2, label = ?3, instrument = ?4, notes = ?5, layers = ?7, checked_by = null, checked_at = null, updated_at = ?6`,
    )
    .bind(songId, acc.source, acc.label, acc.instrument, JSON.stringify(acc.notes), nowIso(), acc.layers?.length ? JSON.stringify(acc.layers) : null)
    .run();
}

/** Takes a song's accompaniment off ("Turn it off" on an admin's check, or its sharer). */
export async function removeAccompaniment(db: D1Database, me: string, songId: string, admin = false): Promise<void> {
  await mayChange(db, me, songId, admin);
  await db.prepare('delete from song_accompaniments where song_id = ?').bind(songId).run();
}

/** An admin's "Sounds right" on a song's accompaniment (or taken back). */
export async function checkAccompaniment(db: D1Database, me: string, songId: string, ok: boolean): Promise<void> {
  const r = await db
    .prepare('update song_accompaniments set checked_by = ?, checked_at = ? where song_id = ?')
    .bind(ok ? me : null, ok ? nowIso() : null, songId)
    .run();
  if (!r.meta.changes) throw notFound('This song has no accompaniment.');
}

/** Whether a song has an accompaniment, and whether it's checked. */
export async function accompanimentState(db: D1Database, songId: string): Promise<{ has: boolean; checked: boolean }> {
  const r = await db.prepare('select checked_at from song_accompaniments where song_id = ?').bind(songId).first<{ checked_at: string | null }>();
  return { has: !!r, checked: !!r?.checked_at };
}
