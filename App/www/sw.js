/* 高情商军师 · Service Worker：离线壳缓存（仅同源静态资源，API 请求不拦截） */
const VERSION = 'junshi-v1.0.11';
const SHELL = [
  './',
  './index.html',
  './css/app.css',
  './js/skills-data.js',
  './js/util.js',
  './js/store.js',
  './js/api.js',
  './js/app.js',
  './manifest.webmanifest',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return; // API 与第三方请求直连，不缓存
  // 动态预设（网关下发的默认配置、访问口令）与接口请求永远直连，避免缓存住旧口令
  if (url.pathname === '/js/preset.js' || url.pathname.startsWith('/api/')) return;

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) {
      // 后台静默更新（stale-while-revalidate）
      event.waitUntil(
        fetch(req).then((res) => { if (res && res.ok) return cache.put(req, res.clone()); }).catch(() => {})
      );
      return cached;
    }
    try {
      const res = await fetch(req);
      if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    } catch (err) {
      if (req.mode === 'navigate') {
        const fb = await cache.match('./index.html');
        if (fb) return fb;
      }
      throw err;
    }
  })());
});
