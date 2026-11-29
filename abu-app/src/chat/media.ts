/**
 * Chats' recordings and photos on phones' own app: each recording is downloaded once into the app's cache (with the
 * session cookie: the files are the chat's only) and played from there, so it plays again without data; photos are
 * kept by expo-image's disk cache. Opening a chat fetches its newest ones while there's a connection.
 */
import { Image } from 'expo-image';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';

import { chatMediaUrl, type ChatMessage } from '@/api/client';
import { authCookie } from '@/auth/client';

/** The session's cookie, asked for each time (never kept here: after signing in as someone else it changes). */
const headers = async (): Promise<Record<string, string>> => {
  const cookie = await authCookie();
  return cookie ? { Cookie: cookie } : {};
};

/** The session cookie for an image's request (the files are the chat's only). */
export function useMediaHeaders(): Record<string, string> | undefined {
  const [h, setH] = useState<Record<string, string> | undefined>(undefined);
  useEffect(() => {
    void headers().then(setH);
  }, []);
  return h;
}

const folder = () => {
  const dir = new Directory(Paths.cache, 'chat-media');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
};
const nameOf = (key: string) => key.replace(/[^\w.-]+/g, '_');

/** A recording to play: downloaded the first time, played from the phone after. */
export async function localAudio(key: string): Promise<string> {
  const file = new File(folder(), nameOf(key));
  if (!file.exists) await File.downloadFileAsync(chatMediaUrl(key), file, { headers: await headers(), idempotent: true });
  return file.uri;
}

/** The newest recordings and photos of a chat, fetched to keep (while there's a connection). */
export async function keepMedia(messages: ChatMessage[]): Promise<void> {
  const recent = messages.filter((m) => m.media_key && !m.deleted).slice(0, 20);
  const h = await headers();
  const photos = recent.filter((m) => m.kind === 'photo').map((m) => chatMediaUrl(m.media_key!));
  if (photos.length) await Image.prefetch(photos, { cachePolicy: 'disk', headers: h }).catch(() => false);
  for (const m of recent.filter((x) => x.kind === 'voice' || x.kind === 'singing')) await localAudio(m.media_key!).catch(() => {});
}
