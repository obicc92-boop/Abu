// Songs sung with their words (src/domain/singing.ts; the owner, 3 December 2026: "it has to also pass through the
// admin for each change. So the admin has to approve it again"): queued when live, sung on the owner's Mac (with
// SINGER_TOKEN), heard by everyone once an admin approves, and sung again when the music changes.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

import { asAdmin, call, send, signUp } from './helpers';

const TOKEN = 'test-singer-token-0123456789abcdef0123456789abcdef';
const SATB = 'S  d :r |m :- |\nW  A-bide with me\nA  d :d |d :- |\nT  m :f |s :- |\nB  d :d |d :- |';

interface Singing {
  live: { job: string; tempo: number; lead_in: number; parts: { part: string; key: string }[] } | null;
  job?: { status: string; note: string | null; ahead: number; sung: { parts: { key: string }[] } | null } | null;
}
interface Job {
  song_id: string;
  job: string;
  title: string;
  solfa: string;
  hash: string;
}

const singer = (path: string, init: RequestInit = {}, token = TOKEN) => call(path, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
const take = async () => {
  const r = await singer('/singer/next');
  return r.status === 204 ? null : ((await r.json()) as Job);
};
/** The Mac singing a job: each part's recording, then done. */
async function sing(job: Job, parts = ['S', 'A', 'T', 'B']) {
  const sent = [];
  for (const part of parts) {
    const r = await singer(`/singer/${job.song_id}/${job.job}/${part}`, { method: 'PUT', headers: { 'content-type': 'audio/mp4' }, body: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]) });
    expect(r.status).toBe(200);
    const { key, bytes } = (await r.json()) as { key: string; bytes: number };
    sent.push({ part, key, bytes, seconds: 8.1 });
  }
  return singer(`/singer/${job.song_id}/${job.job}/done`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tempo: 120, lead_in: 0.3, parts: sent }) });
}

describe('Songs sung with their words', () => {
  it('are queued when live, sung on the Mac, and heard once an admin approves them', async () => {
    const admin = await asAdmin();
    const ada = await signUp('Ada Okafor');
    const song = (await send<{ id: string }>('/songs', 'POST', admin.cookie, { title: 'Abide', solfa: SATB, audience: 'everyone' })).body;
    const singing = async (cookie?: string) => (await send<Singing>(`/songs/${song.id}/singing`, 'GET', cookie)).body;
    // Live at once (an admin's): in the queue. Nobody hears anything yet; an admin sees it waiting.
    expect((await singing()).live).toBeNull();
    expect((await singing(admin.cookie)).job).toMatchObject({ status: 'waiting', ahead: 0 });
    expect((await singing(ada.cookie)).job).toBeUndefined();

    // Only the Mac, with its token, takes jobs.
    expect((await singer('/singer/next', {}, 'not-the-token-0123456789abcdef0123456789abcdef')).status).toBe(403);
    expect((await send('/singer/next', 'GET', admin.cookie)).status).toBe(403);
    const job = (await take())!;
    expect(job).toMatchObject({ song_id: song.id, title: 'Abide', solfa: SATB });
    expect(job.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await take()).toBeNull(); // nothing else waiting
    expect((await singing(admin.cookie)).job?.status).toBe('singing');
    // A part of another job, or a part named oddly, isn't kept.
    expect((await singer(`/singer/${song.id}/other-job/S`, { method: 'PUT', body: new Uint8Array([1]) })).status).toBe(409);
    expect((await singer(`/singer/${song.id}/${job.job}/S..`, { method: 'PUT', body: new Uint8Array([1]) })).status).toBe(400);

    // Sung: waiting for an admin, who hears it on the song's page before anyone else.
    expect(((await (await sing(job)).json()) as { stale: boolean }).stale).toBe(false);
    const waiting = await singing(admin.cookie);
    expect(waiting.job?.status).toBe('ready');
    expect(waiting.job?.sung?.parts.map((p) => p.key)).toEqual(['S', 'A', 'T', 'B'].map((p) => `singing/${song.id}/${job.job}/${p}.m4a`));
    expect((await singing()).live).toBeNull();
    expect((await send('/admin/singing', 'GET', admin.cookie)).body).toEqual([expect.objectContaining({ song_id: song.id, title: 'Abide', status: 'ready' })]);

    // Approved: everyone hears it, its parts served as files.
    expect((await send(`/admin/songs/${song.id}/singing/approve`, 'POST', ada.cookie)).status).toBe(403);
    expect((await send(`/admin/songs/${song.id}/singing/approve`, 'POST', admin.cookie)).status).toBe(200);
    const live = (await singing()).live!;
    expect(live).toMatchObject({ job: job.job, tempo: 120, lead_in: 0.3 });
    const file = await call(`/${live.parts[0].key}`);
    expect(file.status).toBe(200);
    expect(file.headers.get('content-type')).toBe('audio/mp4');

    // Sung again with a note (to do better): the one approved plays on until the new one is approved.
    expect((await send(`/admin/songs/${song.id}/singing`, 'POST', admin.cookie, { note: 'Bar 2 of the alto is flat' })).status).toBe(200);
    expect((await singing(admin.cookie)).job).toMatchObject({ status: 'waiting', note: 'Bar 2 of the alto is flat' });
    expect((await singing()).live?.job).toBe(job.job);

    // The music changed: heard no more, and sung again. While it's being sung, a change sends it back again.
    const again = (await take())!;
    await send(`/songs/${song.id}`, 'PATCH', admin.cookie, { solfa: SATB.replace('m :- |', 'm :r |') });
    expect((await singing()).live).toBeNull();
    expect((await singing(admin.cookie)).job).toMatchObject({ status: 'waiting', note: 'The music changed: sung again.' });
    // Its job is no longer the one being sung: its parts aren't kept.
    expect((await singer(`/singer/${song.id}/${again.job}/S`, { method: 'PUT', body: new Uint8Array([1]) })).status).toBe(409);
    const third = (await take())!;
    await send(`/songs/${song.id}`, 'PATCH', admin.cookie, { solfa: SATB.replace('m :- |', 'm :d |') });
    // (Changed after it was taken: the Mac's job is still the one, but its music isn't the song's now.)
    await env.DB.prepare(`update song_singing set status = 'singing', job = ? where song_id = ?`).bind(third.job, song.id).run();
    expect(((await (await sing(third)).json()) as { stale: boolean }).stale).toBe(true);
    expect((await singing(admin.cookie)).job?.status).toBe('waiting');
    // A title changed isn't the music: nothing to sing again.
    const fourth = (await take())!;
    await sing(fourth);
    await send(`/songs/${song.id}`, 'PATCH', admin.cookie, { title: 'Abide with Me' });
    expect((await singing(admin.cookie)).job?.status).toBe('ready');

    // Deleted with the song.
    await send(`/admin/songs/${song.id}/singing/approve`, 'POST', admin.cookie);
    const kept = (await singing()).live!.parts[0].key;
    expect(await env.SHEETS.get(kept)).not.toBeNull();
    expect(await env.SHEETS.get(live.parts[0].key)).toBeNull(); // the first recording, replaced, is gone
    await send(`/songs/${song.id}`, 'DELETE', admin.cookie);
    await new Promise((r) => setTimeout(r, 50));
    expect(await env.SHEETS.get(kept)).toBeNull();
  });

  it('says why a song couldn’t be sung, and is queued when an admin puts a waiting song live', async () => {
    const admin = await asAdmin();
    const emeka = await signUp('Emeka Nwosu');
    const song = (await send<{ id: string }>('/songs', 'POST', emeka.cookie, { title: 'Ekele', solfa: 'S  d :r |m :- |\nW  E-ke-le', audience: 'everyone' })).body;
    expect((await send<Singing>(`/songs/${song.id}/singing`, 'GET', admin.cookie)).body.job).toBeNull();
    await send(`/admin/songs/${song.id}/approve`, 'POST', admin.cookie);
    // (Other songs may be waiting before it.)
    let job = await take();
    while (job && job.song_id !== song.id) job = await take();
    expect(job?.song_id).toBe(song.id);
    if (!job) return;
    const r = await singer(`/singer/${song.id}/${job.job}/failed`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ note: 'Its words aren’t English.' }) });
    expect(r.status).toBe(200);
    expect((await send<Singing>(`/songs/${song.id}/singing`, 'GET', admin.cookie)).body.job).toMatchObject({ status: 'failed', note: 'Its words aren’t English.' });
    expect((await send(`/admin/songs/${song.id}/singing/approve`, 'POST', admin.cookie)).status).toBe(400);
  });
});
