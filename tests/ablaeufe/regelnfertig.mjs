// Regeln für „Alles offen“ (17.12.2026): für die Abläufe eingerichtet – Bürovorlage freigegeben, alle Konten eingerichtet (sonst zeigt
// „Alles offen“ nur eigene Aufgaben und Erinnerungen). req: ein angemeldeter Playwright-Request (Administrator:in).
export async function regelnFertig(req, B) {
  const heute = new Date().toISOString().slice(0, 10);
  const s = (await (await req.get(B + '/api/schnappschuss')).json()).objekte;
  const befehle = [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'post_einstellung', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000e1e57', werte: { regeln_freigabe: heute } },
    ...s.benutzer.filter((b) => !b.geloescht && !b.werte.regeln_eingerichtet).map((b) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'benutzer', art: 'aendern', objektId: b.id, werte: { regeln_eingerichtet: heute } }))];
  const r = await req.post(B + '/api/befehle', { data: { befehle } });
  const f = (await r.json()).ergebnis?.filter((e) => e.fehler) ?? [];
  if (!r.ok() || f.length) throw new Error('Regeln einrichten: ' + JSON.stringify(f));
}
