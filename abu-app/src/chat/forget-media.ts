/** Forgets every chat recording and photo kept on the phone (signing out): the app's folder of them (src/chat/media.ts) and expo-image's disk cache. */
import { Directory, Paths } from 'expo-file-system';
import { Image } from 'expo-image';

export async function forgetChatMedia(): Promise<void> {
  const dir = new Directory(Paths.cache, 'chat-media');
  if (dir.exists) dir.delete();
  await Image.clearDiskCache().catch(() => false);
}
