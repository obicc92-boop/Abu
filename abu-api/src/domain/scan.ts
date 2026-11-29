/**
 * The daily allowance for scanning sheets. Reading costs money (a
 * handwritten line that fails SolfaScores' checker goes to Haiku, then Opus: about
 * 2.7 US cents, measured 16 November 2026; a typed one about 1.5), so each
 * person, and SolfaScores as a whole, has a limit per day (UTC). Cloudflare's reader
 * (rows of words, a sheet's heading, first corrections) counts too.
 */
import { AppError } from '../errors';

export const LIMITS = {
  /** Pages one person can scan in a day. */
  pages: 40,
  /** Lines one person can have read in a day (re-reads count). */
  lines: 400,
  /** Lines read for everyone together in a day: about US$32 at most, if every one went to Claude. */
  allLines: 1200,
  /**
   * Pages for everyone together in a day: Claude groups each photo page's rows into lines (about 3 US cents a
   * page, at most about 8: 28 November 2026), so about US$15 a day, and at most about US$40.
   */
  allPages: 500,
};

export type ScanUse = 'page' | 'line';

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Counts one page or line against today's allowance, or refuses when it's used up. One statement checks and counts,
 * so pages scanned at the same moment (several tabs, or a phone sending a page's lines at once) can't pass the limit.
 */
export async function useScan(db: D1Database, userId: string, use: ScanUse, limits = LIMITS): Promise<void> {
  const day = today();
  const col = use === 'page' ? 'pages' : 'lines';
  const mineLimit = use === 'page' ? limits.pages : limits.lines;
  const allLimit = use === 'page' ? limits.allPages : limits.allLines;
  const fits = `coalesce((select ${col} from scan_usage where user_id = ?1 and day = ?2), 0) < ?3
    and (select coalesce(sum(${col}), 0) from scan_usage where day = ?2) < ?4`;
  const counted = await db
    .prepare(
      `insert into scan_usage (user_id, day, pages, lines) select ?1, ?2, ?5, ?6 where ${fits}
       on conflict (user_id, day) do update set pages = pages + excluded.pages, lines = lines + excluded.lines where ${fits}`,
    )
    .bind(userId, day, mineLimit, allLimit, use === 'page' ? 1 : 0, use === 'line' ? 1 : 0)
    .run();
  if (counted.meta.changes) return;
  const mine = await db.prepare(`select ${col} as n from scan_usage where user_id = ? and day = ?`).bind(userId, day).first<{ n: number }>();
  if ((mine?.n ?? 0) >= mineLimit) {
    throw new AppError(
      429,
      use === 'page'
        ? `That’s ${limits.pages} pages scanned today, the most for one day. Try again tomorrow.`
        : `That’s ${limits.lines} lines read today, the most for one day. Try again tomorrow.`,
    );
  }
  throw new AppError(
    429,
    use === 'page' ? 'SolfaScores has scanned as many pages as it can today. Try again tomorrow.' : 'SolfaScores has read as many lines as it can today. Try again tomorrow.',
  );
}

/** What's left of today's allowance. */
export async function scanAllowance(db: D1Database, userId: string, limits = LIMITS) {
  const row = await db.prepare(`select pages, lines from scan_usage where user_id = ? and day = ?`).bind(userId, today()).first<{ pages: number; lines: number }>();
  return { pages: Math.max(0, limits.pages - (row?.pages ?? 0)), lines: Math.max(0, limits.lines - (row?.lines ?? 0)) };
}
