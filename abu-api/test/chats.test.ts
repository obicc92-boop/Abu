// Messaging (src/domain/chats.ts, src/live.ts, src/push.ts; owner's request, 29 November 2026): who's in which chat,
// sending and reading, replies, reactions, deleting, the group chat kept to leaders, files, the live connection and
// notifications' signatures.
import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

import { base64url, isExpoToken, knownPushService, vapidHeader } from '../src/push';
import { call, send, signUp } from './helpers';

interface Summary {
  id: string;
  kind: string;
  name: string;
  unread: number;
  mentioned: number;
  leaders_only: boolean;
  last: { body: string; sender_name: string | null } | null;
}
interface Message {
  id: string;
  kind: string;
  body: string;
  sender_name: string | null;
  reply: { id: string; body: string } | null;
  reactions: { emoji: string; count: number; mine: boolean }[];
  deleted: boolean;
  media_key: string | null;
  song_title: string | null;
  part: string | null;
  mentions: { id: string; name: string }[];
  edited_at: string | null;
}

async function choir() {
  const emeka = await signUp('Emeka Nwosu');
  const group = (await send<{ id: string; invite_code: string }>('/groups', 'POST', emeka.cookie, { name: "St. Mary's Choir", type: 'catholic', part: 'B' })).body;
  const adaeze = await signUp('Adaeze Obi');
  await send('/groups/join', 'POST', adaeze.cookie, { code: group.invite_code, part: 'A' });
  const chiamaka = await signUp('Chiamaka Eze');
  await send('/groups/join', 'POST', chiamaka.cookie, { code: group.invite_code, part: 'S' });
  const tobi = await signUp('Tobi Adeyemi');
  const idOf = async (cookie: string) => (await send<{ profile: { id: string } }>('/me', 'GET', cookie)).body.profile.id;
  const id = { emeka: await idOf(emeka.cookie), adaeze: await idOf(adaeze.cookie), chiamaka: await idOf(chiamaka.cookie), tobi: await idOf(tobi.cookie) };
  return { emeka, adaeze, chiamaka, tobi, group, id };
}

const chats = async (cookie: string, group: string) => (await send<Summary[]>(`/chats?group=${group}`, 'GET', cookie)).body;
const say = (cookie: string, chat: string, body: string, extra: Record<string, unknown> = {}) =>
  send<Message>(`/chats/${encodeURIComponent(chat)}/messages`, 'POST', cookie, { body, ...extra });
const messages = async (cookie: string, chat: string) => (await send<Message[]>(`/chats/${encodeURIComponent(chat)}/messages`, 'GET', cookie)).body;

describe('Who is in which chat', () => {
  it('everyone has the group chat and their part’s; a leader every part’s; outsiders none', async () => {
    const { emeka, adaeze, tobi, group } = await choir();
    expect((await chats(adaeze.cookie, group.id)).map((c) => [c.kind, c.name])).toEqual([
      ['group', "St. Mary's Choir"],
      ['part', 'A'],
    ]);
    expect((await chats(emeka.cookie, group.id)).map((c) => c.id)).toEqual([`g:${group.id}`, `p:${group.id}:A`, `p:${group.id}:B`, `p:${group.id}:S`]);
    expect((await send(`/chats?group=${group.id}`, 'GET', tobi.cookie)).status).toBe(403);
    expect((await say(adaeze.cookie, `p:${group.id}:S`, 'Hello sopranos')).status).toBe(403);
    expect((await say(emeka.cookie, `p:${group.id}:S`, 'Sopranos, bar 6')).status).toBe(201);
    expect((await say(tobi.cookie, `g:${group.id}`, 'Let me in')).status).toBe(403);
    expect((await send(`/chats/${encodeURIComponent('x:nothing')}`, 'GET', adaeze.cookie)).status).toBe(404);
  });

  it('two members message each other directly; nobody else reads it', async () => {
    const { emeka, adaeze, chiamaka, group, id } = await choir();
    const [a, b] = [id.adaeze, id.emeka].sort();
    const dm = `d:${group.id}:${a}:${b}`;
    expect((await say(adaeze.cookie, dm, 'Can I sing the solo?')).status).toBe(201);
    const mine = await chats(emeka.cookie, group.id);
    expect(mine.find((c) => c.id === dm)).toMatchObject({ kind: 'direct', name: 'Adaeze Obi', unread: 1, last: { body: 'Can I sing the solo?' } });
    expect((await chats(chiamaka.cookie, group.id)).some((c) => c.id === dm)).toBe(false);
    expect((await send(`/chats/${encodeURIComponent(dm)}/messages`, 'GET', chiamaka.cookie)).status).toBe(403);
    // The ids out of order aren't a chat.
    expect((await say(adaeze.cookie, `d:${group.id}:${b}:${a}`, 'Hi')).status).toBe(404);
  });
});

describe('Messages', () => {
  it('are sent, counted unread until read, replied to and reacted to', async () => {
    const { emeka, adaeze, chiamaka, group } = await choir();
    const chat = `g:${group.id}`;
    const first = (await say(adaeze.cookie, chat, '  Rehearsal moved to 6pm?  ')).body;
    expect(first).toMatchObject({ kind: 'text', body: 'Rehearsal moved to 6pm?', sender_name: 'Adaeze Obi' });
    expect((await say(adaeze.cookie, chat, '   ')).status).toBe(400);
    expect((await chats(chiamaka.cookie, group.id))[0].unread).toBe(1);
    expect((await chats(adaeze.cookie, group.id))[0].unread).toBe(0); // your own
    expect((await send<{ total: number }>('/chats/unread', 'GET', chiamaka.cookie)).body.total).toBe(1);
    const latest = (await send<{ title: string; body: string; chat_id: string }>('/chats/latest-unread', 'GET', chiamaka.cookie)).body;
    expect(latest).toMatchObject({ chat_id: chat, title: "St. Mary's Choir", body: 'Adaeze Obi: Rehearsal moved to 6pm?' });
    await send(`/chats/${encodeURIComponent(chat)}/read`, 'POST', chiamaka.cookie);
    expect((await chats(chiamaka.cookie, group.id))[0].unread).toBe(0);

    const reply = (await say(emeka.cookie, chat, 'Yes, 6pm', { reply_to: first.id })).body;
    expect(reply.reply).toMatchObject({ id: first.id, body: 'Rehearsal moved to 6pm?' });
    const elsewhere = (await say(emeka.cookie, `p:${group.id}:B`, 'Basses')).body;
    expect((await say(emeka.cookie, chat, 'Wrong place', { reply_to: elsewhere.id })).status).toBe(400);

    expect((await send<Message>(`/messages/${first.id}/reaction`, 'PUT', chiamaka.cookie, { emoji: '👍' })).body.reactions).toEqual([{ emoji: '👍', count: 1, mine: true, names: ['Chiamaka Eze'] }]);
    await send(`/messages/${first.id}/reaction`, 'PUT', emeka.cookie, { emoji: '👍' });
    expect((await send(`/messages/${first.id}/reaction`, 'PUT', emeka.cookie, { emoji: '🍕' })).status).toBe(400);
    const listed = (await messages(adaeze.cookie, chat)).find((m) => m.id === first.id)!;
    expect(listed.reactions).toMatchObject([{ emoji: '👍', count: 2, mine: false }]);
    expect((await send<Message>(`/messages/${first.id}/reaction`, 'PUT', chiamaka.cookie, { emoji: null })).body.reactions).toMatchObject([{ emoji: '👍', count: 1, mine: false }]);
    // Newest first.
    expect((await messages(adaeze.cookie, chat)).map((m) => m.body)).toEqual(['Yes, 6pm', 'Rehearsal moved to 6pm?']);
  });

  it('are deleted by whoever sent them, or a leader in the group’s chats', async () => {
    const { emeka, adaeze, chiamaka, group } = await choir();
    const chat = `g:${group.id}`;
    const msg = (await say(adaeze.cookie, chat, 'Oops, wrong group')).body;
    expect((await send(`/messages/${msg.id}`, 'DELETE', chiamaka.cookie)).status).toBe(403);
    expect((await send(`/messages/${msg.id}`, 'DELETE', emeka.cookie)).status).toBe(200);
    expect((await messages(chiamaka.cookie, chat))[0]).toMatchObject({ id: msg.id, deleted: true, body: '' });
    const own = (await say(chiamaka.cookie, chat, 'Mine to take back')).body;
    expect((await send(`/messages/${own.id}`, 'DELETE', chiamaka.cookie)).status).toBe(200);
    expect((await chats(adaeze.cookie, group.id))[0].last).toMatchObject({ body: '', sender_name: 'Chiamaka Eze' });
  });

  it('in the group chat can be kept to leaders, by a leader', async () => {
    const { emeka, adaeze, chiamaka, group, id } = await choir();
    const chat = encodeURIComponent(`g:${group.id}`);
    await send(`/groups/${group.id}/members/${id.chiamaka}`, 'PATCH', emeka.cookie, { role: 'part_leader' });
    expect((await send(`/chats/${chat}`, 'PATCH', adaeze.cookie, { leaders_only: true })).status).toBe(403);
    expect((await send(`/chats/${chat}`, 'PATCH', emeka.cookie, { leaders_only: true })).status).toBe(200);
    expect((await send<{ can_post: boolean; leaders_only: boolean }>(`/chats/${chat}`, 'GET', adaeze.cookie)).body).toMatchObject({ leaders_only: true, can_post: false });
    expect((await say(adaeze.cookie, `g:${group.id}`, 'Can I post?')).status).toBe(403);
    expect((await say(chiamaka.cookie, `g:${group.id}`, 'Part leaders can')).status).toBe(201);
    expect((await say(adaeze.cookie, `p:${group.id}:A`, 'Altos still can')).status).toBe(201);
    await send(`/chats/${chat}`, 'PATCH', emeka.cookie, { leaders_only: false });
    expect((await say(adaeze.cookie, `g:${group.id}`, 'Now I can')).status).toBe(201);
    expect((await send(`/chats/${encodeURIComponent(`p:${group.id}:A`)}`, 'PATCH', emeka.cookie, { leaders_only: true })).status).toBe(400);
  });
});

describe('Mentions, editing, and messages written offline', () => {
  it('mention people in the chat, and tell them', async () => {
    const { emeka, adaeze, chiamaka, group, id } = await choir();
    const chat = `p:${group.id}:A`;
    // In the altos' chat: Adaeze can be mentioned; Chiamaka (a soprano) and Tobi (outside) can't, nor yourself.
    const msg = (await say(emeka.cookie, chat, '@Adaeze Obi please lead bar 5', { mentions: [id.adaeze, id.chiamaka, id.tobi, id.emeka] })).body;
    expect(msg.mentions).toEqual([{ id: id.adaeze, name: 'Adaeze Obi' }]);
    expect((await chats(adaeze.cookie, group.id)).find((c) => c.id === chat)).toMatchObject({ unread: 1, mentioned: 1 });
    expect((await send<{ body: string }>('/chats/latest-unread', 'GET', adaeze.cookie)).body.body).toBe('Emeka Nwosu mentioned you: @Adaeze Obi please lead bar 5');
    await send(`/chats/${encodeURIComponent(chat)}/read`, 'POST', adaeze.cookie);
    expect((await chats(adaeze.cookie, group.id)).find((c) => c.id === chat)).toMatchObject({ unread: 0, mentioned: 0 });
    expect((await say(chiamaka.cookie, `g:${group.id}`, 'Hi', { mentions: 'everyone' })).body.mentions).toEqual([]);
  });

  it('edit your own message’s words, and say it was edited', async () => {
    const { emeka, adaeze, group, id } = await choir();
    const chat = `g:${group.id}`;
    const msg = (await say(emeka.cookie, chat, 'Rehersal at 6')).body;
    expect(msg.edited_at).toBeNull();
    expect((await send(`/messages/${msg.id}`, 'PATCH', adaeze.cookie, { body: 'Mine now' })).status).toBe(403);
    expect((await send(`/messages/${msg.id}`, 'PATCH', emeka.cookie, { body: '  ' })).status).toBe(400);
    const edited = (await send<Message>(`/messages/${msg.id}`, 'PATCH', emeka.cookie, { body: 'Rehearsal at 6, @Adaeze Obi', mentions: [id.adaeze] })).body;
    expect(edited).toMatchObject({ body: 'Rehearsal at 6, @Adaeze Obi', mentions: [{ id: id.adaeze, name: 'Adaeze Obi' }] });
    expect(edited.edited_at).not.toBeNull();
    expect((await messages(adaeze.cookie, chat))[0]).toMatchObject({ id: msg.id, body: 'Rehearsal at 6, @Adaeze Obi' });
    await send(`/messages/${msg.id}`, 'DELETE', emeka.cookie);
    expect((await send(`/messages/${msg.id}`, 'PATCH', emeka.cookie, { body: 'Back' })).status).toBe(400);
  });

  it('keep a message sent twice (a lost reply, a phone back online) once', async () => {
    const { adaeze, emeka, group } = await choir();
    const chat = `g:${group.id}`;
    const first = await say(adaeze.cookie, chat, 'Written on the bus', { client_id: 'phone-1234-5678' });
    const again = await say(adaeze.cookie, chat, 'Written on the bus', { client_id: 'phone-1234-5678' });
    expect([first.status, again.status]).toEqual([201, 200]);
    expect(again.body.id).toBe(first.body.id);
    expect((await messages(emeka.cookie, chat)).filter((m) => m.body === 'Written on the bus')).toHaveLength(1);
  });
});

describe('Voice messages, singing and photos', () => {
  it('upload a file to the chat, send it, and serve it to the chat only, in parts when asked', async () => {
    const { emeka, adaeze, tobi, group } = await choir();
    const chat = `p:${group.id}:A`;
    const sound = new Uint8Array(4000).map((_, i) => i % 251);
    const up = await call(`/chats/${encodeURIComponent(chat)}/media`, { method: 'POST', cookie: adaeze.cookie, body: sound, headers: { 'content-type': 'audio/webm;codecs=opus' } });
    expect(up.status).toBe(201);
    const { key, type } = await up.json<{ key: string; type: string }>();
    expect(key.startsWith(`chats/${chat}/`)).toBe(true);
    expect((await say(adaeze.cookie, chat, '', { kind: 'voice', media_key: key, media_type: type })).status).toBe(400); // no length
    const voice = (await say(adaeze.cookie, chat, '', { kind: 'voice', media_key: key, media_type: type, duration_ms: 4200 })).body;
    expect(voice).toMatchObject({ kind: 'voice', media_key: key });
    // Another chat's file can't be sent here.
    expect((await say(adaeze.cookie, `g:${group.id}`, '', { kind: 'voice', media_key: key, media_type: type, duration_ms: 4200 })).status).toBe(400);

    const path = `/chat-media/${encodeURIComponent(chat)}/${key.split('/').pop()}`;
    const whole = await call(path, { cookie: emeka.cookie });
    expect(whole.status).toBe(200);
    expect(whole.headers.get('content-type')).toBe('audio/webm;codecs=opus');
    expect((await whole.arrayBuffer()).byteLength).toBe(4000);
    const part = await call(path, { cookie: emeka.cookie, headers: { range: 'bytes=0-1' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 0-1/4000');
    expect(new Uint8Array(await part.arrayBuffer())).toEqual(new Uint8Array([0, 1]));
    expect((await call(path, { cookie: tobi.cookie })).status).toBe(403);
    expect((await call(`/chats/${encodeURIComponent(chat)}/media`, { method: 'POST', cookie: adaeze.cookie, body: 'hi', headers: { 'content-type': 'text/plain' } })).status).toBe(400);

    // Singing a part: the song, and the part sung.
    const song = (await send<{ id: string }>('/songs', 'POST', adaeze.cookie, { title: 'Gloria', solfa: 'S  d :r /m :f |', shared_from_group: group.id, audience: 'group' })).body;
    const up2 = await (await call(`/chats/${encodeURIComponent(chat)}/media`, { method: 'POST', cookie: adaeze.cookie, body: sound, headers: { 'content-type': 'audio/mp4' } })).json<{ key: string }>();
    expect((await say(adaeze.cookie, chat, '', { kind: 'singing', media_key: up2.key, media_type: 'audio/mp4', duration_ms: 30000 })).status).toBe(400); // which song?
    const sung = (await say(adaeze.cookie, chat, 'Is bar 3 right?', { kind: 'singing', media_key: up2.key, media_type: 'audio/mp4', duration_ms: 30000, song_id: song.id })).body;
    expect(sung).toMatchObject({ kind: 'singing', song_title: 'Gloria', part: 'A', body: 'Is bar 3 right?' });

    // Deleted, its file goes.
    await send(`/messages/${voice.id}`, 'DELETE', adaeze.cookie);
    expect((await call(path, { cookie: emeka.cookie })).status).toBe(404);
  });
});

describe('The live connection', () => {
  it('opens for a member, not an outsider, and brings new messages at once', async () => {
    const { emeka, adaeze, tobi, group } = await choir();
    expect((await SELF.fetch(`https://abu.test/api/live?group=${group.id}`, { headers: { upgrade: 'websocket', cookie: tobi.cookie, origin: 'https://abu.test' } })).status).toBe(403);
    const res = await SELF.fetch(`https://abu.test/api/live?group=${group.id}`, { headers: { upgrade: 'websocket', cookie: emeka.cookie, origin: 'https://abu.test' } });
    expect(res.status).toBe(101);
    const ws = res.webSocket!;
    ws.accept();
    const got: unknown[] = [];
    const arrived = new Promise<void>((resolve) =>
      ws.addEventListener('message', (e) => {
        got.push(JSON.parse(e.data as string));
        resolve();
      }),
    );
    const msg = (await say(adaeze.cookie, `g:${group.id}`, 'Live!')).body;
    await Promise.race([arrived, new Promise((r) => setTimeout(r, 3000))]);
    expect(got).toEqual([{ type: 'message', chat_id: `g:${group.id}`, message_id: msg.id }]);
    ws.close();
  });
});

describe('Notifications', () => {
  it('sign a VAPID token the push service can check, and take only known push services', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const jwk = JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey));
    const raw = base64url((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
    const header = await vapidHeader(jwk, raw, 'https://fcm.googleapis.com/fcm/send/abc', Date.UTC(2026, 10, 29));
    const [, token, key] = header.match(/^vapid t=([^,]+), k=(.+)$/)!;
    expect(key).toBe(raw);
    const [head, claims, sig] = token.split('.');
    const fromB64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    expect(JSON.parse(new TextDecoder().decode(fromB64(claims)))).toEqual({ aud: 'https://fcm.googleapis.com', exp: Date.UTC(2026, 10, 29) / 1000 + 12 * 3600, sub: 'https://solfascores.com' });
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, fromB64(sig), new TextEncoder().encode(`${head}.${claims}`))).toBe(true);
    expect(knownPushService('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(knownPushService('https://web.push.apple.com/abc')).toBe(true);
    expect(knownPushService('https://evil.example.com/push')).toBe(false);
    expect(isExpoToken('ExponentPushToken[xXyY123abcDEF456]')).toBe(true);
    expect(isExpoToken('ExponentPushToken[]')).toBe(false);
    expect(isExpoToken('https://fcm.googleapis.com/x')).toBe(false);
  });

  it('keeps and forgets this phone’s subscription', async () => {
    const { adaeze } = await choir();
    expect((await send('/push/subscribe', 'POST', adaeze.cookie, { endpoint: 'https://evil.example.com/x' })).status).toBe(400);
    expect((await send('/push/subscribe', 'POST', adaeze.cookie, { endpoint: 'https://fcm.googleapis.com/fcm/send/adaeze-phone' })).status).toBe(200);
    expect((await send('/push/subscribe', 'DELETE', adaeze.cookie, { endpoint: 'https://fcm.googleapis.com/fcm/send/adaeze-phone' })).status).toBe(200);
    expect((await send<{ key: string | null }>('/push/key', 'GET', adaeze.cookie)).body.key).toMatch(/^B[\w-]{86}$/);
    // A phone's own app: an Expo push token.
    expect((await send('/push/subscribe', 'POST', adaeze.cookie, { expo_token: 'not a token' })).status).toBe(400);
    expect((await send('/push/subscribe', 'POST', adaeze.cookie, { expo_token: 'ExponentPushToken[adaezePhone123456]' })).status).toBe(200);
    expect((await send('/push/subscribe', 'DELETE', adaeze.cookie, { expo_token: 'ExponentPushToken[adaezePhone123456]' })).status).toBe(200);
  });
});
