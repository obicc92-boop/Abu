/*
 * Sheets shared to SolfaScores from another app (Android's share sheet, with SolfaScores installed: the manifest's
 * share_target): WhatsApp, Google Drive, the Files app. The share arrives as a form posted to /bring-in/share, which
 * only the service worker sees; it keeps the files in a cache of their own and opens Many sheets at once
 * (src/app/bring-in.tsx), which takes them from there and forgets them. Loaded into sw.js by scripts/offline-build.mjs.
 */
const SHARED = 'abu-shared';

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.pathname !== '/bring-in/share') return;
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData();
        const files = form.getAll('sheets').filter((f) => f && typeof f !== 'string');
        const cache = await caches.open(SHARED);
        const stamp = Date.now();
        let i = 0;
        for (const f of files) {
          const headers = { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name || 'Shared file') };
          await cache.put(new Request('/shared/' + stamp + '-' + i++), new Response(f, { headers }));
        }
        return Response.redirect(new URL('/bring-in?shared=' + stamp, self.location.origin).href, 303);
      } catch (e) {
        return Response.redirect(new URL('/bring-in?shared=lost', self.location.origin).href, 303);
      }
    })(),
  );
});
