/**
 * Notifications that aren't chat messages (migration 0017): a change to a song waiting for the group's creator, and
 * its writer told when it's put in or said no to. Kept as a row for the service worker to ask for (GET
 * /api/push/latest; a browser's push carries nothing), then pushed to each of the person's phones and browsers like a
 * message's notification (src/push.ts). Sent after the answer has gone (waitUntil); never fails the request.
 */
import { newId } from './domain/access';
import { sendExpoPushes, sendPush, type ExpoPush } from './push';

export interface Alert {
  title: string;
  body: string;
  /** The app's page a tap opens ("/song/<id>"). */
  url: string;
}

/** How long an alert is offered to a browser's service worker after it's made. */
const FRESH_MS = 10 * 60_000;

export async function alertPeople(env: Env, people: string[], alert: Alert): Promise<void> {
  const db = env.DB;
  const to = [...new Set(people)];
  if (!to.length) return;
  const dayAgo = new Date(Date.now() - 864e5).toISOString();
  await db.batch([
    ...to.map((p) => db.prepare('insert into alerts (id, user_id, title, body, url) values (?, ?, ?, ?, ?)').bind(newId(), p, alert.title.slice(0, 120), alert.body.slice(0, 240), alert.url)),
    db.prepare('delete from alerts where user_id in (select value from json_each(?)) and created_at < ?').bind(JSON.stringify(to), dayAgo),
  ]);
  const { results } = await db
    .prepare('select endpoint, kind from push_subscriptions where user_id in (select value from json_each(?))')
    .bind(JSON.stringify(to))
    .all<{ endpoint: string; kind: 'web' | 'expo' }>();
  const gone: string[] = [];
  const phones: ExpoPush[] = [];
  for (const r of results) {
    if (r.kind === 'expo') phones.push({ to: r.endpoint, title: alert.title, body: alert.body, data: { url: alert.url } });
    else if ((await sendPush(env, r.endpoint)) === 'gone') gone.push(r.endpoint);
  }
  if (phones.length) gone.push(...(await sendExpoPushes(phones)));
  if (gone.length) await db.batch(gone.map((e) => db.prepare('delete from push_subscriptions where endpoint = ?').bind(e)));
}

/** A person's alerts of the last few minutes, newest first, for the service worker to show those it hasn't. */
export async function recentAlerts(db: D1Database, me: string): Promise<(Alert & { id: string })[]> {
  const { results } = await db
    .prepare('select id, title, body, url from alerts where user_id = ? and created_at > ? order by created_at desc limit 5')
    .bind(me, new Date(Date.now() - FRESH_MS).toISOString())
    .all<Alert & { id: string }>();
  return results;
}
