// Für Abläufe, die verschicken, aber nicht den Assistenten prüfen: alle Angaben des LV-Deckblatts füllen (Wunsch 15.12.2026 – fehlt etwas,
// fragt der Versand erst danach). Nur, was leer ist; Werte über die Befehle wie in der Oberfläche.
export async function deckblattFuellen(seite, B, lvIds) {
  const S = (await (await seite.request.get(B + '/api/schnappschuss')).json()).objekte;
  lvIds ??= S.lv.filter((x) => !x.geloescht).map((x) => x.id);   // ohne Angabe: alle LVs
  let kg = S.kostengruppe?.find((x) => !x.geloescht)?.id ?? null; const firma = S.kontakt?.find((x) => !x.geloescht)?.id ?? null;
  if (!kg) { kg = crypto.randomUUID(); await seite.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'kostengruppe', art: 'anlegen', objektId: kg, werte: { nummer: '330', name: 'Außenwände', bezeichnung: '330 Außenwände', ebene: 2 } }] } }); }
  const LV = { vergabenummer: 'V-2026-01', abgabe: '2027-01-15', abgabe_zeit: '10:00', eroeffnung: '2027-01-15', bindefrist: '2027-02-26', vergabeart: 'Freihändige Vergabe',
    ausfuehrung_beginn: '2027-03-01', ausfuehrung_ende: '2027-06-30', vertragsart: 'vob', abgabeort: 'im Büro der Ausschreibenden (Anschrift siehe Deckblatt)', austauschformat: 'GAEB DA XML (X83/X84)', aufforderung: 'Wir bitten um Ihr Angebot.', kostengruppe: kg,
    gewaehrleistung_jahre: 4, vb_rechnungsstellung: 'Abschlagsrechnungen nach Aufmaß, Schlussrechnung nach Abnahme', vb_zahlungsfrist: '21 Tage nach Zugang der prüfbaren Rechnung' };
  const PR = { strasse: 'Musterweg 1', plz: '45127', ort: 'Essen', bauherrschaft: firma };
  const leer = (w) => w === null || w === undefined || w === '';
  const befehle = [], projekte = new Set();
  for (const id of lvIds) {
    const l = S.lv.find((x) => x.id === id); if (!l) continue;
    const w = Object.fromEntries(Object.entries(LV).filter(([k, v]) => v !== null && leer(l.werte[k])));
    if (Object.keys(w).length) befehle.push({ objekt: 'lv', art: 'aendern', objektId: id, werte: w });
    projekte.add(l.werte.projekt);
  }
  for (const pid of projekte) {
    const p = S.projekt.find((x) => x.id === pid); if (!p) continue;
    const w = Object.fromEntries(Object.entries(PR).filter(([k, v]) => v !== null && leer(p.werte[k])));
    if (Object.keys(w).length) befehle.push({ objekt: 'projekt', art: 'aendern', objektId: pid, werte: w });
  }
  if (!befehle.length) return;
  const r = await seite.request.post(B + '/api/befehle', { data: { befehle: befehle.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
  if (!r.ok()) throw new Error(`Deckblatt füllen: ${r.status()} ${await r.text()}`);
}
