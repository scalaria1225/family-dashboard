/* 문서 뷰어 서비스 워커 — 다른 앱에서 '공유'로 넘어온 파일을 받아 두는 역할만 합니다.
   (앱 파일은 캐시하지 않습니다. 늘 최신 화면이 열리도록) */
const SHARE_PATH = 'share-target';
const SHARE_KEY = 'shared-document';
const CACHE = 'doc-viewer-share';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'POST') return;
  const url = new URL(req.url);
  if (!(url.pathname.endsWith('/' + SHARE_PATH) || url.pathname.endsWith('/' + SHARE_PATH + '/'))) return;

  event.respondWith((async () => {
    const scope = self.registration.scope;
    try {
      const form = await req.formData();
      let file = null;
      for (const value of form.values()) {
        if (value && typeof value === 'object' && typeof value.name === 'string') { file = value; break; }
      }
      if (!file) return Response.redirect(new URL('./?shareerror=1', scope).href, 303);

      const cache = await caches.open(CACHE);
      // 이전에 받아 둔 파일은 지운다
      const keys = await cache.keys();
      await Promise.all(keys.map((k) => cache.delete(k)));

      await cache.put(new URL(SHARE_KEY, scope).href, new Response(file, {
        headers: {
          'content-type': file.type || 'application/octet-stream',
          'x-name': encodeURIComponent(file.name || '공유된 문서'),
        },
      }));
      return Response.redirect(new URL('./?shared=1', scope).href, 303);
    } catch (e) {
      return Response.redirect(new URL('./?shareerror=1', scope).href, 303);
    }
  })());
});
