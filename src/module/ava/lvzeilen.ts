// Zeilen aus einer Quelle (Fenster- & Türliste, Gebäudemodell) an ihre Stelle im LV setzen und nummerieren: Eine neue Zeile kommt hinter die letzte mit
// dem ähnlichsten Schlüssel (gleicher Titel, gleicher Aufbau …) und unter deren Titel; ein neuer Titel ans Ende. Reine Rechnung: im Browser und auf dem Server gleich.
import type { Vorlage } from '../../kern/befehl';
import { istHinweis } from '../../kern/lvarten';
import type { Werte } from '../../kern/modell';
import { hinweisEinordnen, lvZeilen, maskeLesen, neueOz, nummerieren, type LvZeile } from './lvbaum';
import { skizzeFuer, skizzeWerte, standVon, stellenText, type LvZeilePlan } from './lvplan';

type E = { id: string; werte: Werte };
/** Gleiche Segmente am Anfang zweier Schlüssel. */
const gemeinsam = (a: string, b: string) => { const x = a.split('|'), y = b.split('|'); let i = 0; while (i < x.length && x[i] === y[i]) i++; return i; };

export interface Einzusetzen { neu: LvZeilePlan[]; aendern: { id: string; werte: Werte }[]; loeschen?: string[];
  /** Werte, die jede neue Zeile zusätzlich bekommt (z. B. Kostengruppe, Ergänzung nach dem Versand) */
  dazu?: (z: LvZeilePlan) => Werte;
  /** Nach dem Versand stehen die Nummern fest: Eine neue Zeile bekommt eine freie Nummer (zwischen den Nachbarn oder die nächste), die anderen behalten ihre. */
  nummernFest?: boolean; neueKennung: () => string }

/** Die Befehle dazu. `positionen`: die lebenden Zeilen des LV (ohne Nachträge). Gelöschte zählen beim Nummerieren nicht mehr mit. */
export function zeilenBefehle(lv: E, positionen: E[], a: Einzusetzen): Vorlage[] {
  const weg = new Set(a.loeschen ?? []), aendern = new Map(a.aendern.map((x) => [x.id, { ...x.werte }]));
  const vorhanden = positionen.filter((p) => !weg.has(p.id)), ordnung: LvZeile[] = lvZeilen(vorhanden);
  const schluessel = new Map<string, string>(vorhanden.map((p) => [p.id, String(aendern.get(p.id)?.quelle ?? p.werte.quelle ?? '')]));
  const neuWerte = new Map<string, Werte>(), maske = maskeLesen(lv.werte.oz_maske), ozJetzt = new Map(vorhanden.map((p) => [p.id, String(p.werte.oz ?? '')]));
  for (const z of a.neu) {
    const id = a.neueKennung();
    // mindestens dieselbe Quelle; bei Gleichstand die letzte Zeile. Vorher „Quelle und Titel“: am direkt angehängten Element (Schlüssel
    // „…|element“) teilt das Zubehör („…|Fenster|zub|…“) nur die Quelle – es fand keinen Nachbarn und landete oben im LV (13.12.2026)
    let nach = -1, bester = 1;
    ordnung.forEach((x, i) => { const g = gemeinsam(schluessel.get(x.id) ?? '', z.schluessel); if (g >= bester) { bester = g; nach = i; } });
    // ein Titel kommt unter den Titel, dessen Schlüssel vor seinem steht (z. B. Gruppe unter Obertitel), ans Ende von dessen Abschnitt
    const oben = z.art === 'titel' ? [...ordnung].reverse().find((x) => x.titel && z.schluessel.startsWith(`${schluessel.get(x.id)}|`)) : undefined;
    if (oben) { const unter = new Set([oben.id]); nach = ordnung.indexOf(oben); ordnung.forEach((x, i) => { if (x.eltern && unter.has(x.eltern)) { unter.add(x.id); nach = i; } }); }
    const vor = oben ? ordnung[nach]! : z.art === 'titel' || nach < 0 ? null : ordnung[nach]!;
    // unter den Titel der Nachbarzeile – oder unter sie selbst, wenn sie der Titel dieser Zeile ist
    const titel = oben ? oben.id : vor ? (vor.titel && z.schluessel.startsWith(`${schluessel.get(vor.id)}|`) ? vor.id : vor.eltern) : null;
    const zeile: LvZeile = { id, ebene: titel ? (ordnung.find((x) => x.id === titel)?.ebene ?? 0) + 1 : 0, titel: z.art === 'titel', oz: '', eltern: titel, ...(istHinweis(z.art) ? { text: true } : {}) };   // Hinweistext ohne eigene Nummer, wie lvZeilen
    if (a.nummernFest && !zeile.text) zeile.oz = neueOz(ordnung, { nach: vor?.id ?? null, titel: zeile.titel }, maske);
    if (vor) ordnung.splice(nach + 1, 0, zeile); else ordnung.push(zeile);
    if (a.nummernFest && zeile.text) for (const [k, o] of hinweisEinordnen(ordnung, id, vor?.id ?? null)) ordnung.find((x) => x.id === k)!.oz = o;
    schluessel.set(id, z.schluessel);
    neuWerte.set(id, { projekt: lv.werte.projekt ?? null, lv: lv.id, art: z.art, kurztext: z.kurztext, langtext: z.langtext || null, menge: z.menge, einheit: z.einheit || null, quelle: z.schluessel, quelle_stand: standVon(z),
      ...(z.katalog ? { katalog: z.katalog } : {}), ...(skizzeFuer(z, {}) ? skizzeWerte(z, {}) : {}), ...(z.ep != null ? { ep: z.ep, quelle_ep: z.ep } : {}), ...(z.rechenweg ? { mengen_rechenweg: z.rechenweg } : {}),
      ...(z.stellen?.length ? { quelle_stellen: stellenText(z.stellen) } : {}), ...(z.stufe ? { quelle_stufe: z.stufe } : {}), ...(a.dazu?.(z) ?? {}) });
  }
  const oz = a.nummernFest ? new Map(ordnung.map((z) => [z.id, z.oz])) : nummerieren(ordnung, maske);
  const befehle: Vorlage[] = [...neuWerte].map(([id, w]) => ({ objekt: 'lv_position', art: 'anlegen' as const, objektId: id, werte: { ...w, oz: oz.get(id) ?? '' } }));
  for (const id of weg) { const w = aendern.get(id); if (w) { befehle.push({ objekt: 'lv_position', art: 'aendern', objektId: id, werte: w }); aendern.delete(id); } befehle.push({ objekt: 'lv_position', art: 'loeschen', objektId: id }); }
  // nur, wo sich die OZ ändert – sonst war das LV nie „schon auf dem Stand“ (jede Zeile bekam ihre eigene OZ noch einmal)
  for (const [id, neu] of oz) if (!neuWerte.has(id) && ozJetzt.get(id) !== neu) aendern.set(id, { ...aendern.get(id), oz: neu });
  for (const [id, werte] of aendern) befehle.push({ objekt: 'lv_position', art: 'aendern', objektId: id, werte });
  return befehle;
}
