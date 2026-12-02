// Changes to a song live for everyone go through the group's creator (owner, 29 November 2026: "The edit should go
// through the group creator"): src/domain/song-edits.ts, and editSong in src/domain/songs.ts.
import { describe, expect, it } from 'vitest';

import { asAdmin, call, publish, send, signUp } from './helpers';

interface Song {
  id: string;
  title: string;
  solfa: string;
  updated_by: string | null;
  proposed?: { to: string };
}
interface Edit {
  stage?: string;
  id: string;
  status: string;
  title: string;
  note: string | null;
  proposed_by_name: string;
}
interface Edits {
  to_approve: Edit[];
  mine: Edit | null;
  approver: string | null;
}

async function choirWithLiveSong() {
  const emeka = await signUp('Emeka Nwosu');
  const group = (await send<{ id: string; invite_code: string }>('/groups', 'POST', emeka.cookie, { name: "St. Mary's Choir", type: 'catholic', part: 'B' })).body;
  const adaeze = await signUp('Adaeze Obi');
  await send('/groups/join', 'POST', adaeze.cookie, { code: group.invite_code, part: 'A' });
  const idOf = async (cookie: string) => (await send<{ profile: { id: string } }>('/me', 'GET', cookie)).body.profile.id;
  const song = (await send<Song>('/songs', 'POST', adaeze.cookie, { title: 'Gloria', solfa: 'S  d :r /m :f |', shared_from_group: group.id, audience: 'everyone' })).body;
  await publish(song.id);
  return { emeka, adaeze, group, song, id: { emeka: await idOf(emeka.cookie), adaeze: await idOf(adaeze.cookie) } };
}
const edits = async (cookie: string, songId: string) => (await send<Edits>(`/songs/${songId}/edits`, 'GET', cookie)).body;

describe('A change to a song live for everyone', () => {
  it('waits for the group’s creator, who sees it, puts it in as its writer’s save, or says no with a note', async () => {
    const { emeka, adaeze, group, song, id } = await choirWithLiveSong();
    expect((await send<{ edits_go_to: string | null }>(`/songs/${song.id}/me`, 'GET', adaeze.cookie)).body.edits_go_to).toBe('Emeka Nwosu');
    // Live for everyone: even the creator's own changes wait, for an admin.
    expect((await send<{ edits_go_to: string | null }>(`/songs/${song.id}/me`, 'GET', emeka.cookie)).body.edits_go_to).toBe('an admin');

    // Adaeze shared it, but it's live: her change waits, and the song stays as it was.
    const sent = await send<Song>(`/songs/${song.id}`, 'PATCH', adaeze.cookie, { solfa: 'S  d :d /r :r |' });
    expect(sent.status).toBe(200);
    expect(sent.body.proposed).toEqual({ to: 'Emeka Nwosu' });
    expect((await send<Song>(`/songs/${song.id}`, 'GET', undefined)).body.solfa).toBe('S  d :r /m :f |');
    expect((await edits(adaeze.cookie, song.id)).mine).toMatchObject({ status: 'pending' });
    expect((await edits(adaeze.cookie, song.id)).to_approve).toEqual([]);
    // A first sheet goes on, but only Emeka changes it after.
    const sheet = (type: string) => call(`/songs/${song.id}/sheet`, { method: 'PUT', cookie: adaeze.cookie, body: new Uint8Array([1, 2, 3]), headers: { 'content-type': type } });
    expect((await sheet('image/png')).status).toBe(200);
    expect((await sheet('image/jpeg')).status).toBe(403);

    // Emeka sees it on the song and in his To do, and says yes: it goes on to the admins, the song as it was.
    const his = await edits(emeka.cookie, song.id);
    expect(his.to_approve.map((e) => e.proposed_by_name)).toEqual(['Adaeze Obi']);
    const todo = (await send<{ kind: string; count: number; song_id?: string }[]>(`/groups/${group.id}/todo`, 'GET', emeka.cookie)).body;
    expect(todo.find((t) => t.kind === 'edits')).toMatchObject({ count: 1, song_id: song.id });
    expect((await send(`/song-edits/${his.to_approve[0].id}/approve`, 'POST', adaeze.cookie)).status).toBe(403);
    const passed = await send<Song>(`/song-edits/${his.to_approve[0].id}/approve`, 'POST', emeka.cookie);
    expect(passed.status).toBe(200);
    expect((await send<Song>(`/songs/${song.id}`, 'GET', undefined)).body.solfa).toBe('S  d :r /m :f |');
    expect((await edits(emeka.cookie, song.id)).to_approve).toEqual([]);
    expect((await edits(adaeze.cookie, song.id)).mine).toMatchObject({ status: 'pending', stage: 'admin', passed_by_name: 'Emeka Nwosu' });
    expect((await edits(adaeze.cookie, song.id)).approver).toBe('an admin');
    expect((await send(`/song-edits/${his.to_approve[0].id}/approve`, 'POST', emeka.cookie)).status).toBe(403);

    // An admin sees it on the admin page, and puts it live: as Adaeze's save.
    const admin = await asAdmin();
    await send('/me', 'GET', admin.cookie);
    const queue = (await send<{ changes: { id: string; song_title: string; passed_by_name: string }[] }>('/admin/songs', 'GET', admin.cookie)).body;
    expect(queue.changes).toEqual([expect.objectContaining({ id: his.to_approve[0].id, song_title: 'Gloria', passed_by_name: 'Emeka Nwosu' })]);
    expect((await send<{ admin: { waiting: number } }>('/me', 'GET', admin.cookie)).body.admin).toMatchObject({ waiting: 1 });
    expect((await edits(admin.cookie, song.id)).to_approve.map((e) => e.id)).toEqual([his.to_approve[0].id]);
    const approved = await send<Song>(`/song-edits/${his.to_approve[0].id}/approve`, 'POST', admin.cookie);
    expect(approved.status).toBe(200);
    expect(approved.body).toMatchObject({ solfa: 'S  d :d /r :r |', updated_by: id.adaeze, review: 'approved' });
    expect((await send<unknown[]>(`/songs/${song.id}/versions`, 'GET', emeka.cookie)).body).toHaveLength(1);
    expect((await edits(adaeze.cookie, song.id)).mine).toBeNull();

    // Another, said no to with a note she sees.
    await send(`/songs/${song.id}`, 'PATCH', adaeze.cookie, { title: 'Gloria in excelsis' });
    const next = (await edits(emeka.cookie, song.id)).to_approve[0];
    expect((await send(`/song-edits/${next.id}/decline`, 'POST', emeka.cookie, { note: 'Keep the short title' })).status).toBe(200);
    expect((await edits(adaeze.cookie, song.id)).mine).toMatchObject({ status: 'declined', note: 'Keep the short title' });
    expect((await send<Song>(`/songs/${song.id}`, 'GET', undefined)).body.title).toBe('Gloria');
    // She puts the note away.
    expect((await send(`/song-edits/${next.id}`, 'DELETE', adaeze.cookie)).status).toBe(200);
    expect((await edits(adaeze.cookie, song.id)).mine).toBeNull();

    // The creator's own change waits for an admin; an admin's goes in at once.
    const own = await send<Song>(`/songs/${song.id}`, 'PATCH', emeka.cookie, { title: 'Gloria (Mass of the Angels)' });
    expect(own.body).toMatchObject({ title: 'Gloria', proposed: { to: 'an admin' } });
    const theirs = (await edits(admin.cookie, song.id)).to_approve;
    expect(theirs.map((e) => [e.title, e.stage])).toEqual([['Gloria (Mass of the Angels)', 'admin']]);
    expect((await send(`/song-edits/${theirs[0].id}/decline`, 'POST', emeka.cookie, {})).status).toBe(403);
    expect((await send(`/song-edits/${theirs[0].id}/decline`, 'POST', admin.cookie, { note: 'Keep it short' })).status).toBe(200);
    expect((await edits(emeka.cookie, song.id)).mine).toMatchObject({ status: 'declined', note: 'Keep it short' });
    expect((await send<Song>(`/songs/${song.id}`, 'PATCH', admin.cookie, { composer: 'Plainchant' })).body).toMatchObject({ composer: 'Plainchant', review: 'approved' });
  });

  it('can be taken back while it waits; a newer one from the same person replaces it', async () => {
    const { emeka, adaeze, song } = await choirWithLiveSong();
    await send(`/songs/${song.id}`, 'PATCH', adaeze.cookie, { title: 'One' });
    await send(`/songs/${song.id}`, 'PATCH', adaeze.cookie, { title: 'Two' });
    const waiting = (await edits(emeka.cookie, song.id)).to_approve;
    expect(waiting.map((e) => e.title)).toEqual(['Two']);
    expect((await send(`/song-edits/${waiting[0].id}`, 'DELETE', emeka.cookie)).status).toBe(403);
    expect((await send(`/song-edits/${waiting[0].id}`, 'DELETE', adaeze.cookie)).status).toBe(200);
    expect((await edits(emeka.cookie, song.id)).to_approve).toEqual([]);
  });

  it('goes to the group’s leaders once its creator is no longer one', async () => {
    const { emeka, adaeze, group, song, id } = await choirWithLiveSong();
    // Emeka makes Adaeze a leader and steps down himself.
    await send(`/groups/${group.id}/members/${id.adaeze}`, 'PATCH', emeka.cookie, { role: 'leader' });
    await send(`/groups/${group.id}/members/${id.emeka}`, 'PATCH', adaeze.cookie, { role: 'member' });
    expect((await send<{ edits_go_to: string | null }>(`/songs/${song.id}/me`, 'GET', emeka.cookie)).body.edits_go_to).toBe('Adaeze Obi');
    // Now a leader herself, her own change to the live song waits for an admin.
    expect((await send<Song>(`/songs/${song.id}`, 'PATCH', adaeze.cookie, { title: 'Straight in' })).body).toMatchObject({ title: 'Gloria', proposed: { to: 'an admin' } });
  });

  it('is needed for songs kept to the group too, and tells the creator, then the writer', async () => {
    const emeka = await signUp('Emeka Nwosu');
    const group = (await send<{ id: string; invite_code: string }>('/groups', 'POST', emeka.cookie, { name: "St. Mary's Choir", type: 'catholic' })).body;
    const adaeze = await signUp('Adaeze Obi');
    await send('/groups/join', 'POST', adaeze.cookie, { code: group.invite_code });
    const song = (await send<Song>('/songs', 'POST', adaeze.cookie, { title: 'Ours', solfa: 'S  d :r /m :f |', shared_from_group: group.id, audience: 'group' })).body;
    // A sheet for a song with none yet goes on at once (the editor sends it just after saving a new song).
    const sheet = (type: string) => call(`/songs/${song.id}/sheet`, { method: 'PUT', cookie: adaeze.cookie, body: new Uint8Array([1, 2, 3]), headers: { 'content-type': type } });
    expect((await sheet('image/png')).status).toBe(200);
    expect((await sheet('image/jpeg')).status).toBe(403);

    const changed = await send<Song>(`/songs/${song.id}`, 'PATCH', adaeze.cookie, { title: 'Ours, changed' });
    expect(changed.body).toMatchObject({ title: 'Ours', proposed: { to: 'Emeka Nwosu' } });
    // Emeka is told: his service worker, asking what's new, gets it.
    const latest = (await send<{ alerts: { title: string; body: string; url: string }[] }>('/push/latest', 'GET', emeka.cookie)).body;
    expect(latest.alerts[0]).toEqual(expect.objectContaining({ title: 'A change to “Ours”', body: 'Adaeze Obi suggested a change. Look at it, then put it in or say no.', url: `/song/${song.id}` }));
    expect((await send<{ alerts: unknown[] }>('/push/latest', 'GET', adaeze.cookie)).body.alerts).toEqual([]);

    const edit = (await edits(emeka.cookie, song.id)).to_approve[0];
    await send(`/song-edits/${edit.id}/decline`, 'POST', emeka.cookie, { note: 'Not yet' });
    expect((await send<{ alerts: { body: string }[] }>('/push/latest', 'GET', adaeze.cookie)).body.alerts[0].body).toBe('Emeka Nwosu said no: “Not yet”');
    await send(`/songs/${song.id}`, 'PATCH', adaeze.cookie, { title: 'Ours, again' });
    await send(`/song-edits/${(await edits(emeka.cookie, song.id)).to_approve[0].id}/approve`, 'POST', emeka.cookie);
    expect((await send<{ alerts: { title: string }[] }>('/push/latest', 'GET', adaeze.cookie)).body.alerts[0].title).toBe('Your change to “Ours, again” is in');
  });

  it('isn’t needed for a song kept to its sharer', async () => {
    const emeka = await signUp('Emeka Nwosu');
    const group = (await send<{ id: string; invite_code: string }>('/groups', 'POST', emeka.cookie, { name: "St. Mary's Choir", type: 'catholic' })).body;
    const adaeze = await signUp('Adaeze Obi');
    await send('/groups/join', 'POST', adaeze.cookie, { code: group.invite_code });
    const song = (await send<Song>('/songs', 'POST', adaeze.cookie, { title: 'Mine', solfa: 'S  d :r /m :f |', shared_from_group: group.id, audience: 'me' })).body;
    expect((await send<Song>(`/songs/${song.id}`, 'PATCH', adaeze.cookie, { title: 'Mine, changed' })).body).toMatchObject({ title: 'Mine, changed' });
  });
});
