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
