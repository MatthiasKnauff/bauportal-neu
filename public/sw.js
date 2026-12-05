// Hält die Oberfläche im Gerät vor, damit das Bauportal auch ohne Netz öffnet.
// Seiten kommen zuerst aus dem Netz (immer aktuell), nur ohne Netz aus dem Vorrat.
const VORRAT = 'bauportal-oberflaeche-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname === '/health') return;
  const merken = (antwort, schluessel) => {
    if (antwort.ok) { const kopie = antwort.clone(); caches.open(VORRAT).then((c) => c.put(schluessel, kopie)); }
    return antwort;
  };
  if (u.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(e.request).then((t) => t || fetch(e.request).then((a) => merken(a, e.request))));
  } else {
    const schluessel = e.request.mode === 'navigate' ? '/' : e.request;
    e.respondWith(fetch(e.request).then((a) => merken(a, schluessel)).catch(() => caches.match(schluessel).then((t) => t || Response.error())));
  }
});

// Windows-Meldungen bei geschlossenem Browser (Web-Push, server/webpush.ts): Titel und erste Zeile; ein Klick öffnet das Bauportal
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { titel: 'Bauportal', text: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titel || 'Bauportal', { body: d.text || '', icon: '/favicon.svg', tag: d.titel || 'bauportal', data: { pfad: d.pfad || '/' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const ziel = new URL((e.notification.data && e.notification.data.pfad) || '/', location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => {
    const offen = l.find((c) => c.url.startsWith(location.origin));
    return offen ? offen.focus() : self.clients.openWindow(ziel);
  }));
});
