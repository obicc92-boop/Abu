/**
 * Notifications that aren't chat messages (migrations 0017 and 0018): a change to a song waiting for the group's
 * creator, its writer told when it's put in or said no to, and a leader's notice to its group (or part). Kept 30 days
 * as rows: listed under the bell at the top of Home (GET /api/alerts, read or not), and asked for by the service worker
 * (GET /api/push/latest; a browser's push carries nothing); pushed to each of the person's phones and browsers like a
 * message's notification (src/push.ts). Sent after the answer has gone (waitUntil); never fails the request.
 */
import { newId } from './domain/access';
import { sendExpoPushes, sendPush, type ExpoPush } from './push';

export interface Alert {
  title: string;
  body: string;
  /** The app's page a tap opens ("/song/<id>"). */
  url: string;
  /** For its icon under the bell. */
  kind?: 'song' | 'notice' | 'general';
}

/** How long alerts are kept (and listed under the bell). */
const KEPT_DAYS = 30;

/** How long an alert is offered to a browser's service worker after it's made. */
const FRESH_MS = 10 * 60_000;

export async function alertPeople(env: Env, people: string[], alert: Alert): Promise<void> {
  const db = env.DB;
  const to = [...new Set(people)];
  if (!to.length) return;
  const old = new Date(Date.now() - KEPT_DAYS * 864e5).toISOString();
  await db.batch([
    ...to.map((p) =>
      db
        .prepare('insert into alerts (id, user_id, title, body, url, kind) values (?, ?, ?, ?, ?, ?)')
        .bind(newId(), p, alert.title.slice(0, 120), alert.body.slice(0, 240), alert.url, alert.kind ?? 'general'),
    ),
    db.prepare('delete from alerts where user_id in (select value from json_each(?)) and created_at < ?').bind(JSON.stringify(to), old),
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

export interface ListedAlert extends Alert {
  id: string;
  created_at: string;
  read: boolean;
}

/** Your alerts of the last 30 days under the bell, newest first, and how many you haven't seen. */
export async function listAlerts(db: D1Database, me: string): Promise<{ alerts: ListedAlert[]; unread: number }> {
  const since = new Date(Date.now() - KEPT_DAYS * 864e5).toISOString();
  const { results } = await db
    .prepare('select id, title, body, url, kind, created_at, read_at from alerts where user_id = ? and created_at > ? order by created_at desc limit 60')
    .bind(me, since)
    .all<Alert & { id: string; created_at: string; read_at: string | null }>();
  const alerts = results.map(({ read_at, ...a }) => ({ ...a, read: !!read_at }));
  return { alerts, unread: alerts.filter((a) => !a.read).length };
}

/** Opening the bell: everything there is seen. */
export async function markAlertsRead(db: D1Database, me: string): Promise<void> {
  await db.prepare('update alerts set read_at = ? where user_id = ? and read_at is null').bind(new Date().toISOString(), me).run();
}

/** A person's alerts of the last few minutes, newest first, for the service worker to show those it hasn't. */
export async function recentAlerts(db: D1Database, me: string): Promise<(Alert & { id: string })[]> {
  const { results } = await db
    .prepare('select id, title, body, url from alerts where user_id = ? and created_at > ? order by created_at desc limit 5')
    .bind(me, new Date(Date.now() - FRESH_MS).toISOString())
    .all<Alert & { id: string }>();
  return results;
}
