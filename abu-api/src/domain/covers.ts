/**
 * The daily allowance for covers made by AI (src/covers.ts). A picture costs little, but the AI is paid for, so each
 * person, and SolfaScores as a whole, has a limit per day (UTC), as scanning has. A cover counts only once it was
 * made: one the AI couldn't make costs nothing. Uploaded covers aren't counted. Covers made without anyone asking
 * (src/auto-covers.ts) count towards everyone's limit.
 */
import { AppError } from '../errors';

export const COVER_LIMITS = {
  /** Covers one person can have made in a day. */
  mine: 10,
  /** Covers made for everyone together in a day. */
  all: 200,
};

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Covers made today for everyone together: those people asked for, and those made without anyone asking
 * (src/auto-covers.ts), which share the allowance.
 */
export async function coversToday(db: D1Database): Promise<number> {
  const row = await db
    .prepare(
      `select (select coalesce(sum(made), 0) from cover_usage where day = ?1) + (select coalesce(sum(made), 0) from auto_cover_days where day = ?1) as made`,
    )
    .bind(today())
    .first<{ made: number }>();
  return row?.made ?? 0;
}

/**
 * Takes one of today's covers before the AI is asked (refused when they're used up), in one statement, so covers asked
 * for at the same moment can't pass the limit. One the AI then couldn't make is given back (`refundCover`).
 */
export async function reserveCover(db: D1Database, userId: string, limits = COVER_LIMITS): Promise<void> {
  const fits = `coalesce((select made from cover_usage where user_id = ?1 and day = ?2), 0) < ?3
    and (select coalesce(sum(made), 0) from cover_usage where day = ?2) + (select coalesce(sum(made), 0) from auto_cover_days where day = ?2) < ?4`;
  const taken = await db
    .prepare(
      `insert into cover_usage (user_id, day, made) select ?1, ?2, 1 where ${fits}
       on conflict (user_id, day) do update set made = made + 1 where ${fits}`,
    )
    .bind(userId, today(), limits.mine, limits.all)
    .run();
  if (taken.meta.changes) return;
  const mine = await db.prepare('select made from cover_usage where user_id = ? and day = ?').bind(userId, today()).first<{ made: number }>();
  if ((mine?.made ?? 0) >= limits.mine) throw new AppError(429, `You’ve made ${limits.mine} covers today. Try again tomorrow.`);
  throw new AppError(429, 'Covers can’t be made right now. Try again tomorrow.');
}

/** Gives back a cover taken by `reserveCover` that the AI couldn't make. */
export async function refundCover(db: D1Database, userId: string): Promise<void> {
  await db.prepare('update cover_usage set made = max(0, made - 1) where user_id = ? and day = ?').bind(userId, today()).run();
}
