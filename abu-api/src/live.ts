/**
 * A choir's live connection (Cloudflare Durable Objects, one a group): each member's app keeps a WebSocket open to
 * its group's room while it's open, and new messages, reactions and deletions reach them at once. The sockets
 * hibernate between messages (they cost nothing while quiet); a "ping" is answered without waking the room.
 *
 * Anyone a message is for who has no connection open gets a notification (src/push.ts): queued here and sent a few
 * at a time from the room's alarm, so a big choir's notifications never run past what one request may send, and
 * a person is pushed at most once in PUSH_GAP_MS (the notification says how many are new).
 */
import { DurableObject } from 'cloudflare:workers';

import { sendPush } from './push';

/** People notified per alarm run. */
const PUSH_BATCH = 20;
/** At most one notification a person in this long. */
const PUSH_GAP_MS = 20_000;

export class ChatRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  /** A member connecting: the Worker has checked who they are and that they're in the group (header x-user). */
  async fetch(request: Request): Promise<Response> {
    const user = request.headers.get('x-user');
    if (!user || request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket.', { status: 400 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [user]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(): Promise<void> {
    // Nothing comes from the app but pings, which are answered without waking the room.
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'Bye');
    } catch {
      // Closed already.
    }
  }

  /** How many connections someone has open here (the tests ask). */
  async connections(user: string): Promise<number> {
    return this.ctx.getWebSockets(user).length;
  }

  /** An event for `people`: sent to their open connections. Those in `notify` with none open get a notification. */
  async publish(people: string[], event: unknown, notify: string[] = []): Promise<void> {
    const data = JSON.stringify(event);
    for (const person of people) {
      for (const ws of this.ctx.getWebSockets(person)) {
        try {
          ws.send(data);
        } catch {
          // A connection on its way out.
        }
      }
    }
    const away = notify.filter((person) => this.ctx.getWebSockets(person).length === 0);
    if (!away.length || !this.env.VAPID_PRIVATE_JWK) return;
    const queued = new Set((await this.ctx.storage.get<string[]>('push')) ?? []);
    for (const person of away) queued.add(person);
    await this.ctx.storage.put('push', [...queued]);
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now());
  }

  /** Sends the queued notifications, a batch at a time. */
  async alarm(): Promise<void> {
    const queued = (await this.ctx.storage.get<string[]>('push')) ?? [];
    const batch = queued.slice(0, PUSH_BATCH);
    const rest = queued.slice(PUSH_BATCH);
    const last = (await this.ctx.storage.get<Record<string, number>>('pushed')) ?? {};
    const now = Date.now();
    // Anyone who has opened the app since sees the messages there.
    const away = batch.filter((person) => this.ctx.getWebSockets(person).length === 0);
    const due = away.filter((person) => !last[person] || now - last[person] >= PUSH_GAP_MS);
    const later = away.filter((person) => !due.includes(person));
    if (due.length) {
      const { results } = await this.env.DB.prepare(`select endpoint from push_subscriptions where user_id in (${due.map(() => '?').join(', ')})`)
        .bind(...due)
        .all<{ endpoint: string }>();
      const gone: string[] = [];
      for (const { endpoint } of results) if ((await sendPush(this.env, endpoint)) === 'gone') gone.push(endpoint);
      if (gone.length) await this.env.DB.batch(gone.map((endpoint) => this.env.DB.prepare('delete from push_subscriptions where endpoint = ?').bind(endpoint)));
      for (const person of due) last[person] = now;
    }
    // Forget old times, so the list stays small.
    for (const [person, at] of Object.entries(last)) if (now - at > 10 * PUSH_GAP_MS) delete last[person];
    await this.ctx.storage.put('pushed', last);
    const remaining = [...rest, ...later];
    await this.ctx.storage.put('push', remaining);
    if (remaining.length) await this.ctx.storage.setAlarm(now + (rest.length ? 50 : PUSH_GAP_MS));
  }
}
