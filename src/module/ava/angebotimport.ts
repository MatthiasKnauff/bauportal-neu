// Angebot einlesen (Excel, PDF, Scan, Foto, Word) als Kette: LV → Angebot. Fehlt das LV oder fehlen Positionen darin, legt das
// Einlesen sie aus dem Angebot an (die Firma hat oft mehr oder andere Positionen); ohne „Angebot“ wird es nur eine LV-Vorlage.
// Reine Rechnung – die Befehle führt die Oberfläche als ein Schritt aus (ein Rückgängig). Tabelle: wie beim Excel-Einlesen
// (OZ, Art, Kurztext, Langtext, Menge, EH, EP); PDF und Scan kommen über lvlesen.alsTabelle in dieselbe Form.
import { gp } from './rechnung';
import type { Vorlage } from '../../kern/befehl';
import type { Werte } from '../../kern/modell';
import { lvAusTabelle, preiseAusTabelle, type LvEinlesung } from './lvexcel';
import { rund2 } from '../../kern/werttext';

type E = { id: string; werte: Werte };
export interface Kette {
  projekt: string;
  lv: { id: string; neu?: { name: string; nummer: string; gewerk: string | null } };   // neu: das LV wird angelegt
  positionen: boolean;   // Positionen, die das LV noch nicht hat, aus dem Angebot anlegen
  angebot: { bieter: string; vorhanden: string | null; eingang: string } | null;   // null: nur LV-Vorlage
  /** gleich vergeben (Entscheidung 16.12.2026: Angebot ohne Ausschreibung einlesen und in einem Schritt beauftragen – die Preise vorher
   *  geprüft und wo nötig geändert): Auftragsdatum, geänderte EP je OZ */
  vergeben?: { datum: string; ep: Record<string, number | null> };
}
/** Die Positionen mit Preisen aus der Tabelle – zum Prüfen vor dem Vergeben. */
export const preisZeilen = (tabelle: string[][]) => lvAusTabelle(tabelle).zeilen.filter((z) => z.art !== 'titel')
  .map((z) => ({ oz: z.oz, kurztext: z.kurztext, menge: z.menge, einheit: z.einheit, ep: z.ep }));
export interface Einlesung { befehle: Vorlage[]; neuePositionen: number; titel: number; preise: number; ohneOz: string[] }

/** Befehle für LV-Positionen aus einer gelesenen Tabelle (ohne Preise – Preise sind Sache des Angebots). */
export function positionsBefehle(lv: string, projekt: string | null, zeilen: LvEinlesung['zeilen'], id: () => string, mitEp = true): { befehle: Vorlage[]; neu: E[] } {
  const neu: E[] = [], befehle: Vorlage[] = [];
  for (const z of zeilen) {
    const werte = { projekt, lv, oz: z.oz || null, art: z.art, kurztext: z.kurztext, langtext: z.langtext || null, menge: z.menge, einheit: z.einheit || null, ep: mitEp ? z.ep : null };
    const x = { id: id(), werte }; neu.push(x);
    befehle.push({ objekt: 'lv_position', art: 'anlegen', objektId: x.id, werte });
  }
  return { befehle, neu };
}

/** Die ganze Kette als Befehle: LV (neu), fehlende Positionen, Angebot mit Preisen. vorhanden: Positionen des gewählten LV. */
export function angebotEinlesen(tabelle: string[][], k: Kette, vorhanden: E[], preiseDa: { id: string; position: string }[], id: () => string): Einlesung {
  const befehle: Vorlage[] = [];
  const vg = k.angebot ? k.vergeben : undefined;
  if (k.lv.neu) befehle.push({ objekt: 'lv', art: 'anlegen', objektId: k.lv.id, werte: { projekt: k.projekt, nummer: k.lv.neu.nummer, name: k.lv.neu.name, gewerk: k.lv.neu.gewerk, status: vg ? 'vergeben' : k.angebot ? 'angebote' : 'bearbeitung' } });
  else if (vg) befehle.push({ objekt: 'lv', art: 'aendern', objektId: k.lv.id, werte: { status: 'vergeben' } });
  const lv = lvAusTabelle(tabelle, vorhanden);
  let alle = vorhanden, neuePositionen = 0, titel = 0;
  if (k.positionen || k.lv.neu) {
    // als reine LV-Vorlage bleiben die Preise der Firma als Schätzpreis; mit Angebot stehen sie im Angebot
    const p = positionsBefehle(k.lv.id, k.projekt, lv.zeilen, id, !k.angebot);
    befehle.push(...p.befehle); alle = [...vorhanden, ...p.neu];
    neuePositionen = lv.positionen; titel = lv.titel;
  }
  let preise = 0, ohneOz: string[] = [];
  if (k.angebot) {
    const angebot = k.angebot.vorhanden ?? id();
    const auftrag: Werte = vg ? { beauftragt: true, auftragsdatum: vg.datum } : {};
    if (!k.angebot.vorhanden) befehle.push({ objekt: 'angebot', art: 'anlegen', objektId: angebot, werte: { projekt: k.projekt, lv: k.lv.id, bieter: k.angebot.bieter, eingang: k.angebot.eingang, ...auftrag } });
    else if (vg) befehle.push({ objekt: 'angebot', art: 'aendern', objektId: angebot, werte: auftrag });
    const e = preiseAusTabelle(tabelle, alle);
    const da = new Map(preiseDa.map((x) => [x.position, x.id]));
    // im Prüfschritt geänderte Preise (je OZ)
    const ozVon = new Map(alle.map((q) => [q.id, String(q.werte.oz ?? '')]));
    if (vg) for (const x of e.preise) { const oz = ozVon.get(x.position) ?? ''; if (oz in vg.ep) x.ep = vg.ep[oz] as number; }
    for (const x of e.preise) {
      befehle.push(da.has(x.position) ? { objekt: 'angebot_preis', art: 'aendern', objektId: da.get(x.position)!, werte: { ep: x.ep } }
        : { objekt: 'angebot_preis', art: 'anlegen', objektId: id(), werte: { projekt: k.projekt, angebot, position: x.position, ep: x.ep } });
    }
    preise = e.preise.length; ohneOz = e.fremd;
  }
  return { befehle, neuePositionen, titel, preise, ohneOz };
}

/** Was eine Tabelle gegen ein LV ergibt, bevor gewählt wird: wie viele Positionen fehlen im LV, wie viele Preise passen. */
export function vorschau(tabelle: string[][], vorhanden: E[]): { fehlen: number; titelFehlen: number; passend: number; summe: number; fehlendOz: string[] } {
  const lv = lvAusTabelle(tabelle, vorhanden), e = preiseAusTabelle(tabelle, vorhanden);
  const summe = lvAusTabelle(tabelle).zeilen.reduce((s, z) => s + (z.ep !== null && z.menge !== null ? gp(z.menge, z.ep) : 0), 0);
  return { fehlen: lv.positionen, titelFehlen: lv.titel, passend: e.preise.length, summe: rund2(summe), fehlendOz: lv.zeilen.filter((z) => z.art !== 'titel').map((z) => z.oz) };
}
