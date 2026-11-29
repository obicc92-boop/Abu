/*
 * Notifications, in the service worker (loaded into sw.js by scripts/offline-build.mjs). A push carries nothing
 * (abu-api/src/push.ts): this asks the API what's new (GET /api/push/latest) and shows it. First any alert of the
 * last few minutes this browser hasn't shown (a change to a song waiting for you, or yours put in or said no to:
 * abu-api/src/alerts.ts), each remembered here once shown; else the newest unread message, a tap opening its chat.
 * Nothing new (read already, on another phone), it shows nothing.
 */
const SEEN = 'abu-push-seen';

async function shownBefore(id) {
  const cache = await caches.open(SEEN);
  if (await cache.match('/push-seen/' + id)) return true;
  await cache.put('/push-seen/' + id, new Response('1'));
  return false;
}

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let info = null;
      try {
        const res = await fetch('/api/push/latest', { credentials: 'include' });
        if (res.ok) info = await res.json();
      } catch (e) {
        // Offline for a moment: a plain notification.
      }
      const options = { renotify: true, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png' };
      for (const a of (info && info.alerts) || []) {
        if (await shownBefore(a.id)) continue;
        await self.registration.showNotification(a.title, { ...options, body: a.body, tag: 'alert-' + a.id, data: { url: a.url } });
        return;
      }
      const chat = info && info.chat;
      if (info && (!chat || chat.count === 0)) return;
      const url = chat && chat.chat_id ? '/chat/' + encodeURIComponent(chat.chat_id) : '/chats';
      await self.registration.showNotification((chat && chat.title) || 'SolfaScores', {
        ...options,
        body: (chat && chat.body) || 'You have a new message.',
        tag: (chat && chat.chat_id) || 'chats',
        data: { url: url },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/chats';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const w of windows) {
        if ('focus' in w) {
          await w.focus();
          if ('navigate' in w) await w.navigate(url);
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
