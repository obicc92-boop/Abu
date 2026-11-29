// The admin page (src/domain/admin.ts; owner's request, 29 November 2026): a song shared with everyone waits for an
// admin; an admin's own song for everyone is live at once; admins see every song, approve, say no with a note, take
// a live song down, and put their own kept songs live.
import { describe, expect, it } from 'vitest';

import { asAdmin, call, send, signUp } from './helpers';

const GOOD = 'S  d :r /m :f | s :- /- :- |';

interface Song {
  id: string;
  title: string;
  audience: string;
  review: string | null;
  review_note: string | null;
}
interface Queue {
  waiting: Song[];
  yours: Song[];
  declined: Song[];
  live: Song[];
  kept: Song[];
}

async function choir() {
  const emeka = await signUp('Emeka Nwosu');
  const group = (await send<{ id: string; invite_code: string }>('/groups', 'POST', emeka.cookie, { name: "St. Mary's Choir", type: 'catholic', part: 'B' })).body;
  const adaeze = await signUp('Adaeze Obi');
  await send('/groups/join', 'POST', adaeze.cookie, { code: group.invite_code, part: 'A' });
  const tobi = await signUp('Tobi Adeyemi');
  const admin = await asAdmin();
  return { emeka, adaeze, tobi, group, admin };
}

const ids = (list: { id: string }[]) => list.map((s) => s.id);
const library = async (cookie?: string) => ids((await send<Song[]>('/songs', 'GET', cookie)).body);

describe('Songs shared with everyone', () => {
  it('wait for an admin, seen meanwhile by their group only, then go live', async () => {
    const { emeka, adaeze, tobi, group, admin } = await choir();
    const song = (await send<Song>('/songs', 'POST', emeka.cookie, { title: 'Gloria', solfa: GOOD, shared_from_group: group.id, audience: 'everyone' })).body;
    expect(song).toMatchObject({ audience: 'everyone', review: 'pending' });
    expect(await library(emeka.cookie)).toContain(song.id);
    expect(await library(adaeze.cookie)).toContain(song.id); // the group
    expect(await library(tobi.cookie)).not.toContain(song.id);
    expect(await library()).not.toContain(song.id); // signed out
    expect((await send(`/songs/${song.id}`, 'GET', tobi.cookie)).status).toBe(404);

    // Not an admin: no admin page, no approving.
    expect((await send('/admin/songs', 'GET', emeka.cookie)).status).toBe(403);
    expect((await send(`/admin/songs/${song.id}/approve`, 'POST', emeka.cookie)).status).toBe(403);
    expect((await send<{ admin: unknown }>('/me', 'GET', emeka.cookie)).body.admin).toBeNull();

    // The admin: told how many wait, sees it, approves it.
    expect((await send<{ admin: { waiting: number } }>('/me', 'GET', admin.cookie)).body.admin).toEqual({ waiting: 1 });
    expect(ids((await send<Queue>('/admin/songs', 'GET', admin.cookie)).body.waiting)).toEqual([song.id]);
    expect((await send(`/admin/songs/${song.id}/approve`, 'POST', admin.cookie)).status).toBe(200);
    expect(await library(tobi.cookie)).toContain(song.id);
    expect(await library()).toContain(song.id);
    expect((await send<{ admin: { waiting: number } }>('/me', 'GET', admin.cookie)).body.admin).toEqual({ waiting: 0 });

    // Changing a live song keeps it live; taking it down puts it back with its group, with the admin's note.
    expect((await send<Song>(`/songs/${song.id}`, 'PATCH', emeka.cookie, { title: 'Gloria in excelsis' })).body.review).toBe('approved');
    expect((await send(`/admin/songs/${song.id}/decline`, 'POST', admin.cookie, { note: '  Bar 3 has a wrong   note ' })).status).toBe(200);
    expect(await library(tobi.cookie)).not.toContain(song.id);
    expect((await send<Song>(`/songs/${song.id}`, 'GET', emeka.cookie)).body).toMatchObject({ review: 'declined', review_note: 'Bar 3 has a wrong note' });
    // Fixed, it waits for an admin again.
    expect((await send<Song>(`/songs/${song.id}`, 'PATCH', emeka.cookie, { solfa: 'S  d :r /m :f | s :- /m :- |' })).body).toMatchObject({ review: 'pending', review_note: null });
  });

  it('says no with a note, and keeps the song its group’s', async () => {
    const { emeka, adaeze, tobi, group, admin } = await choir();
    const song = (await send<Song>('/songs', 'POST', emeka.cookie, { title: 'Sanctus', solfa: GOOD, shared_from_group: group.id, audience: 'everyone' })).body;
    expect((await send(`/admin/songs/${song.id}/decline`, 'POST', admin.cookie, { note: 'The words are missing.' })).status).toBe(200);
    expect(await library(adaeze.cookie)).toContain(song.id);
    expect(await library(tobi.cookie)).not.toContain(song.id);
    const queue = (await send<Queue>('/admin/songs', 'GET', admin.cookie)).body;
    expect(queue.declined.find((s) => s.id === song.id)?.review_note).toBe('The words are missing.');
    expect(ids(queue.waiting)).not.toContain(song.id);
  });
});

describe('An admin’s own songs', () => {
  it('are live as they’re saved for everyone; kept ones are put live from the admin page', async () => {
    const { tobi, admin } = await choir();
    const open = (await send<Song>('/songs', 'POST', admin.cookie, { title: 'Ave Maria', solfa: GOOD, audience: 'everyone' })).body;
    expect(open.review).toBe('approved');
    expect(await library(tobi.cookie)).toContain(open.id);

    const draft = (await send<Song>('/songs', 'POST', admin.cookie, { title: 'Agnus Dei', solfa: GOOD, audience: 'me' })).body;
    expect(draft.review).toBeNull();
    const queue = (await send<Queue>('/admin/songs', 'GET', admin.cookie)).body;
    expect(ids(queue.yours)).toContain(draft.id);
    expect(ids(queue.live)).toContain(open.id);
    expect((await send(`/admin/songs/${draft.id}/approve`, 'POST', admin.cookie)).status).toBe(200);
    expect((await send<Song>(`/songs/${draft.id}`, 'GET', tobi.cookie)).body).toMatchObject({ audience: 'everyone', review: 'approved' });

    // Taken down, it stays down when changed, until put live again.
    await send(`/admin/songs/${draft.id}/decline`, 'POST', admin.cookie, {});
    expect((await send<Song>(`/songs/${draft.id}`, 'PATCH', admin.cookie, { title: 'Agnus Dei (Missa Igbo)' })).body.review).toBe('declined');
    expect(await library(tobi.cookie)).not.toContain(draft.id);
  });
});

describe('Songs others keep to themselves or their group', () => {
  it('are seen by admins, never put live by them', async () => {
    const { emeka, tobi, group, admin } = await choir();
    const ours = (await send<Song>('/songs', 'POST', emeka.cookie, { title: 'Our anthem', solfa: GOOD, shared_from_group: group.id, audience: 'group' })).body;
    const mine = (await send<Song>('/songs', 'POST', tobi.cookie, { title: 'My own draft', solfa: GOOD, audience: 'me' })).body;
    expect(ours.review).toBeNull();
    await send('/me', 'GET', admin.cookie);
    expect(await library(admin.cookie)).toEqual(expect.arrayContaining([ours.id, mine.id]));
    expect((await send(`/songs/${mine.id}`, 'GET', admin.cookie)).status).toBe(200);
    expect(ids((await send<Queue>('/admin/songs', 'GET', admin.cookie)).body.kept)).toEqual(expect.arrayContaining([ours.id, mine.id]));
    expect((await send(`/admin/songs/${ours.id}/approve`, 'POST', admin.cookie)).status).toBe(403);
    expect((await send(`/admin/songs/${mine.id}/decline`, 'POST', admin.cookie, {})).status).toBe(400);
    expect(await library(tobi.cookie)).not.toContain(ours.id);
  });

  it('are not an admin’s to see once they’re no longer named one', async () => {
    const { tobi } = await choir();
    const mine = (await send<Song>('/songs', 'POST', tobi.cookie, { title: 'Private', solfa: GOOD, audience: 'me' })).body;
    const notAdmin = await signUp('Kelechi Eze');
    await send('/me', 'GET', notAdmin.cookie);
    expect((await call(`/songs/${mine.id}`, { cookie: notAdmin.cookie })).status).toBe(404);
  });
});
