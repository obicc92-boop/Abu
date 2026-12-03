/**
 * Checking a song line by line against its original sheet (the owner, 30 November 2026: "place the original sheets
 * line by line with the transcribed software line by line so that the admin will check… all of the lines… before any
 * songs are approved… there has to be a human check"). A song with its sheet's lines (song_line_sheets: a picture of
 * each line of music in its text, in order) goes live only when an admin has said every line looks right. A check
 * keeps the line's text as it was then, so a line changed afterwards (fixed in the editor) is checked again. A song's
 * verses after the first (its `[Verses]` block, shown under the score) are checked too, as line 0 (the owner, 30
 * November 2026: "the extra hymn verses should go under the songs… everything should be checked by the admin").
 */
import { badRequest, conflict, notFound } from '../errors';

export interface SheetLine {
  line: number;
  /** The picture, by its key (served like covers: /api/<key>). */
  key: string;
  width: number;
  height: number;
  /** The admin's "Looks right": the line's text then, who and when. Null: not checked. */
  checked: { text: string; by: string | null; at: string } | null;
  /**
   * Where its bars and voices' staves are in the picture, in its pixels (migration 0024), so the check can follow the
   * music along it: the library's lines; none for a scan's.
   */
  layout?: { bars: [number, number][]; staves?: Record<string, [number, number]> };
}

/** Line 0: the song's verses after the first. */
export const VERSES = 0;
/** A song's text has verses after the first. */
export const hasVerses = (solfa: string) => /^\s*\[verses\]\s*$/im.test(solfa);

export interface SheetCheck {
  lines: SheetLine[];
  /** The check on the verses after the first, if the song has them and they've been checked. */
  verses: SheetLine['checked'];
}

export async function sheetCheck(db: D1Database, songId: string): Promise<SheetCheck> {
  const v = await db
    .prepare(
      `select c.text, c.checked_at, p.display_name from song_line_checks c left join profiles p on p.id = c.checked_by
       where c.song_id = ? and c.line = ?`,
    )
    .bind(songId, VERSES)
    .first<{ text: string; checked_at: string; display_name: string | null }>();
  return { lines: await sheetLines(db, songId), verses: v ? { text: v.text, by: v.display_name, at: v.checked_at } : null };
}

export async function sheetLines(db: D1Database, songId: string): Promise<SheetLine[]> {
  const rows = await db
    .prepare(
      `select l.line, l.sheet_key, l.width, l.height, l.layout, c.text, c.checked_at, p.display_name
       from song_line_sheets l
       left join song_line_checks c on c.song_id = l.song_id and c.line = l.line
       left join profiles p on p.id = c.checked_by
       where l.song_id = ? order by l.line`,
    )
    .bind(songId)
    .all<{ line: number; sheet_key: string; width: number; height: number; layout: string | null; text: string | null; checked_at: string | null; display_name: string | null }>();
  return rows.results.map((r) => ({
    line: r.line,
    key: r.sheet_key,
    width: r.width,
    height: r.height,
    checked: r.text !== null ? { text: r.text, by: r.display_name, at: r.checked_at ?? '' } : null,
    ...(r.layout ? { layout: JSON.parse(r.layout) as SheetLine['layout'] } : {}),
  }));
}

/** An admin's "Looks right" on line `line`, whose text is `text` (it must still be the song's). */
export async function checkLine(db: D1Database, me: string, songId: string, line: number, text: string): Promise<void> {
  const song = await db.prepare('select solfa from songs where id = ?').bind(songId).first<{ solfa: string }>();
  if (!song) throw notFound('That song doesn’t exist.');
  if (line === VERSES) {
    if (!hasVerses(song.solfa)) throw notFound('This song has no more verses to check.');
  } else {
    const has = await db.prepare('select 1 as x from song_line_sheets where song_id = ? and line = ?').bind(songId, line).first();
    if (!has) throw notFound('That line has no sheet to check it against.');
  }
  if (!text.trim() || !song.solfa.includes(text)) throw conflict('This line has changed since it was opened. Open the song again.');
  await db
    .prepare(
      `insert into song_line_checks (song_id, line, text, checked_by, checked_at) values (?1, ?2, ?3, ?4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       on conflict (song_id, line) do update set text = ?3, checked_by = ?4, checked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    )
    .bind(songId, line, text, me)
    .run();
}

/**
 * An admin's check of the whole song at once, on Check the whole sheet (the owner, 3 December 2026: "another check by
 * the Admin whereby he can have a full view of the solfa sheet and also from there edit… The page can also have
 * publish button"): each line with a sheet, as its text is now (`lines`: each line's text as the page drew it, line 0
 * the verses after the first), and the accompaniment if it has one, checked by them in one go, before it's put live.
 * Each text must still be the song's, as for one line; nothing is checked unless all of it can be.
 */
export async function checkWhole(db: D1Database, me: string, songId: string, lines: { line: number; text: string }[]): Promise<void> {
  const song = await db.prepare('select solfa from songs where id = ?').bind(songId).first<{ solfa: string }>();
  if (!song) throw notFound('That song doesn’t exist.');
  const sheet = await db.prepare('select line from song_line_sheets where song_id = ?').bind(songId).all<{ line: number }>();
  const pictured = new Set(sheet.results.map((r) => r.line));
  for (const { line, text } of lines) {
    if (line === VERSES ? !hasVerses(song.solfa) : !pictured.has(line)) throw notFound('That line has no sheet to check it against.');
    if (!text.trim() || !song.solfa.includes(text)) throw conflict('The song has changed since it was opened. Open it again.');
  }
  await db.batch([
    ...lines.map(({ line, text }) =>
      db
        .prepare(
          `insert into song_line_checks (song_id, line, text, checked_by, checked_at) values (?1, ?2, ?3, ?4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
           on conflict (song_id, line) do update set text = ?3, checked_by = ?4, checked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
        )
        .bind(songId, line, text, me),
    ),
    db.prepare(`update song_accompaniments set checked_by = ?, checked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where song_id = ?`).bind(me, songId),
  ]);
}

export async function uncheckLine(db: D1Database, songId: string, line: number): Promise<void> {
  await db.prepare('delete from song_line_checks where song_id = ? and line = ?').bind(songId, line).run();
}

/**
 * A song's lines with a sheet to check them against (and its verses after the first, if it has a sheet's lines and
 * them), and how many are checked as they are now.
 */
export async function linesChecked(db: D1Database, songId: string): Promise<{ lines: number; checked: number }> {
  const r = await db
    .prepare(
      `select count(*) as lines,
         coalesce(sum(case when c.text is not null and instr(s.solfa, c.text) > 0 then 1 else 0 end), 0) as checked
       from song_line_sheets l join songs s on s.id = l.song_id
       left join song_line_checks c on c.song_id = l.song_id and c.line = l.line
       where l.song_id = ?`,
    )
    .bind(songId)
    .first<{ lines: number; checked: number }>();
  let lines = r?.lines ?? 0;
  let checked = r?.checked ?? 0;
  if (lines) {
    // Its accompaniment, if it has one, is listened to too (src/domain/accompaniment.ts).
    const acc = await db.prepare('select checked_at from song_accompaniments where song_id = ?').bind(songId).first<{ checked_at: string | null }>();
    if (acc) {
      lines += 1;
      if (acc.checked_at) checked += 1;
    }
    const song = await db.prepare('select solfa from songs where id = ?').bind(songId).first<{ solfa: string }>();
    if (song && hasVerses(song.solfa)) {
      lines += 1;
      const v = await db.prepare('select text from song_line_checks where song_id = ? and line = ?').bind(songId, VERSES).first<{ text: string }>();
      if (v && song.solfa.includes(v.text)) checked += 1;
    }
  }
  return { lines, checked };
}

/** Throws unless every line with a sheet is checked as it is now (before a song goes live). */
export async function mustBeChecked(db: D1Database, songId: string): Promise<void> {
  const { lines, checked } = await linesChecked(db, songId);
  if (lines && checked < lines) throw badRequest(`Check every line against the sheet first: ${checked} of ${lines} checked.`);
}

/** The pictures of a song's lines, to delete with it. */
export async function lineSheetKeys(db: D1Database, songIds: string[]): Promise<string[]> {
  if (!songIds.length) return [];
  const rows = await db
    .prepare(`select sheet_key from song_line_sheets where song_id in (${songIds.map(() => '?').join(', ')})`)
    .bind(...songIds)
    .all<{ sheet_key: string }>();
  return rows.results.map((r) => r.sheet_key);
}

/** What a line's picture can be of (migration 0021). */
export const LINE_KINDS = ['hand', 'typed', 'staff', 'engraved'] as const;
export type LineKind = (typeof LINE_KINDS)[number];

/**
 * A scanned song's line picture, put with it as it's saved (src/app/song-editor.tsx), so an admin checks the song line
 * by line against it before it goes live, and once checked it teaches SolfaScores' readers. Not once the song is live
 * (its checked lines stay as they were checked). Returns the picture it replaces, to delete.
 */
export async function putLineSheet(db: D1Database, songId: string, line: number, key: string, size: { width: number; height: number }, kind: LineKind | null): Promise<string | null> {
  const song = await db.prepare('select review from songs where id = ?').bind(songId).first<{ review: string | null }>();
  if (!song) throw notFound('That song doesn’t exist.');
  if (song.review === 'approved') throw conflict('This song is live: its lines’ pictures stay as they were checked.');
  const old = await db.prepare('select sheet_key from song_line_sheets where song_id = ? and line = ?').bind(songId, line).first<{ sheet_key: string }>();
  await db
    .prepare(
      `insert into song_line_sheets (song_id, line, sheet_key, width, height, kind) values (?1, ?2, ?3, ?4, ?5, ?6)
       on conflict (song_id, line) do update set sheet_key = ?3, width = ?4, height = ?5, kind = ?6`,
    )
    .bind(songId, line, key, size.width, size.height, kind)
    .run();
  return old?.sheet_key ?? null;
}
