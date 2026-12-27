'use strict';

/* ==========================================================================
   عامل الخدمة (service worker) — يجعل live.html قابلاً للتثبيت كتطبيق
   --------------------------------------------------------------------------
   لا يخزّن أي شيء حساس ولا يعمل إلا لنفس الموقع.
   الشبكة أولاً (حتى لا تعلق نسخة قديمة من اللعبة)، والنسخة المخزّنة
   للاحتياط فقط عند انقطاع الشبكة.
   ========================================================================== */

const CACHE = 'castle-battle-v1';
const SHELL = ['./live.html', './index.html', './style.css', './game.js', './live-config.js', './manifest-live.webmanifest'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL).catch(() => {})));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    } catch (e) {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      throw e;
    }
  })());
});
