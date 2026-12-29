// 앱 파일을 통째로 보관해 인터넷 없이도 연다. 새 버전은 다음에 열 때 적용된다.
const NAME = 'agit-be308785b528', FILES = ['./', 'app.js', 'ai.js', 'manifest.webmanifest', 'fonts/Galmuri11.woff2', 'fonts/Galmuri11-Bold.woff2', 'icons/180.png', 'icons/192.png', 'icons/512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('agit-') && n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
