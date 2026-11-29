// Deleting your own account (src/domain/account.ts): with your password; a leader of a group with others hands it on
// first; what's yours alone goes, and what you gave a group stays without your name.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

import { call, PASSWORD, send, signUp } from './helpers';

const idOf = async (cookie: string) => (await send<{ profile: { id: string } }>('/me', 'GET', cookie)).body.profile.id;

describe('Deleting your account', () => {
  it('needs your password, and then you, your space and your own songs are gone; what you gave the group stays', async () => {
    const emeka = await signUp('Emeka Nwosu');
    const group = (await send<{ id: string; invite_code: string }>('/groups', 'POST', emeka.cookie, { name: "St. Mary's Choir", type: 'catholic' })).body;
    const adaeze = await signUp('Adaeze Obi');
    await send('/groups/join', 'POST', adaeze.cookie, { code: group.invite_code });
    const ada = await idOf(adaeze.cookie);
    const mine = (await send<{ id: string }>('/songs', 'POST', adaeze.cookie, { title: 'Only mine', solfa: 'S  d :r /m :f |', audience: 'me' })).body;
    const ours = (await send<{ id: string }>('/songs', 'POST', adaeze.cookie, { title: 'For the choir', solfa: 'S  d :r /m :f |', shared_from_group: group.id, audience: 'group' })).body;
    await send(`/chats/${encodeURIComponent(`g:${group.id}`)}/messages`, 'POST', adaeze.cookie, { body: 'Hello all' });

    expect((await send('/me/delete', 'POST', adaeze.cookie, { password: 'not-my-password' })).status).toBe(403);
    expect((await send('/me/delete', 'POST', adaeze.cookie, {})).status).toBe(400);
    expect((await send('/me/delete', 'POST', adaeze.cookie, { password: PASSWORD })).status).toBe(200);

    // Signed out everywhere, and can't sign in again.
    expect((await send('/me', 'GET', adaeze.cookie)).status).toBe(401);
    expect((await call('/auth/sign-in/email', { method: 'POST', body: JSON.stringify({ email: adaeze.email, password: PASSWORD }) })).status).toBe(401);
    expect(await env.DB.prepare('select count(*) as n from profiles where id = ?').bind(ada).first('n')).toBe(0);
    expect(await env.DB.prepare(`select count(*) as n from groups where type = 'personal' and created_by = ?`).bind(ada).first('n')).toBe(0);
    // Her own song is gone; the choir's stays, without her name; her message stays in the group chat.
    expect((await send('/songs/' + mine.id, 'GET', emeka.cookie)).status).toBe(404);
    expect((await send<{ title: string; shared_by: string | null }>('/songs/' + ours.id, 'GET', emeka.cookie)).body).toMatchObject({ title: 'For the choir', shared_by: null });
    const said = (await send<{ body: string; sender_name: string | null }[]>(`/chats/${encodeURIComponent(`g:${group.id}`)}/messages`, 'GET', emeka.cookie)).body;
    expect(said.map((m) => [m.body, m.sender_name])).toEqual([['Hello all', null]]);
    expect((await send<{ user_id: string }[]>(`/groups/${group.id}/members`, 'GET', emeka.cookie)).body.map((m) => m.user_id)).not.toContain(ada);
  });

  it('asks a leader of a group with others to make someone else a leader first; a group with nobody else goes too', async () => {
    const emeka = await signUp('Emeka Nwosu');
    const group = (await send<{ id: string; invite_code: string }>('/groups', 'POST', emeka.cookie, { name: "St. Mary's Choir", type: 'catholic' })).body;
    const solo = (await send<{ id: string }>('/groups', 'POST', emeka.cookie, { name: 'Just a trio', type: 'band' })).body;
    const adaeze = await signUp('Adaeze Obi');
    await send('/groups/join', 'POST', adaeze.cookie, { code: group.invite_code });
    const refused = await send<{ error: string }>('/me/delete', 'POST', emeka.cookie, { password: PASSWORD });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toContain("You lead St. Mary's Choir");
    await send(`/groups/${group.id}/members/${await idOf(adaeze.cookie)}`, 'PATCH', emeka.cookie, { role: 'leader' });
    expect((await send('/me/delete', 'POST', emeka.cookie, { password: PASSWORD })).status).toBe(200);
    expect(await env.DB.prepare('select count(*) as n from groups where id = ?').bind(solo.id).first('n')).toBe(0);
    expect(await env.DB.prepare('select count(*) as n from groups where id = ?').bind(group.id).first('n')).toBe(1);
  });
});
