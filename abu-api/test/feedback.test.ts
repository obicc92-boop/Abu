// Feedback on SolfaScores (src/domain/feedback.ts; the owner, 2 December 2026: "a feedback channel on the project…
// write comments and drop audio as feedback… compile the feedbacks at a place so we don't lose it"; and "the feedback
// is only meant for the admin to see it"): anyone signed in posts (words, a voice note, photos); only its writer and
// the admins see it, its files and its replies; an admin marks it done; its writer or an admin deletes it; the admins
// are told of each post, its writer of each reply and when it's done.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

import { asAdmin, call, send, signUp } from './helpers';

interface Post {
  id: string;
  author: { id: string; name: string } | null;
  body: string;
  voice: { key: string; ms: number } | null;
  photos: { key: string; width: number | null; height: number | null }[];
  song: { id: string; title: string } | null;
  status: 'open' | 'done';
  done: { by: string | null; at: string } | null;
  replies: { id: string; body: string; voice: { key: string; ms: number } | null; author: { name: string } | null }[];
}

/** A file sent up for a post, as the app sends a recording or photo. */
async function upload(cookie: string, type: string, bytes = new Uint8Array([1, 2, 3, 4])) {
  const res = await call('/feedback/media', { method: 'POST', cookie, body: bytes, headers: { 'content-type': type } });
  return { status: res.status, body: (await res.json()) as { key: string; error?: string } };
}

describe('Feedback', () => {
  it('is posted with words, a voice note and photos, and seen by its writer and the admins, not by anyone else', async () => {
    const ada = await signUp('Adaeze Obi');
    const chidi = await signUp('Chidi Eze');
    const admin = await asAdmin();
    const voice = (await upload(ada.cookie, 'audio/webm')).body.key;
    const photo = (await upload(ada.cookie, 'image/jpeg')).body.key;
    expect(voice).toMatch(/^feedback\/.+\.webm$/);
    const posted = await send<Post>('/feedback', 'POST', ada.cookie, { body: 'The pause in Adoramus is missing', voice_key: voice, voice_ms: 4200, photos: [{ key: photo, width: 1080, height: 2340 }] });
    expect(posted.status).toBe(201);
    expect(posted.body).toMatchObject({ body: 'The pause in Adoramus is missing', voice: { key: voice, ms: 4200 }, photos: [{ key: photo, width: 1080, height: 2340 }], status: 'open', author: { name: 'Adaeze Obi' } });
    // Its writer and the admins see it, and its files.
    for (const who of [ada, admin]) {
      expect((await send<Post[]>('/feedback', 'GET', who.cookie)).body.map((p) => p.id)).toContain(posted.body.id);
      const file = await call(`/feedback-media/${voice.replace(/^feedback\//, '')}`, { cookie: who.cookie });
      expect(file.status).toBe(200);
      expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]));
    }
    // Not anyone else, whatever they ask for: not the post, its voice note or its photo.
    for (const show of ['all', 'open', 'done', 'mine']) expect((await send<Post[]>(`/feedback?show=${show}`, 'GET', chidi.cookie)).body.map((p) => p.id)).not.toContain(posted.body.id);
    expect((await call(`/feedback-media/${voice.replace(/^feedback\//, '')}`, { cookie: chidi.cookie })).status).toBe(404);
    expect((await call(`/feedback-media/${photo.replace(/^feedback\//, '')}`, { cookie: chidi.cookie })).status).toBe(404);
    // Not someone signed out.
    expect((await send('/feedback', 'GET', undefined)).status).toBe(401);
    expect((await call(`/feedback-media/${voice.replace(/^feedback\//, '')}`)).status).toBe(401);
  });

  it('refuses an empty post, too many photos, and someone else’s files', async () => {
    const ada = await signUp('Adaeze Obi');
    const chidi = await signUp('Chidi Eze');
    expect((await send('/feedback', 'POST', ada.cookie, { body: '   ' })).status).toBe(400);
    const theirs = (await upload(chidi.cookie, 'audio/webm')).body.key;
    expect((await send('/feedback', 'POST', ada.cookie, { body: 'Hi', voice_key: theirs })).status).toBe(400);
    const mine = (await upload(ada.cookie, 'image/png')).body.key;
    expect((await send('/feedback', 'POST', ada.cookie, { photos: Array(5).fill({ key: mine }) })).status).toBe(400);
    expect((await upload(ada.cookie, 'application/pdf')).status).toBe(400);
    // A key never sent up.
    expect((await send('/feedback', 'POST', ada.cookie, { voice_key: 'feedback/nobody/x.webm' })).status).toBe(400);
  });

  it('takes replies, tells the admins of a post and its writer of a reply and of being done', async () => {
    const ada = await signUp('Adaeze Obi');
    const chidi = await signUp('Chidi Eze');
    const admin = await asAdmin();
    await send('/me', 'GET', admin.cookie);
    const post = (await send<Post>('/feedback', 'POST', ada.cookie, { body: 'Can the sheet open inside the app?' })).body;
    // Someone else can't reply to it; an admin can, with a voice note its writer can hear; and its writer can again.
    expect((await send(`/feedback/${post.id}/replies`, 'POST', chidi.cookie, { body: 'Same here' })).status).toBe(404);
    const said = (await upload(admin.cookie, 'audio/webm')).body.key;
    const replied = await send<Post>(`/feedback/${post.id}/replies`, 'POST', admin.cookie, { body: 'We’re on it', voice_key: said, voice_ms: 3000 });
    expect(replied.status).toBe(201);
    expect((await call(`/feedback-media/${said.replace(/^feedback\//, '')}`, { cookie: ada.cookie })).status).toBe(200);
    expect((await call(`/feedback-media/${said.replace(/^feedback\//, '')}`, { cookie: chidi.cookie })).status).toBe(404);
    expect((await send<Post>(`/feedback/${post.id}/replies`, 'POST', ada.cookie, { body: 'Thank you' })).body.replies.map((r) => [r.author?.name, r.body])).toEqual([
      ['Admin', 'We’re on it'],
      ['Adaeze Obi', 'Thank you'],
    ]);
    // Only an admin marks it done.
    expect((await send(`/feedback/${post.id}/status`, 'POST', chidi.cookie, { status: 'done' })).status).toBe(403);
    const done = await send<Post>(`/feedback/${post.id}/status`, 'POST', admin.cookie, { status: 'done' });
    expect(done.body).toMatchObject({ status: 'done', done: { by: 'Admin' } });
    expect((await send<Post[]>('/feedback?show=done', 'GET', ada.cookie)).body.map((p) => p.id)).toContain(post.id);
    expect((await send<Post[]>('/feedback?show=open', 'GET', ada.cookie)).body.map((p) => p.id)).not.toContain(post.id);
    expect((await send<Post[]>('/feedback?show=mine', 'GET', chidi.cookie)).body.map((p) => p.id)).not.toContain(post.id);
    // The alerts, once the answers have gone.
    await new Promise((r) => setTimeout(r, 50));
    const titles = async (cookie: string) => (await send<{ alerts: { title: string }[] }>('/alerts', 'GET', cookie)).body.alerts.map((a) => a.title);
    expect(await titles(admin.cookie)).toEqual(expect.arrayContaining(['Feedback from Adaeze Obi', 'Adaeze Obi replied to feedback']));
    expect(await titles(ada.cookie)).toEqual(expect.arrayContaining(['Admin replied to feedback', 'Your feedback is done']));
    expect(await titles(chidi.cookie)).toEqual([]);
    // The admins see how many are open.
    const me = await send<{ admin: { feedback: number } }>('/me', 'GET', admin.cookie);
    expect(typeof me.body.admin.feedback).toBe('number');
  });

  it('is deleted by its writer or an admin, with its replies and files', async () => {
    const ada = await signUp('Adaeze Obi');
    const chidi = await signUp('Chidi Eze');
    const admin = await asAdmin();
    const voice = (await upload(ada.cookie, 'audio/webm')).body.key;
    const post = (await send<Post>('/feedback', 'POST', ada.cookie, { voice_key: voice, voice_ms: 1000 })).body;
    const reply = (await send<Post>(`/feedback/${post.id}/replies`, 'POST', admin.cookie, { body: 'Agreed' })).body.replies[0];
    expect((await send(`/feedback/${post.id}`, 'DELETE', chidi.cookie)).status).toBe(403);
    expect((await send(`/feedback/replies/${reply.id}`, 'DELETE', ada.cookie)).status).toBe(403);
    expect((await send(`/feedback/replies/${reply.id}`, 'DELETE', admin.cookie)).status).toBe(200);
    expect((await send(`/feedback/${post.id}`, 'DELETE', ada.cookie)).status).toBe(200);
    expect((await send<Post[]>('/feedback', 'GET', ada.cookie)).body.map((p) => p.id)).not.toContain(post.id);
    await new Promise((r) => setTimeout(r, 50));
    expect(await env.CHAT_MEDIA.head(voice)).toBeNull();
  });
});
