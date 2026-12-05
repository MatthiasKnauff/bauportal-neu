// Hält die Oberfläche im Gerät vor, damit das Bauportal auch ohne Netz öffnet.
// Seiten kommen zuerst aus dem Netz (immer aktuell), nur ohne Netz aus dem Vorrat.
const VORRAT = 'bauportal-oberflaeche-1';   // dazu: Widgets (unten)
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

// Widgets in Windows 11 (Wunsch 05.12.2026, Bauportal als App aus Edge installiert): „Zu tun“ und „Meine To-dos“ (manifest.json „widgets“).
// Vorlage (Adaptive Card) und Daten (/api/widget/…) holen, ✓ hakt ab (/api/widget/haken), alle 15 Minuten neu.
const widgetDaten = async (def) => {
  const r = await fetch(def.data, { credentials: 'same-origin' });
  const d = r.ok ? await r.json() : { titel: def.name, unter: 'Bitte im Bauportal anmelden', punkte: [], url: '/' };
  return JSON.stringify({ ...d, url: new URL(d.url || '/', location.origin).href });
};
const widgetZeigen = async (widget) => {
  const def = widget.definition;
  const [template, data] = await Promise.all([fetch(def.msAcTemplate).then((r) => r.text()), widgetDaten(def)]);
  await self.widgets.updateByTag(def.tag, { template, data });
};
const alleWidgets = async () => { if (!self.widgets) return; for (const t of ['zutun', 'todos']) { const w = await self.widgets.getByTag(t); if (w) await widgetZeigen(w); } };
self.addEventListener('widgetinstall', (e) => e.waitUntil((async () => {
  await widgetZeigen(e.widget);
  const t = e.widget.definition.tag;
  if (self.registration.periodicSync) { try { await self.registration.periodicSync.register(t, { minInterval: (e.widget.definition.update || 900) * 1000 }); } catch { /* ohne: beim Öffnen der Leiste */ } }
})()));
self.addEventListener('widgetresume', (e) => e.waitUntil(widgetZeigen(e.widget)));
self.addEventListener('widgetuninstall', (e) => e.waitUntil(self.registration.periodicSync ? self.registration.periodicSync.unregister(e.widget.definition.tag).catch(() => undefined) : Promise.resolve()));
self.addEventListener('periodicsync', (e) => {
  if (!self.widgets || !['zutun', 'todos'].includes(e.tag)) return;
  e.waitUntil(self.widgets.getByTag(e.tag).then((w) => (w ? widgetZeigen(w) : undefined)));
});
self.addEventListener('widgetclick', (e) => {
  if (e.action !== 'haken') return;
  e.waitUntil((async () => {
    let key = '';
    try { key = (e.data && typeof e.data.json === 'function' ? e.data.json() : e.data || {}).key || ''; } catch { /* ohne Schlüssel nichts tun */ }
    if (key) await fetch('/api/widget/haken', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key }) });
    await alleWidgets();   // beide Widgets – derselbe Punkt kann in beiden stehen
  })());
});
