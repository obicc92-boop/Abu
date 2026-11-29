/**
 * Chats' recordings and photos in a browser: fetched whole (the browser sends the session cookie itself) and kept by
 * the service worker (the chat-media cache in scripts/offline-build.mjs), so they play and show again without data.
 * Opening a chat fetches its newest ones while there's a connection.
 */
import { chatMediaUrl, type ChatMessage } from '@/api/client';

/** A browser sends the cookie itself. */
export function useMediaHeaders(): Record<string, string> | undefined {
  return undefined;
}

/** A recording to play: fetched whole (kept by the service worker), played from memory, so it seeks offline too. */
export async function localAudio(key: string): Promise<string> {
  const res = await fetch(chatMediaUrl(key), { credentials: 'include' });
  if (!res.ok) throw new Error(res.status === 404 ? 'That recording is gone.' : 'The recording didn’t load. Check your connection.');
  return URL.createObjectURL(await res.blob());
}

/** The newest recordings and photos of a chat, fetched so the service worker keeps them. */
export async function keepMedia(messages: ChatMessage[]): Promise<void> {
  const recent = messages.filter((m) => m.media_key && !m.deleted).slice(0, 20);
  for (const m of recent) await fetch(chatMediaUrl(m.media_key!), { credentials: 'include' }).catch(() => {});
}
