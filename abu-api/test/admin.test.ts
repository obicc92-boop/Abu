// The admin page (src/domain/admin.ts; owner's request, 29 November 2026): a song shared with everyone waits for an
// admin; an admin's own song for everyone is live at once; admins see every song, approve, say no with a note, take
// a live song down, and put their own kept songs live.
import { env } from 'cloudflare:test';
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
    expect((await send<{ admin: { waiting: number } }>('/me', 'GET', admin.cookie)).body.admin).toMatchObject({ waiting: 1 });
    expect(ids((await send<Queue>('/admin/songs', 'GET', admin.cookie)).body.waiting)).toEqual([song.id]);
    expect((await send(`/admin/songs/${song.id}/approve`, 'POST', admin.cookie)).status).toBe(200);
    expect(await library(tobi.cookie)).toContain(song.id);
    expect(await library()).toContain(song.id);
    expect((await send<{ admin: { waiting: number } }>('/me', 'GET', admin.cookie)).body.admin).toMatchObject({ waiting: 0 });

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
    // Not in their library (it lists what members see), but on the admin page, and they can open them.
    expect(await library(admin.cookie)).not.toEqual(expect.arrayContaining([ours.id]));
    expect(await library(admin.cookie)).not.toContain(mine.id);
    expect((await send(`/songs/${mine.id}`, 'GET', admin.cookie)).status).toBe(200);
    expect(ids((await send<Queue>('/admin/songs', 'GET', admin.cookie)).body.kept)).toEqual(expect.arrayContaining([ours.id, mine.id]));
    expect((await send(`/admin/songs/${ours.id}/approve`, 'POST', admin.cookie)).status).toBe(403);
    // Nor edited by them: an admin edits songs shared with everyone only.
    expect((await send(`/songs/${ours.id}`, 'PATCH', admin.cookie, { title: 'Not theirs' })).status).toBe(403);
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

describe('Songs with their original sheet line by line', () => {
  // Library songs come with a picture of each line of their sheet: an admin checks every line against it before the
  // song goes live (owner, 30 November 2026: "there has to be a human check").
  const VERSES = '[Verses]\nSing to the Lord, sing on,\nAlleluia, Amen.';
  const TWO_LINES = `S  d :r /m :f | s :- /- :- |\nW  Sing to the Lord, sing\n\nS  m :r /d :- | r :- /- :- |\nW  Al-le-lu-ia, A-men\n\n${VERSES}`;
  const LINE_1 = 'S  d :r /m :f | s :- /- :- |\nW  Sing to the Lord, sing';
  const LINE_2 = 'S  m :r /d :- | r :- /- :- |\nW  Al-le-lu-ia, A-men';

  it('go live only once every line is checked as it is now', async () => {
    const { emeka, group, admin } = await choir();
    const song = (await send<Song>('/songs', 'POST', emeka.cookie, { title: 'Sing to the Lord', solfa: TWO_LINES, shared_from_group: group.id, audience: 'everyone' })).body;
    for (const line of [1, 2]) {
      const key = `lines/${song.id}/${line}-abc.png`;
      await env.SHEETS.put(key, new Uint8Array([137, 80, 78, 71]), { httpMetadata: { contentType: 'image/png' } });
      await env.DB.prepare('insert into song_line_sheets (song_id, line, sheet_key, width, height) values (?, ?, ?, 1600, 400)').bind(song.id, line, key).run();
    }
    const queued = async () => (await send<{ waiting: (Song & { sheet_lines: number; lines_checked: number })[] }>('/admin/songs', 'GET', admin.cookie)).body.waiting.find((s) => s.id === song.id)!;
    // Its two lines, and its verses after the first as one more to check.
    expect(await queued()).toMatchObject({ sheet_lines: 3, lines_checked: 0 });

    // Its lines and their pictures (by key, as covers are).
    const { lines, verses } = (await send<{ lines: { line: number; key: string; checked: unknown }[]; verses: unknown }>(`/admin/songs/${song.id}/lines`, 'GET', admin.cookie)).body;
    expect(verses).toBeNull();
    expect(lines.map((l) => [l.line, l.checked])).toEqual([
      [1, null],
      [2, null],
    ]);
    expect((await call(`/${lines[0].key}`)).headers.get('content-type')).toBe('image/png');
    expect((await send(`/admin/songs/${song.id}/lines`, 'GET', emeka.cookie)).status).toBe(403);

    // Not yet: a line unchecked, or checked as text the song no longer has.
    expect((await send<{ error: string }>(`/admin/songs/${song.id}/approve`, 'POST', admin.cookie)).body.error).toContain('0 of 3 checked');
    expect((await send(`/admin/songs/${song.id}/lines/1/check`, 'POST', admin.cookie, { text: 'S  d :d |' })).status).toBe(409);
    await send(`/admin/songs/${song.id}/lines/1/check`, 'POST', admin.cookie, { text: LINE_1 });
    await send(`/admin/songs/${song.id}/lines/2/check`, 'POST', admin.cookie, { text: LINE_2 });
    expect(await queued()).toMatchObject({ sheet_lines: 3, lines_checked: 2 });
    // The verses: checked as their block is now.
    expect((await send(`/admin/songs/${song.id}/approve`, 'POST', admin.cookie)).status).toBe(400);
    expect((await send(`/admin/songs/${song.id}/lines/0/check`, 'POST', admin.cookie, { text: '[Verses]\nSomething else' })).status).toBe(409);
    await send(`/admin/songs/${song.id}/lines/0/check`, 'POST', admin.cookie, { text: VERSES });
    expect(await queued()).toMatchObject({ sheet_lines: 3, lines_checked: 3 });

    // A line fixed afterwards is checked again.
    await send(`/songs/${song.id}`, 'PATCH', emeka.cookie, { solfa: TWO_LINES.replace('r :- /- :- |\nW  Al', 'd :- /- :- |\nW  Al') });
    expect(await queued()).toMatchObject({ lines_checked: 2 });
    expect((await send(`/admin/songs/${song.id}/approve`, 'POST', admin.cookie)).status).toBe(400);
    await send(`/admin/songs/${song.id}/lines/2/check`, 'POST', admin.cookie, { text: LINE_2.replace('r :-', 'd :-') });
    await send(`/admin/songs/${song.id}/lines/2/check`, 'DELETE', admin.cookie);
    expect(await queued()).toMatchObject({ lines_checked: 2 });
    await send(`/admin/songs/${song.id}/lines/2/check`, 'POST', admin.cookie, { text: LINE_2.replace('r :-', 'd :-') });
    expect((await send(`/admin/songs/${song.id}/approve`, 'POST', admin.cookie)).status).toBe(200);

    // Deleted with the song.
    await send(`/songs/${song.id}`, 'DELETE', emeka.cookie);
    expect(await env.SHEETS.get(lines[0].key)).toBeNull();
  });

  it('go live from Check the whole sheet, every line, the verses and the accompaniment checked at once', async () => {
    // The owner, 3 December 2026: "another check by the Admin whereby he can have a full view of the solfa sheet…
    // The page can also have publish button so that the Admin can publish from there."
    const { emeka, group, admin } = await choir();
    const song = (await send<Song>('/songs', 'POST', emeka.cookie, { title: 'Whole sheet', solfa: TWO_LINES, shared_from_group: group.id, audience: 'everyone' })).body;
    for (const line of [1, 2]) {
      await env.DB.prepare('insert into song_line_sheets (song_id, line, sheet_key, width, height) values (?, ?, ?, 1600, 400)').bind(song.id, line, `lines/${song.id}/${line}.png`).run();
    }
    await env.DB.prepare(`insert into song_accompaniments (song_id, source, label, instrument, notes) values (?, 'score', 'Organ', 'organ', '[]')`).bind(song.id).run();
    const approve = (whole: unknown, cookie = admin.cookie) => send<{ error?: string }>(`/admin/songs/${song.id}/approve`, 'POST', cookie, { whole });
    const checks = async () => (await env.DB.prepare('select line, checked_by from song_line_checks where song_id = ? order by line').bind(song.id).all<{ line: number; checked_by: string }>()).results;
    const review = async () => (await env.DB.prepare('select review from songs where id = ?').bind(song.id).first<{ review: string }>())!.review;
    const adminId = (await send<{ profile: { id: string } }>('/me', 'GET', admin.cookie)).body.profile.id;

    // A line as the song no longer has it: nothing checked at all.
    expect((await approve([{ line: 1, text: LINE_1 }, { line: 2, text: 'S  d :d |' }, { line: 0, text: VERSES }])).status).toBe(409);
    expect(await checks()).toEqual([]);
    // Not every line: what was given is checked, but it isn't live.
    expect((await approve([{ line: 1, text: LINE_1 }])).body.error).toContain('2 of 4 checked');
    expect(await review()).toBe('pending');
    // Nor a line without a sheet, nor from someone who isn't an admin, nor what isn't a list of lines.
    expect((await approve([{ line: 3, text: LINE_1 }])).status).toBe(404);
    expect((await approve([{ line: 1, text: LINE_1 }, { line: 2, text: LINE_2 }, { line: 0, text: VERSES }], emeka.cookie)).status).toBe(403);
    expect((await approve('everything')).status).toBe(400);

    // Every line and the verses: each checked by the admin as it is now, the organ too, and live.
    expect((await approve([{ line: 1, text: LINE_1 }, { line: 2, text: LINE_2 }, { line: 0, text: VERSES }])).status).toBe(200);
    expect((await checks()).map((c) => c.line)).toEqual([0, 1, 2]);
    expect(new Set((await checks()).map((c) => c.checked_by))).toEqual(new Set([adminId]));
    expect((await env.DB.prepare('select checked_by from song_accompaniments where song_id = ?').bind(song.id).first<{ checked_by: string }>())!.checked_by).toBe(adminId);
    expect(await review()).toBe('approved');
  });

  it('come with a scanned song as it is saved, its lines’ pictures put by whoever can edit it, until it is live', async () => {
    const { emeka, tobi, group, admin } = await choir();
    await send('/me', 'GET', admin.cookie);
    const song = (await send<Song>('/songs', 'POST', emeka.cookie, { title: 'Scanned anthem', solfa: TWO_LINES, shared_from_group: group.id, audience: 'everyone' })).body;
    const put = (line: number, cookie: string, q = 'width=1200&height=300&kind=hand', type = 'image/jpeg') =>
      call(`/songs/${song.id}/lines/${line}?${q}`, { method: 'PUT', cookie, headers: { 'content-type': type }, body: new Uint8Array([255, 216, 255, 1]) });
    expect((await put(1, emeka.cookie)).status).toBe(200);
    expect((await put(2, emeka.cookie)).status).toBe(200);
    expect((await put(1, emeka.cookie, 'width=1200&height=300&kind=nonsense')).status).toBe(400);
    expect((await put(1, emeka.cookie, 'kind=hand')).status).toBe(400);
    expect((await put(1, emeka.cookie, 'width=1200&height=300', 'text/plain')).status).toBe(400);
    expect((await put(1, tobi.cookie)).status).toBe(404); // can't see it
    // Put again, the picture is replaced (the old one deleted).
    const first = (await send<{ lines: { key: string }[] }>(`/admin/songs/${song.id}/lines`, 'GET', admin.cookie)).body.lines[0].key;
    expect((await put(1, emeka.cookie)).status).toBe(200);
    expect(await env.SHEETS.get(first)).toBeNull();
    const { lines } = (await send<{ lines: { line: number; key: string }[] }>(`/admin/songs/${song.id}/lines`, 'GET', admin.cookie)).body;
    expect(lines.map((l) => l.line)).toEqual([1, 2]);
    const kinds = await env.DB.prepare('select kind from song_line_sheets where song_id = ?').bind(song.id).all<{ kind: string }>();
    expect(kinds.results.map((k) => k.kind)).toEqual(['hand', 'hand']);
    // Checked and live: its pictures stay as they were checked.
    await send(`/admin/songs/${song.id}/lines/1/check`, 'POST', admin.cookie, { text: LINE_1 });
    await send(`/admin/songs/${song.id}/lines/2/check`, 'POST', admin.cookie, { text: LINE_2 });
    await send(`/admin/songs/${song.id}/lines/0/check`, 'POST', admin.cookie, { text: VERSES });
    expect((await send(`/admin/songs/${song.id}/approve`, 'POST', admin.cookie)).status).toBe(200);
    expect((await put(1, emeka.cookie)).status).toBe(409);
  });

  it('have their accompaniment listened to as well, before they go live', async () => {
    const { emeka, adaeze, tobi, group, admin } = await choir();
    await send('/me', 'GET', admin.cookie);
    const song = (await send<Song>('/songs', 'POST', emeka.cookie, { title: 'With piano', solfa: TWO_LINES, shared_from_group: group.id, audience: 'everyone' })).body;
    await env.DB.prepare('insert into song_line_sheets (song_id, line, sheet_key, width, height) values (?, 1, ?, 1600, 400)').bind(song.id, `lines/${song.id}/1-a.png`).run();
    const piano = { source: 'score', label: 'Piano', instrument: 'piano', notes: [[0, 2, 0], [0, 2, 4], [2, 1, 7]] };
    // Put by whoever can edit it; a bad one, or an outsider, is refused.
    expect((await send(`/songs/${song.id}/accompaniment`, 'PUT', emeka.cookie, { ...piano, notes: [[0, -1, 0]] })).status).toBe(400);
    expect((await send(`/songs/${song.id}/accompaniment`, 'PUT', tobi.cookie, piano)).status).toBe(404);
    expect((await send(`/songs/${song.id}/accompaniment`, 'PUT', emeka.cookie, piano)).status).toBe(200);
    // Heard by the group meanwhile.
    expect((await send<{ notes: number[][]; checked: boolean }>(`/songs/${song.id}/accompaniment`, 'GET', adaeze.cookie)).body).toMatchObject({ label: 'Piano', checked: false, notes: piano.notes });
    expect((await send<{ layers?: unknown }>(`/songs/${song.id}/accompaniment`, 'GET', adaeze.cookie)).body.layers).toBeUndefined();
    // With layers (Handel's trumpets and timpani over the strings), each on its own sound; a layer that isn't one is refused.
    const layered = { ...piano, label: 'Strings', instrument: 'strings', layers: [{ label: 'Trumpets', instrument: 'trumpet', notes: [[2, 1, 12]] }, { label: 'Timpani', instrument: 'timpani', notes: [[2, 1, -12]] }] };
    expect((await send(`/songs/${song.id}/accompaniment`, 'PUT', emeka.cookie, { ...layered, layers: [{ label: 'Kazoo', instrument: 'kazoo', notes: [[0, 1, 0]] }] })).status).toBe(400);
    expect((await send(`/songs/${song.id}/accompaniment`, 'PUT', emeka.cookie, { ...layered, layers: [{ label: 'Trumpets', instrument: 'trumpet', notes: [] }] })).status).toBe(400);
    expect((await send(`/songs/${song.id}/accompaniment`, 'PUT', emeka.cookie, layered)).status).toBe(200);
    expect((await send(`/songs/${song.id}/accompaniment`, 'GET', adaeze.cookie)).body).toMatchObject({ label: 'Strings', instrument: 'strings', layers: layered.layers });
    // Put again without them: they go.
    expect((await send(`/songs/${song.id}/accompaniment`, 'PUT', emeka.cookie, piano)).status).toBe(200);
    expect((await send<{ layers?: unknown }>(`/songs/${song.id}/accompaniment`, 'GET', adaeze.cookie)).body.layers).toBeUndefined();
    // One more to check: its line, its verses and its accompaniment.
    const queued = async () => (await send<{ waiting: (Song & { sheet_lines: number; lines_checked: number })[] }>('/admin/songs', 'GET', admin.cookie)).body.waiting.find((x) => x.id === song.id)!;
    expect(await queued()).toMatchObject({ sheet_lines: 3, lines_checked: 0 });
    await send(`/admin/songs/${song.id}/lines/1/check`, 'POST', admin.cookie, { text: LINE_1 });
    await send(`/admin/songs/${song.id}/lines/0/check`, 'POST', admin.cookie, { text: VERSES });
    expect((await send<{ error: string }>(`/admin/songs/${song.id}/approve`, 'POST', admin.cookie)).body.error).toContain('2 of 3 checked');
    expect((await send(`/admin/songs/${song.id}/accompaniment/check`, 'POST', emeka.cookie)).status).toBe(403);
    await send(`/admin/songs/${song.id}/accompaniment/check`, 'POST', admin.cookie);
    expect(await queued()).toMatchObject({ lines_checked: 3 });
    expect((await send(`/admin/songs/${song.id}/approve`, 'POST', admin.cookie)).status).toBe(200);
    // Live: heard by anyone; changed only by an admin, who can also turn it off.
    expect((await send(`/songs/${song.id}/accompaniment`, 'GET', undefined)).status).toBe(200);
    expect((await send(`/songs/${song.id}/accompaniment`, 'PUT', emeka.cookie, piano)).status).toBe(403);
    expect((await send(`/songs/${song.id}/accompaniment`, 'DELETE', admin.cookie)).status).toBe(200);
    expect((await send(`/songs/${song.id}/accompaniment`, 'GET', undefined)).status).toBe(404);
  });

  it('have their accompaniment take a correction to the voices it doubled, in the same save', async () => {
    const { admin } = await choir();
    await send('/me', 'GET', admin.cookie);
    // A library song from a staff score with a wrong note (the sopranos' m at beat 3), which its piano doubles; the
    // piano's own bass under it.
    const song = (await send<Song>('/songs', 'POST', admin.cookie, { title: 'From the score', solfa: 'S  d :r :m :f |\nA  d :t1 :d :r |', audience: 'everyone' })).body;
    const piano = { source: 'score', label: 'Piano', instrument: 'piano', notes: [[0, 1, 0], [1, 1, 2], [1, 1, -1], [2, 1, 4], [2, 1, 0], [3, 1, 5], [3, 1, 2], [0, 4, -12]] };
    expect((await send(`/songs/${song.id}/accompaniment`, 'PUT', admin.cookie, piano)).status).toBe(200);
    await send(`/admin/songs/${song.id}/accompaniment/check`, 'POST', admin.cookie);
    // Corrected in the sol-fa (Check line by line's Fix this line saves the song): the piano plays the s too.
    const saved = await send<Song & { accompaniment_followed?: { changed: number; left: number } }>(`/songs/${song.id}`, 'PATCH', admin.cookie, { solfa: 'S  d :r :s :f |\nA  d :t1 :d :r |' });
    expect(saved.status).toBe(200);
    expect(saved.body.accompaniment_followed).toEqual({ changed: 1, left: 0 });
    const acc = (await send<{ notes: number[][]; checked: boolean }>(`/songs/${song.id}/accompaniment`, 'GET', admin.cookie)).body;
    expect(acc.notes.filter((n) => n[0] === 2).map((n) => n[2]).sort((a, b) => a - b)).toEqual([0, 7]);
    expect(acc.notes).toContainEqual([0, 4, -12]);
    // Still the one checked: it plays what the voices now sing.
    expect(acc.checked).toBe(true);
    // A change it didn't double (the title) leaves it, and says nothing.
    const renamed = await send<Song & { accompaniment_followed?: unknown }>(`/songs/${song.id}`, 'PATCH', admin.cookie, { title: 'From the score, corrected' });
    expect(renamed.body.accompaniment_followed).toBeUndefined();
    // Brought back to the version before: the piano follows back.
    const versions = (await send<{ id: string; solfa: string }[]>(`/songs/${song.id}/versions`, 'GET', admin.cookie)).body;
    const first = versions.find((v) => v.solfa.includes(':m :f'))!;
    expect((await send(`/songs/${song.id}/versions/${first.id}/bring-back`, 'POST', admin.cookie)).status).toBe(200);
    const back = (await send<{ notes: number[][] }>(`/songs/${song.id}/accompaniment`, 'GET', admin.cookie)).body;
    expect(back.notes.filter((n) => n[0] === 2).map((n) => n[2]).sort((a, b) => a - b)).toEqual([0, 4]);
  });

  it('are never put live by being saved, even by an admin whose song it is; nor shown on other admins’ Home meanwhile', async () => {
    const { admin, emeka, group } = await choir();
    await send('/me', 'GET', admin.cookie);
    // A library song: the admin's, waiting, with its sheet's lines (as scripts/library-review-upload.py puts it).
    const song = (await send<Song>('/songs', 'POST', admin.cookie, { title: 'Abide with Me', solfa: TWO_LINES, audience: 'everyone' })).body;
    await env.DB.prepare(`update songs set review = 'pending' where id = ?`).bind(song.id).run();
    await env.DB.prepare('insert into song_line_sheets (song_id, line, sheet_key, width, height) values (?, 1, ?, 1600, 400)').bind(song.id, `lines/${song.id}/1-x.png`).run();
    const saved = await send<Song>(`/songs/${song.id}`, 'PATCH', admin.cookie, { solfa: TWO_LINES.replace('Sing to the Lord', 'Sing to the  Lord') });
    expect(saved.body.review).toBe('pending');
    expect(await library()).not.toContain(song.id);
    // An admin's Home shows what members see: someone else's song waiting isn't on it, but on the admin page.
    const theirs = (await send<Song>('/songs', 'POST', emeka.cookie, { title: 'Waiting hymn', solfa: GOOD, shared_from_group: group.id, audience: 'everyone' })).body;
    const home = JSON.stringify((await send('/home', 'GET', admin.cookie)).body);
    expect(home).not.toContain(theirs.id);
    expect(ids((await send<Queue>('/admin/songs', 'GET', admin.cookie)).body.waiting)).toEqual(expect.arrayContaining([song.id, theirs.id]));
  });
});
