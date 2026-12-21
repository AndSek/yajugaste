// Guarda la app para que abra rÃ¡pido y sin seÃ±al. Primero pide a la red; si no hay, usa lo guardado.
// Al cambiar archivos de la app, subir VERSION.
const VERSION = 'yj-26';
const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/dist/umd/supabase.js';
const ARCHIVOS = [SUPABASE_JS, './', './index.html', './estilo.css', './lectores.js', './datos.js', './app.js', './manifest.webmanifest', './icono.svg', './icono-192.png', './icono-512.png', './icono-180.png', './compartir.png', './juegos/krillion.png', './juegos/sizeitup.png', './juegos/timeguessr.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  // Solo los archivos de la app y la librerÃ­a de Supabase; los datos siempre van a internet
  if (e.request.method !== 'GET' || (new URL(e.request.url).origin !== location.origin && e.request.url !== SUPABASE_JS)) return;
  e.respondWith(
    // no-cache: pregunta siempre si hay versiÃ³n nueva (GitHub Pages deja guardar 10 min)
    fetch(e.request, { cache: 'no-cache' })
      .then((r) => { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});

// Notificaciones (las manda la funciÃ³n "avisos" de Supabase). El "tag" hace que un aviso
// nuevo del mismo tipo reemplace al anterior en vez de apilarse.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch (x) { d = { title: 'Â¿Ya jugaste?', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Â¿Ya jugaste?', {
    body: d.body || '', tag: d.tag || 'yj', renotify: false, icon: 'icono-192.png', badge: 'icono-192.png',
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.startsWith(self.registration.scope));
    return c ? c.focus() : self.clients.openWindow('./');
  }));
});
