// Fixes from the review before the colleagues test the app (29 November 2026): codes that can't be guessed, a part
// leader's own part, allowances that hold when asked at the same moment, trending counted by listeners, and chats'
// files and unread counts.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

import { ensureUser } from '../src/domain/groups';
import { refundCover, reserveCover } from '../src/domain/covers';
import { useScan } from '../src/domain/scan';
import { knownPushService } from '../src/push';
import { call, send, signUp } from './helpers';

async function choir() {
  const emeka = await signUp('Emeka Nwosu');
  const group = (await send<{ id: string; invite_code: string }>('/groups', 'POST', emeka.cookie, { name: "St. Mary's Choir", type: 'catholic', part: 'B' })).body;
  const adaeze = await signUp('Adaeze Obi');
  await send('/groups/join', 'POST', adaeze.cookie, { code: group.invite_code, part: 'A' });
  const idOf = async (cookie: string) => (await send<{ profile: { id: string } }>('/me', 'GET', cookie)).body.profile.id;
  return { emeka, adaeze, group, id: { emeka: await idOf(emeka.cookie), adaeze: await idOf(adaeze.cookie) } };
}

describe('Group codes', () => {
  it('are six random letters and digits, and a leader can change one (the old one stops working)', async () => {
    const { emeka, adaeze, group } = await choir();
    expect(group.invite_code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect((await send(`/groups/${group.id}/invite-code`, 'POST', adaeze.cookie)).status).toBe(403);
    const changed = await send<{ invite_code: string }>(`/groups/${group.id}/invite-code`, 'POST', emeka.cookie);
    expect(changed.status).toBe(200);
    expect(changed.body.invite_code).not.toBe(group.invite_code);
    const late = await signUp('Ngozi Okafor');
    expect((await send('/groups/join', 'POST', late.cookie, { code: group.invite_code })).status).toBe(404);
    expect((await send('/groups/join', 'POST', late.cookie, { code: changed.body.invite_code })).status).toBe(200);
  });

  it('take a part name of 12 letters at most', async () => {
    const { group } = await choir();
    const late = await signUp('Ngozi Okafor');
    expect((await send('/groups/join', 'POST', late.cookie, { code: group.invite_code, part: 'A'.repeat(13) })).status).toBe(400);
  });
});

describe('A part leader', () => {
  it('can’t move to another part on their own (a leader moves them)', async () => {
    const { emeka, adaeze, group, id } = await choir();
    expect((await send(`/groups/${group.id}/members/${id.adaeze}`, 'PATCH', emeka.cookie, { role: 'part_leader' })).status).toBe(200);
    expect((await send(`/groups/${group.id}/members/${id.adaeze}`, 'PATCH', adaeze.cookie, { part: 'S' })).status).toBe(403);
    expect((await send(`/groups/${group.id}/members/${id.adaeze}`, 'PATCH', adaeze.cookie, { part: 'A' })).status).toBe(200);
    expect((await send(`/groups/${group.id}/members/${id.adaeze}`, 'PATCH', emeka.cookie, { part: 'S' })).status).toBe(200);
  });
});

describe('Allowances', () => {
  it('hold when many scans are asked for at the same moment', async () => {
    await ensureUser(env.DB, { id: 'race-a', name: 'Racer' });
    const limits = { pages: 3, lines: 100, allPages: 100, allLines: 100 };
    const tries = await Promise.allSettled(Array.from({ length: 8 }, () => useScan(env.DB, 'race-a', 'page', limits)));
    expect(tries.filter((t) => t.status === 'fulfilled').length).toBe(3);
    expect(await env.DB.prepare(`select pages from scan_usage where user_id = 'race-a'`).first('pages')).toBe(3);
  });

  it('hold for covers asked for at the same moment, and give back one the AI couldn’t make', async () => {
    const someone = await signUp('Cover Maker');
    const me = (await send<{ profile: { id: string } }>('/me', 'GET', someone.cookie)).body.profile.id;
    const limits = { mine: 2, all: 100 };
    const tries = await Promise.allSettled(Array.from({ length: 6 }, () => reserveCover(env.DB, me, limits)));
    expect(tries.filter((t) => t.status === 'fulfilled').length).toBe(2);
    await refundCover(env.DB, me);
    await expect(reserveCover(env.DB, me, limits)).resolves.toBeUndefined();
    await expect(reserveCover(env.DB, me, limits)).rejects.toMatchObject({ status: 429 });
  });
});

describe('Chats', () => {
  it('send only a file you sent up yourself, of the right kind, and only once', async () => {
    const { emeka, adaeze, group } = await choir();
    const chat = `p:${group.id}:A`;
    const up = async (cookie: string, type: string) =>
      (await (await call(`/chats/${encodeURIComponent(chat)}/media`, { method: 'POST', cookie, body: new Uint8Array(500), headers: { 'content-type': type } })).json<{ key: string; type: string }>());
    const hers = await up(adaeze.cookie, 'audio/webm');
    const say = (cookie: string, extra: Record<string, unknown>) => send(`/chats/${encodeURIComponent(chat)}/messages`, 'POST', cookie, { body: '', ...extra });
    expect((await say(emeka.cookie, { kind: 'voice', media_key: hers.key, media_type: hers.type, duration_ms: 1000 })).status).toBe(400);
    expect((await say(adaeze.cookie, { kind: 'photo', media_key: hers.key, media_type: 'image/jpeg' })).status).toBe(400);
    expect((await say(adaeze.cookie, { kind: 'voice', media_key: hers.key, media_type: hers.type, duration_ms: 1000 })).status).toBe(201);
    expect((await say(adaeze.cookie, { kind: 'voice', media_key: hers.key, media_type: hers.type, duration_ms: 1000 })).status).toBe(409);
    expect((await say(adaeze.cookie, { kind: 'voice', media_key: `chats/${chat}/../../x.webm`, media_type: 'audio/webm', duration_ms: 1000 })).status).toBe(400);
  });

  it('count nothing from before you joined as unread, and work for a part named with a colon', async () => {
    const { emeka, group } = await choir();
    await send(`/chats/${encodeURIComponent(`g:${group.id}`)}/messages`, 'POST', emeka.cookie, { body: 'Before you came' });
    const late = await signUp('Ngozi Okafor');
    await send('/groups/join', 'POST', late.cookie, { code: group.invite_code, part: 'Sop: 1st' });
    expect((await send<{ total: number }>('/chats/unread', 'GET', late.cookie)).body.total).toBe(0);
    expect((await send(`/chats/${encodeURIComponent(`p:${group.id}:Sop: 1st`)}/messages`, 'POST', late.cookie, { body: 'Firsts here' })).status).toBe(201);
  });

  it('take notification subscriptions only from the browsers’ own push services', () => {
    expect(knownPushService('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(knownPushService('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
    expect(knownPushService('https://wns2-par02p.notify.windows.com/w/?token=abc')).toBe(true);
    expect(knownPushService('https://storage.googleapis.com/some-bucket/x')).toBe(false);
  });
});
