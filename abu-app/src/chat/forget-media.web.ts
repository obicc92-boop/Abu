/** Forgets every chat recording and photo the service worker kept (signing out; src/chat/media.web.ts). */
export async function forgetChatMedia(): Promise<void> {
  if (typeof caches !== 'undefined') await caches.delete('abu-chat-media').catch(() => false);
}
