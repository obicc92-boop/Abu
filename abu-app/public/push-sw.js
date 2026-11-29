/*
 * Notifications of new messages, in the service worker (loaded into sw.js by scripts/offline-build.mjs). A push
 * carries nothing (abu-api/src/push.ts): this asks the API what's newest and unread, shows it, and a tap opens the
 * chat. Read already (on another phone), it shows nothing.
 */
self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let info = null;
      try {
        const res = await fetch('/api/chats/latest-unread', { credentials: 'include' });
        if (res.ok) info = await res.json();
      } catch (e) {
        // Offline for a moment: a plain notification.
      }
      if (info && info.count === 0) return;
      const url = info && info.chat_id ? '/chat/' + encodeURIComponent(info.chat_id) : '/chats';
      await self.registration.showNotification((info && info.title) || 'SolfaScores', {
        body: (info && info.body) || 'You have a new message.',
        tag: (info && info.chat_id) || 'chats',
        renotify: true,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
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
