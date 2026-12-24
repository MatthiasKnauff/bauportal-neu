// Übernahme aus der Datenbank des bisherigen Bauportals (Umzug 10.12.2026, nachgeholt 17.12.2026): Baukosten – je alte Kostenermittlung
// (bk_projects) eine Version des Bereichs Baukosten mit Stufe und Zuschlägen; die Bauteile des festgehaltenen Stands werden Zeilen des
// Stands (wie „Aus dem Gebäudemodell übernehmen“), eine eingelesene Excel-Liste die Zeilen der Liste mit ihren Befunden, Preise und Mengen
// von Hand Kostenansätze. Gelesen wird nur das Datenformat der alten Tabelle – kein Code. Kennungen „altdb:kosten:12“ …: wiederholbar,
// von Hand Geändertes bleibt. Den Bauzeitenplan für den Mittelabfluss wählt man hier neu.
import type { Werte } from '../kern/modell';
import { jsonAus, textVon } from '../kern/werttext';
import { abgleicher, type Eintrag } from './uebernahme';
import { altBereich, altTabellen, altZahl } from './altdb';
import { nachschlagen } from './altava';
import { STUFEN } from '../module/baukosten/beipackzettel';
import type { Basiszeile } from '../module/baukosten/rechnen';

type Alt = Record<string, unknown>;
const HERKUNFT = 'uebernahme';
const zahl = altZahl;
/** Bauteilart aus der Kostengruppe (für die Bereiche Rohbau · Öffnungen · Weitere) */
const artVon = (kg: string) => (/^33[12]/.test(kg) ? 'aussenwand' : /^34[12]/.test(kg) ? 'innenwand' : /^35/.test(kg) ? 'decke' : /^36/.test(kg) ? 'dach'
  : kg === '322' ? 'fundament' : /^32[34]/.test(kg) ? 'bodenplatte' : kg === '334' ? 'fenster' : kg === '344' ? 'tuer' : '');

altBereich({ id: 'baukosten', titel: 'Baukosten (Kostenermittlungen als Versionen, Bauteile, Excel-Listen, Preise und Mengen von Hand)', tabellen: ['bk_projects'], planen: async (lesen, c, register) => {
  const da = await altTabellen(lesen), n = await nachschlagen(c);
  const a = abgleicher(c, register, {}, HERKUNFT, [HERKUNFT]);
  const alt = da.has('bk_projects') ? await lesen<Alt>('select * from bk_projects order by project_id, id') : [];
  const stufen = new Set(STUFEN.map((s) => s.wert));
  const versionen: Eintrag[] = [], ermittlungen: Eintrag[] = [], ansaetze: Eintrag[] = [];
  let ohneProjekt = 0;
  for (const x of alt) {
    const projekt = n.projekt(x.project_id); if (!projekt) { ohneProjekt++; continue; }
    const d = jsonAus<Alt>(x.data, {}), P = jsonAus<Record<string, unknown>>(d.preise, {}), M = jsonAus<Record<string, unknown>>(d.mengen, {});
    versionen.push({ kennung: `altdb:kostenversion:${x.id}`, werte: { projekt, bereich: 'baukosten', name: textVon(x.name) || 'Kostenermittlung', notiz: '' } });   // welche gilt, regelt das Bauportal
    const version = () => a.ort.version!.get(`altdb:kostenversion:${x.id}`)!;
    // eine Menge von Hand gehört zum festgehaltenen Stand (die Baukosten führen keine eigene, Plan-Dokument Punkt 4)
    const mengeVonHand = (id: string): number | null => (id in M ? zahl(M[id]) : null);
    const stand: Basiszeile[] = (Array.isArray(d.bauteile) ? d.bauteile as Alt[] : []).filter((b) => b && b.id != null).map((b) => {
      const kg = textVon(b.kg);
      return { schluessel: `alt:${textVon(b.id)}`, art: artVon(kg), kg, aufbau: '', element: '', name: textVon(b.name) || 'Bauteil', einheit: textVon(b.einheit) || 'St',
        menge: mengeVonHand(textVon(b.id)) ?? zahl(b.menge) ?? 0, ep: zahl(b.ep), epVon: zahl(b.ep_von), epBis: zahl(b.ep_bis), quelle: b.quelle === 'ifc' ? 'ifc' : 'hand' };
    });
    const X = jsonAus<Alt>(d.excel, {}), XZ = Array.isArray(X.zeilen) ? X.zeilen as Alt[] : [];
    for (const z of XZ) stand.push({ schluessel: textVon(z.id), art: 'excel', kg: textVon(z.kg), aufbau: '', element: '', einheit: 'psch', menge: mengeVonHand(textVon(z.id)) ?? 1, ep: zahl(z.betrag), epVon: null, epBis: null, quelle: 'hand',
      name: !textVon(z.name_alt) || textVon(z.name_alt) === textVon(z.name) ? textVon(z.name) : `${textVon(z.name_alt)} – ${textVon(z.name)}` });
    const excel = XZ.length ? JSON.stringify({ datei: textVon(X.datei), befunde: Array.isArray(X.befunde) ? X.befunde : [], liste: Array.isArray(X.liste) ? X.liste : [],
      namenAlt: jsonAus<Record<string, string>>(X.namen_alt, {}), war: Object.fromEntries(XZ.filter((z) => textVon(z.kg_alt) && z.kg_alt !== z.kg).map((z) => [textVon(z.id), textVon(z.kg_alt)])), gelesen: X.gelesen === true }) : '';
    const w: Werte = { projekt, stufe: stufen.has(textVon(x.stufe)) ? textVon(x.stufe) : 'schaetzung', risiko: zahl(d.risiko), nk: zahl(d.nk), nk_fest: zahl(d.nk_fest), mwst: zahl(d.mwst),
      rate: zahl(d.rate), notiz: textVon(d.notes), stand: stand.length ? JSON.stringify(stand) : '', excel };
    ermittlungen.push({ kennung: `altdb:kosten:${x.id}`, werte: () => ({ ...w, version: version() }) });
    // Preise von Hand: je Zeile ein Kostenansatz (Bauteile „alt:<id>“, Zeilen der Liste „xl:<n>“)
    for (const id of Object.keys(P)) {
      const schluessel = stand.find((z) => z.schluessel === `alt:${id}`)?.schluessel ?? (stand.some((z) => z.schluessel === id) ? id : null); if (!schluessel) continue;
      ansaetze.push({ kennung: `altdb:kostenansatz:${x.id}:${id}`, werte: () => ({ projekt, version: version(), schluessel, ep: zahl(P[id]) }) });
    }
  }
  await a.abgleichen('version', versionen, (k) => k.startsWith('altdb:kostenversion:'));
  await a.abgleichen('kostenermittlung', ermittlungen, (k) => k.startsWith('altdb:kosten:'));
  await a.abgleichen('kostenansatz', ansaetze, (k) => k.startsWith('altdb:kostenansatz:'));
  const hinweise = ['Die Kostenermittlungen kommen mit ihrem festgehaltenen Stand der Bauteile; den Bauzeitenplan für den Mittelabfluss hier neu wählen.'];
  if (ohneProjekt) hinweise.push(`${ohneProjekt} Kostenermittlungen gehören zu Projekten, die hier (noch) nicht übernommen sind – erst Adressen und Projekte übernehmen, dann noch einmal.`);
  return { je: a.je, liste: a.liste, hinweise };
} });
