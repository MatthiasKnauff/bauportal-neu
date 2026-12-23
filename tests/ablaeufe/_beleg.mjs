// Gebäudemodell: Bei der ersten Eingabe von Hand fragt das Bauportal „Woher weißt du das?“ (Entscheidung 23.12.2026). Abläufe, die nicht
// die Frage selbst prüfen, beantworten sie hiermit einmal: neuer Beleg „Prüfablauf“, gemessen, Stufe A.
export async function belegBeantworten(seite, quelle = 'Prüfablauf') {
  const d = seite.getByRole('dialog', { name: 'Woher weißt du das?' });
  await seite.addLocatorHandler(d, async () => {
    const neu = d.getByRole('radio', { name: 'Neuer Beleg' });
    if (await neu.getAttribute('aria-checked') !== 'true') await neu.click();
    await d.getByLabel('Quelle').fill(quelle);
    await d.getByRole('button', { name: 'OK' }).click();
  });
}

/** Für Abläufe, die die Frage gar nicht sehen sollen: je Projekt einen Beleg „Prüfablauf“ (Stufe A) anlegen und im Gerät als gewählt merken.
 *  Nach dem Anmelden aufrufen; lädt die Seite neu. */
export async function belegVorgeben(seite, B) {
  const o = (await (await seite.request.get(B + '/api/schnappschuss')).json()).objekte, wahl = {}, befehle = [];
  for (const p of o.projekt.filter((x) => !x.geloescht)) {
    const da = (o.beleg ?? []).find((b) => !b.geloescht && b.werte.projekt === p.id && b.werte.quelle === 'Prüfablauf'), id = da?.id ?? crypto.randomUUID();
    if (!da) befehle.push({ id: crypto.randomUUID(), gesehen: 0, objekt: 'beleg', art: 'anlegen', objektId: id, werte: { projekt: p.id, quelle: 'Prüfablauf', methode: 'gemessen', stufe: 'A' } });
    wahl[p.id] = id;
  }
  if (befehle.length) await seite.request.post(B + '/api/befehle', { data: { befehle } });
  await seite.evaluate((w) => localStorage.setItem('bp_gm_beleg', JSON.stringify(w)), wahl);
  await seite.reload();
}

/** IFC einlesen: das Fenster „Plan einlesen“ beantworten (Entscheidungen 23.12.2026) – geplanter Zustand, das ganze Gebäude; gibt es schon
 *  eine eingelesene Datei, als ihr neuer Stand (wie bisher: Der neue Plan ersetzt den alten), sonst als weitere Datei. */
export async function planFragen(seite, { zustand = /^Geplanter Zustand/, umfang = /Das ganze Gebäude/, neuerStand = true } = {}) {
  const f = seite.getByRole('dialog', { name: 'Plan einlesen' }); await f.waitFor();
  await f.getByRole('radio', { name: zustand }).click(); await f.getByRole('radio', { name: umfang }).click();
  const stand = f.getByRole('radio', { name: /Neuer Stand von/ });
  if (neuerStand && await stand.count()) await stand.first().click();
  await f.getByRole('button', { name: 'Weiter zur Vorschau' }).click();
}

/** Die Frage „Woher weißt du das?“ sofort beantworten, wenn sie gerade aufgeht – für Stellen, an denen danach kein Klick folgt
 *  (der Helfer `belegBeantworten` greift erst beim nächsten Klick). */
export async function belegJetzt(seite, quelle = 'Prüfablauf') {
  const d = seite.getByRole('dialog', { name: 'Woher weißt du das?' });
  try { await d.waitFor({ timeout: 1500 }); } catch { return; }
  const neu = d.getByRole('radio', { name: 'Neuer Beleg' });
  if (await neu.getAttribute('aria-checked') !== 'true') await neu.click();
  await d.getByLabel('Quelle').fill(quelle);
  await d.getByRole('button', { name: 'OK' }).click();
  await d.waitFor({ state: 'hidden' });
}
